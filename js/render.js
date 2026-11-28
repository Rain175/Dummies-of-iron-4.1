// Map renderer: draws the 180 x 90 cell grid on a canvas with zoom and pan.
// Combat is per province, so the selection, targets and troop numbers are per province too.
import * as R from "./rules.js";
import { W, H, N, NAMES } from "./game.js";

const MIN_NUMBER_ZOOM = 18;   // css px per cell before troop numbers appear
const MAX_NUMBER_CELLS = 6000;
const MAX_SCALE = 40;         // css px per cell at the closest zoom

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

  /* ---------- draw ---------- */

  // opts: { sel, kcell }. sel is a cell; its whole province is highlighted.
  draw(g, opts = {}) {
    const pal = R.FACTION_COLOR[this.palette] || R.FACTION_COLOR.standard;
    const { sel = -1, kcell = -1 } = opts;
    const prov = g.prov;
    const selP = sel >= 0 ? prov[sel] : 0;

    // Provinces the selected one can attack this turn.
    const targetP = new Uint8Array(g.P);
    if (selP) {
      for (let p = 1; p < g.P; p++) if (g.canProvAttack(selP, p)) targetP[p] = 1;
    }

    // 1. Province colours, with borders, into the offscreen buffer.
    const data = this.img.data;
    for (let c = 0; c < N; c++) {
      const p = prov[c];
      let [r, gr, b] = this.cellRGB(g, c, pal);
      if (p && selP === p) { r = 255; gr = 240; b = 200; }
      else if (p && targetP[p]) { r = Math.min(255, r + 90); gr *= 0.55; b *= 0.55; }
      else if (g.capSet.has(c)) { r = Math.min(255, r + 25); gr = Math.min(255, gr + 25); b = Math.min(255, b + 25); }
      if (p) {
        const col = c % W, row = (c - col) / W;
        const edge = (col < W - 1 && prov[c + 1] !== p) || (row < H - 1 && prov[c + W] !== p);
        if (edge) { r *= 0.45; gr *= 0.45; b *= 0.45; }
      }
      const i = c * 4;
      data[i] = r; data[i + 1] = gr; data[i + 2] = b; data[i + 3] = 255;
    }
    this.bctx.putImageData(this.img, 0, 0);

    // 2. Blit with zoom and pan, in device pixels.
    const ctx = this.ctx;
    const k = this.dpr * this.s;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.imageSmoothingEnabled = false;
    ctx.setTransform(k, 0, 0, k, this.ox * this.dpr, this.oy * this.dpr);
    ctx.drawImage(this.buf, 0, 0);

    // 3. Overlays in cell units.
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

    // 4. Troop numbers: one per province, at its label cell, when zoomed in enough.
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
