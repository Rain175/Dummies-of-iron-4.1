// Map renderer: draws the 180 x 90 cell grid on a canvas with zoom and pan.
// Combat is per province, so the selection, targets and troop numbers are per province too.
import * as R from "./rules.js";
import { W, H, N, NAMES } from "./game.js";

const MIN_NUMBER_ZOOM = 18;   // css px per cell before troop numbers appear
const MAX_NUMBER_CELLS = 6000;
const MAX_SCALE = 40;         // css px per cell at the closest zoom

// Province outlines as smooth vector paths, built once from the cell borders.
// Each province's boundary is chained into closed loops, then Chaikin-smoothed,
// so the map stays sharp at any zoom instead of showing cell blocks.
let GEO = null;
function chaikin(pts, iterations) {
  let p = pts;
  for (let k = 0; k < iterations; k++) {
    const q = [];
    for (let i = 0; i < p.length; i++) {
      const a = p[i], b = p[(i + 1) % p.length];
      q.push([0.75 * a[0] + 0.25 * b[0], 0.75 * a[1] + 0.25 * b[1]]);
      q.push([0.25 * a[0] + 0.75 * b[0], 0.25 * a[1] + 0.75 * b[1]]);
    }
    p = q;
  }
  return p;
}
function geometry(g) {
  if (GEO) return GEO;
  const prov = g.prov, P = g.P, KW = W + 1;
  const maps = Array.from({ length: P }, () => new Map());
  const add = (p, a, b) => {
    const m = maps[p];
    let arr = m.get(a);
    if (!arr) { arr = []; m.set(a, arr); }
    arr.push(b);
  };
  for (let c = 0; c < N; c++) {
    const p = prov[c];
    if (!p) continue;
    const x = c % W, y = (c - x) / W;
    const tl = y * KW + x, tr = tl + 1, bl = tl + KW, br = bl + 1;
    const at = (dx, dy) => {
      const nx = x + dx, ny = y + dy;
      return nx < 0 || ny < 0 || nx >= W || ny >= H ? 0 : prov[ny * W + nx];
    };
    if (at(0, -1) !== p) add(p, tl, tr);
    if (at(1, 0) !== p) add(p, tr, br);
    if (at(0, 1) !== p) add(p, br, bl);
    if (at(-1, 0) !== p) add(p, bl, tl);
  }
  GEO = new Array(P);
  for (let p = 1; p < P; p++) {
    const m = maps[p];
    if (!m.size) continue;
    const path = new Path2D();
    while (m.size) {
      const start = m.keys().next().value;
      let cur = start;
      const pts = [];
      let guard = 0;
      do {
        const arr = m.get(cur);
        if (!arr || !arr.length) break;
        const nxt = arr.pop();
        if (!arr.length) m.delete(cur);
        pts.push([cur % KW, Math.floor(cur / KW)]);
        cur = nxt;
      } while (cur !== start && ++guard < 100000);
      if (pts.length >= 3) {
        const sm = chaikin(pts, 2);
        path.moveTo(sm[0][0], sm[0][1]);
        for (let i = 1; i < sm.length; i++) path.lineTo(sm[i][0], sm[i][1]);
        path.closePath();
      }
    }
    GEO[p] = path;
  }
  return GEO;
}

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.buf = document.createElement("canvas");
    this.buf.width = W;
    this.buf.height = H;
    this.bctx = this.buf.getContext("2d");
    this.img = this.bctx.createImageData(W, H);
    this.palette = "standard";
    this.showNumbers = true;
    this.cw = 0; this.ch = 0; this.dpr = 1;
    this.s = 1; this.ox = 0; this.oy = 0; this.minS = 1;
    this.passiveCache = new Map();
    this.bufReady = false;
  }

  /* ---------- view ---------- */

  resize() {
    const cw = this.canvas.clientWidth || 1;
    const ch = this.canvas.clientHeight || cw / 2;
    const dpr = window.devicePixelRatio || 1;
    const ratio = this.cw ? cw / this.cw : 1;
    this.cw = cw; this.ch = ch; this.dpr = dpr;
    this.canvas.width = Math.round(cw * dpr);
    this.canvas.height = Math.round(ch * dpr);
    this.minS = cw / W;
    if (!this.s || this.s < this.minS) this.s = this.minS;
    else { this.s *= ratio; this.ox *= ratio; this.oy *= ratio; }
    this.clamp();
  }

  fit() { this.s = this.minS; this.clamp(true); }

  clamp(centre = false) {
    const s = this.s;
    const mw = W * s, mh = H * s;
    if (mw <= this.cw || centre) this.ox = (this.cw - mw) / 2;
    else this.ox = Math.min(0, Math.max(this.cw - mw, this.ox));
    if (mh <= this.ch || centre) this.oy = (this.ch - mh) / 2;
    else this.oy = Math.min(0, Math.max(this.ch - mh, this.oy));
  }

  zoomAt(px, py, factor) {
    const next = Math.min(MAX_SCALE, Math.max(this.minS, this.s * factor));
    const mapX = (px - this.ox) / this.s;
    const mapY = (py - this.oy) / this.s;
    this.s = next;
    this.ox = px - mapX * next;
    this.oy = py - mapY * next;
    this.clamp();
  }

  zoomCentre(factor) { this.zoomAt(this.cw / 2, this.ch / 2, factor); }

  panBy(dx, dy) {
    this.ox += dx;
    this.oy += dy;
    this.clamp();
  }

  // Scroll so a cell is on screen.
  reveal(c) {
    const col = c % W, row = Math.floor(c / W);
    const x = this.ox + col * this.s, y = this.oy + row * this.s;
    const m = this.s * 2;
    if (x < m) this.ox += m - x;
    if (x + this.s > this.cw - m) this.ox -= x + this.s - (this.cw - m);
    if (y < m) this.oy += m - y;
    if (y + this.s > this.ch - m) this.oy -= y + this.s - (this.ch - m);
    this.clamp();
  }

  cellAt(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    const px = clientX - rect.left, py = clientY - rect.top;
    const col = Math.floor((px - this.ox) / this.s);
    const row = Math.floor((py - this.oy) / this.s);
    if (col < 0 || row < 0 || col >= W || row >= H) return -1;
    return row * W + col;
  }

  /* ---------- colour ---------- */

  passiveColor(id) {
    if (this.passiveCache.has(id)) return this.passiveCache.get(id);
    let h = 0;
    const s = NAMES[id];
    for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
    const v = 58 + (h % 22);
    const rgb = [v, v + 4 + ((h >> 8) % 6), v - 6];
    this.passiveCache.set(id, rgb);
    return rgb;
  }

  cellRGB(g, c, pal) {
    const id = g.owner[c];
    if (id === 0) return [18, 26, 31];
    const f = g.factionOf(c);
    const rgb = f && pal[f] ? pal[f] : id === 1 ? [60, 66, 55] : this.passiveColor(id);
    const cap = g.capFor(c);
    const shade = cap ? 0.7 + 0.3 * Math.min(1, g.troops[c] / cap) : 0.85;
    return [rgb[0] * shade, rgb[1] * shade, rgb[2] * shade];
  }

  provRGB(g, p, pal) {
    const id = g.pOwner[p];
    const f = g.factionOfProv(p);
    const rgb = f && pal[f] ? pal[f] : id === 1 ? [60, 66, 55] : this.passiveColor(id);
    const cap = g.capForProv(p);
    const shade = cap ? 0.7 + 0.3 * Math.min(1, g.pTroops[p] / cap) : 0.85;
    return [rgb[0] * shade, rgb[1] * shade, rgb[2] * shade];
  }

  /* ---------- draw ---------- */

  // opts: { sel, kcell }. sel is a cell; its whole province is highlighted.
  draw(g, opts = {}) {
    const pal = R.FACTION_COLOR[this.palette] || R.FACTION_COLOR.standard;
    const { sel = -1, kcell = -1 } = opts;
    const prov = g.prov;
    const selP = sel >= 0 ? prov[sel] : 0;
    const geo = geometry(g);

    const targetP = new Uint8Array(g.P);
    if (selP) for (let p = 1; p < g.P; p++) if (g.canProvAttack(selP, p)) targetP[p] = 1;

    // 1. Sea and unnamed land: cell colours into the offscreen buffer, drawn once (they never change).
    // The province fills cover land, so only sea and unnamed land show through.
    if (!this.bufReady) {
      const data = this.img.data;
      for (let c = 0; c < N; c++) {
        const [r, gr, b] = this.cellRGB(g, c, pal);
        const i = c * 4;
        data[i] = r; data[i + 1] = gr; data[i + 2] = b; data[i + 3] = 255;
      }
      this.bctx.putImageData(this.img, 0, 0);
      this.bufReady = true;
    }

    const ctx = this.ctx;
    const k = this.dpr * this.s;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.imageSmoothingEnabled = false;
    ctx.setTransform(k, 0, 0, k, this.ox * this.dpr, this.oy * this.dpr);
    ctx.drawImage(this.buf, 0, 0);

    // 2. Provinces as smooth vector fills in cell units, so they stay sharp at any zoom.
    for (let p = 1; p < g.P; p++) {
      const path = geo[p];
      if (!path) continue;
      let [r, gr, b] = this.provRGB(g, p, pal);
      if (p === selP) { r = 255; gr = 240; b = 200; }
      else if (targetP[p]) { r = Math.min(255, r + 90); gr *= 0.55; b *= 0.55; }
      else if (g.capIsProv[p]) { r = Math.min(255, r + 25); gr = Math.min(255, gr + 25); b = Math.min(255, b + 25); }
      ctx.fillStyle = `rgb(${r | 0},${gr | 0},${b | 0})`;
      ctx.fill(path);
    }

    // 3. Borders and the selected province outline.
    ctx.lineJoin = "round";
    ctx.lineWidth = 1.1 / this.s;
    ctx.strokeStyle = "rgba(8,12,10,0.9)";
    for (let p = 1; p < g.P; p++) if (geo[p]) ctx.stroke(geo[p]);
    if (selP && geo[selP]) {
      ctx.lineWidth = 2.4 / this.s;
      ctx.strokeStyle = "#f7f3e3";
      ctx.stroke(geo[selP]);
    }

    // 4. Capitals and the keyboard cursor.
    ctx.lineWidth = 2 / this.s;
    ctx.strokeStyle = "#c9a24a";
    for (const cap of Object.values(g.capCell)) {
      const x = cap % W, y = Math.floor(cap / W);
      ctx.strokeRect(x + 0.1, y + 0.1, 0.8, 0.8);
    }
    if (kcell >= 0) {
      ctx.strokeStyle = "#e6e1cc";
      ctx.setLineDash([3 / this.s, 2 / this.s]);
      ctx.strokeRect((kcell % W) + 0.02, Math.floor(kcell / W) + 0.02, 0.96, 0.96);
      ctx.setLineDash([]);
    }

    // 5. Troop numbers, when zoomed in enough.
    if (this.showNumbers && this.s >= MIN_NUMBER_ZOOM) this.drawNumbers(g);
  }

  drawNumbers(g) {
    const ctx = this.ctx;
    const c0 = Math.max(0, Math.floor(-this.ox / this.s));
    const c1 = Math.min(W, Math.ceil((this.cw - this.ox) / this.s));
    const r0 = Math.max(0, Math.floor(-this.oy / this.s));
    const r1 = Math.min(H, Math.ceil((this.ch - this.oy) / this.s));
    if ((c1 - c0) * (r1 - r0) > MAX_NUMBER_CELLS) return;
    ctx.font = "0.42px 'JetBrains Mono', ui-monospace, monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineWidth = 0.1;
    ctx.strokeStyle = "rgba(0,0,0,0.75)";
    ctx.fillStyle = "#f7f3e3";
    const labels = g.pLabel;
    for (let p = 1; p < g.P; p++) {
      const c = labels[p];
      if (c < 0) continue;
      const col = c % W, row = (c - col) / W;
      if (col < c0 || col >= c1 || row < r0 || row >= r1) continue;
      if (!g.capForProv(p)) continue;
      const t = String(Math.floor(g.pTroops[p]));
      ctx.strokeText(t, col + 0.5, row + 0.55);
      ctx.fillText(t, col + 0.5, row + 0.55);
    }
  }
}
