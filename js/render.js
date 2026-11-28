// Strategy renderer: detailed 1938 geography with interactive province-grid ownership.
import * as R from "./rules.js";
import { GRID_SCALE, W, H, N, NAMES, neighbours } from "./game.js";
import { MAP_BORDER_DATA } from "./map-borders.js";

const MIN_NUMBER_ZOOM = 4;
const MAX_SCALE = 40;         // css px per province at the closest zoom
const SCALED_BORDER_DATA = MAP_BORDER_DATA.replace(/-?\d*\.?\d+/g, (value) => String(Number(value) * GRID_SCALE));

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.buf = document.createElement("canvas");
    this.buf.width = W;
    this.buf.height = H;
    this.bctx = this.buf.getContext("2d");
    this.img = this.bctx.createImageData(W, H);
    this.mapPath = new Path2D(SCALED_BORDER_DATA);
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
    this.minS = Math.min(cw / W, ch / H);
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

  // Scroll so a province is on screen.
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

  // opts: { sel, kcell, targetName }
  draw(g, opts = {}) {
    const pal = R.FACTION_COLOR[this.palette] || R.FACTION_COLOR.standard;
    const { sel = -1, kcell = -1, targetName = null } = opts;
    const targets = new Set();
    if (sel >= 0) {
      for (const n of neighbours(sel)) if (g.canPlayerAttack(sel, n)) targets.add(n);
      for (const cap of Object.values(g.capCell)) if (g.canPlayerAttack(sel, cap)) targets.add(cap);
    }

    // 1. Province colours into the offscreen buffer.
    const data = this.img.data;
    for (let c = 0; c < N; c++) {
      let [r, gr, b] = this.cellRGB(g, c, pal);
      if (c === sel) { r = 255; gr = 240; b = 200; }
      else if (targets.has(c)) { r = Math.min(255, r + 90); gr *= 0.55; b *= 0.55; }
      else if (targetName && g.nameOf(c) === targetName) {
        r = Math.min(255, r + 36);
        gr = Math.min(255, gr + 17);
      }
      else if (g.capSet.has(c)) { r = Math.min(255, r + 25); gr = Math.min(255, gr + 25); b = Math.min(255, b + 25); }
      const i = c * 4;
      data[i] = r; data[i + 1] = gr; data[i + 2] = b; data[i + 3] = 255;
    }
    this.bctx.putImageData(this.img, 0, 0);

    // 2. Blit with zoom and pan, in device pixels.
    const ctx = this.ctx;
    const k = this.dpr * this.s;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    const ocean = ctx.createRadialGradient(
      this.canvas.width * 0.5, this.canvas.height * 0.43, 0,
      this.canvas.width * 0.5, this.canvas.height * 0.5, Math.max(this.canvas.width, this.canvas.height) * 0.72,
    );
    ocean.addColorStop(0, "#18343b");
    ocean.addColorStop(1, "#071319");
    ctx.fillStyle = ocean;
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.imageSmoothingEnabled = true;
    ctx.setTransform(k, 0, 0, k, this.ox * this.dpr, this.oy * this.dpr);
    ctx.save();
    ctx.clip(this.mapPath, "evenodd");
    ctx.drawImage(this.buf, 0, 0);
    ctx.restore();
    this.drawGraticule(ctx);
    this.drawVectorBorders(ctx);
    const reduceMotion = document.body.classList.contains("reduce-motion");
    this.drawBorders(ctx, g, targetName, performance.now() / 1000, reduceMotion);
    if (!reduceMotion) this.drawMovements(ctx, g.S.attacksInTransit);

    // 3. Overlays in province units.
    ctx.lineWidth = 1.2 / this.s;
    ctx.strokeStyle = "#f1c96e";
    ctx.fillStyle = "#09171b";
    for (const cap of Object.values(g.capCell)) {
      const x = cap % W, y = Math.floor(cap / W);
      ctx.beginPath();
      ctx.arc(x + 0.5, y + 0.5, Math.max(0.2, 3 / this.s), 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    if (sel >= 0) {
      ctx.strokeStyle = "#f7f3e3";
      ctx.lineWidth = 1.8 / this.s;
      ctx.strokeRect((sel % W) + 0.05, Math.floor(sel / W) + 0.05, 0.9, 0.9);
    }
    if (kcell >= 0) {
      ctx.strokeStyle = "#e6e1cc";
      ctx.setLineDash([3 / this.s, 2 / this.s]);
      ctx.strokeRect((kcell % W) + 0.02, Math.floor(kcell / W) + 0.02, 0.96, 0.96);
      ctx.setLineDash([]);
    }
    if (!reduceMotion) this.drawCombatEffects(ctx, g.combatEffects);

    // 4. One national army total per country.
    if (this.showNumbers && this.s >= MIN_NUMBER_ZOOM) this.drawNumbers(g, targetName);
  }

  drawGraticule(ctx) {
    ctx.save();
    ctx.beginPath();
    for (let x = 0; x <= W; x += 30 * GRID_SCALE) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, H);
    }
    for (let y = 0; y <= H; y += 15 * GRID_SCALE) {
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
    }
    ctx.lineWidth = 0.35 / this.s;
    ctx.strokeStyle = "rgba(181, 210, 199, 0.16)";
    ctx.stroke();
    ctx.restore();
  }

  drawVectorBorders(ctx) {
    ctx.save();
    ctx.lineWidth = 0.55 / this.s;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = "rgba(8, 18, 19, 0.7)";
    ctx.stroke(this.mapPath);
    ctx.restore();
  }

  drawBorders(ctx, g, targetName, time, reduceMotion) {
    ctx.save();
    const country = new Path2D();
    const target = new Path2D();
    const front = new Path2D();
    const spores = [];
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const c = y * W + x;
        const owner = g.owner[c];
        if (x + 1 < W && owner !== g.owner[c + 1]) {
          const next = g.owner[c + 1];
          if (owner !== 0 && next !== 0) {
            if (g.isCountryEnemy(NAMES[owner], NAMES[next])) {
              front.moveTo(x + 1, y);
              front.lineTo(x + 1, y + 1);
              if ((c + next) % 9 === 0) spores.push(x + 1, y, 0, 1);
            }
            const path = targetName && (NAMES[owner] === targetName || NAMES[next] === targetName)
              ? target
              : g.factionOf(c) !== g.factionOf(c + 1) ? country : null;
            if (path) {
              path.moveTo(x + 1, y);
              path.lineTo(x + 1, y + 1);
            }
          }
        }
        if (y + 1 < H && owner !== g.owner[c + W]) {
          const next = g.owner[c + W];
          if (owner !== 0 && next !== 0) {
            if (g.isCountryEnemy(NAMES[owner], NAMES[next])) {
              front.moveTo(x, y + 1);
              front.lineTo(x + 1, y + 1);
              if ((c + next) % 9 === 0) spores.push(x, y + 1, 1, 0);
            }
            const path = targetName && (NAMES[owner] === targetName || NAMES[next] === targetName)
              ? target
              : g.factionOf(c) !== g.factionOf(c + W) ? country : null;
            if (path) {
              path.moveTo(x, y + 1);
              path.lineTo(x + 1, y + 1);
            }
          }
        }
      }
    }
    ctx.lineWidth = 0.48 / this.s;
    ctx.lineCap = "round";
    ctx.strokeStyle = "rgba(8, 18, 19, 0.76)";
    ctx.stroke(country);
    if (targetName) {
      ctx.lineWidth = 0.8 / this.s;
      ctx.strokeStyle = "rgba(232, 183, 91, 0.88)";
      ctx.stroke(target);
    }
    if (!reduceMotion && spores.length) {
      ctx.lineWidth = 1.15 / this.s;
      ctx.strokeStyle = `rgba(255, 185, 83, ${0.34 + 0.16 * Math.sin(time * 2.2)})`;
      ctx.shadowColor = "rgba(255, 155, 64, 0.75)";
      ctx.shadowBlur = 1.2 / this.s;
      ctx.stroke(front);
      ctx.shadowBlur = 0;
      ctx.fillStyle = "#ffe0a0";
      const size = Math.max(0.12, 0.8 / this.s);
      for (let i = 0; i < spores.length; i += 4) {
        const x = spores[i], y = spores[i + 1], dx = spores[i + 2], dy = spores[i + 3];
        const phase = (time * 0.42 + i * 0.017) % 1;
        ctx.globalAlpha = 0.25 + 0.55 * (0.5 + 0.5 * Math.sin(time * 4 + i));
        ctx.fillRect(x + dx * phase - size / 2, y + dy * phase - size / 2, size, size);
      }
    }
    ctx.restore();
  }

  drawCombatEffects(ctx, effects) {
    ctx.save();
    for (const effect of effects) {
      const progress = Math.min(1, effect.age / (effect.duration || 0.65));
      const sx = (effect.src % W) + 0.5;
      const sy = Math.floor(effect.src / W) + 0.5;
      const tx = (effect.tgt % W) + 0.5;
      const ty = Math.floor(effect.tgt / W) + 0.5;
      const x = sx + (tx - sx) * progress;
      const y = sy + (ty - sy) * progress;
      const color = effect.won ? "#f4d276" : "#f07861";
      if (!effect.bySea) {
        ctx.globalAlpha = 1 - progress;
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.8 / this.s;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(tx, ty);
        ctx.stroke();
      }
      ctx.fillStyle = "#fff4d8";
      ctx.beginPath();
      ctx.arc(x, y, Math.max(0.15, 2 / this.s), 0, Math.PI * 2);
      ctx.fill();
      if (effect.captured) {
        const spread = Math.max(0, (progress - 0.22) / 0.78);
        const particles = effect.bySea ? 16 : 12;
        const spreadRadius = effect.bySea ? 4.2 : 3.2;
        ctx.strokeStyle = color;
        ctx.globalAlpha = (1 - spread) * 0.75;
        ctx.lineWidth = 1 / this.s;
        ctx.beginPath();
        ctx.arc(tx, ty, 0.25 + spread * spreadRadius, 0, Math.PI * 2);
        ctx.stroke();
        for (let i = 0; i < particles; i++) {
          const angle = i * Math.PI * 2 / particles + effect.tgt;
          const radius = spread * (1.2 + (i % 4) * 0.45) * (effect.bySea ? 1.25 : 1);
          const size = Math.max(0.12, (i % 3 ? 0.65 : 0.9) / this.s);
          ctx.globalAlpha = (1 - spread) * (0.5 + (i % 2) * 0.3);
          ctx.fillStyle = i % 3 ? color : "#fff4d8";
          ctx.fillRect(tx + Math.cos(angle) * radius - size / 2, ty + Math.sin(angle) * radius - size / 2, size, size);
        }
      }
      const impact = Math.max(0, (progress - 0.58) / 0.42);
      if (impact > 0) {
        ctx.globalAlpha = (1 - impact) * 0.9;
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.4 / this.s;
        ctx.beginPath();
        ctx.arc(tx, ty, (0.25 + impact * 1.8), 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = "#fff4d8";
        ctx.globalAlpha = (1 - impact) * 0.28;
        ctx.beginPath();
        ctx.arc(tx, ty, impact * 1.15, 0, Math.PI * 2);
        ctx.fill();
        for (let i = 0; i < 8; i++) {
          const angle = i * Math.PI / 4 + effect.tgt;
          const radius = impact * (0.55 + (i % 3) * 0.35);
          const size = 1.1 / this.s;
          ctx.globalAlpha = (1 - impact) * (0.55 + (i % 2) * 0.25);
          ctx.fillStyle = i % 3 ? color : "#fff4d8";
          ctx.fillRect(tx + Math.cos(angle) * radius - size / 2, ty + Math.sin(angle) * radius - size / 2, size, size);
        }
      }
    }
    ctx.restore();
  }

  drawMovements(ctx, movements) {
    ctx.save();
    for (const movement of movements) {
      const progress = Math.max(0, Math.min(1, 1 - movement.remaining / movement.duration));
      const from = movement.from;
      const sx = (from % W) + 0.5, sy = Math.floor(from / W) + 0.5;
      let dx = (movement.tgt % W) + 0.5 - sx;
      if (dx > W / 2) dx -= W;
      else if (dx < -W / 2) dx += W;
      const ty = Math.floor(movement.tgt / W) + 0.5;
      const x = sx + dx * progress, y = sy + (ty - sy) * progress;
      ctx.globalAlpha = 0.55;
      ctx.strokeStyle = movement.bySea ? "#64c4d2" : "#f4d276";
      ctx.lineWidth = 0.8 / this.s;
      ctx.setLineDash([1.2 / this.s, 1.8 / this.s]);
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(x, y);
      ctx.stroke();
      ctx.setLineDash([]);

      const pulse = (progress * 5 + movement.src) % 1;
      for (let i = 0; i < 4; i++) {
        const trail = (pulse + i * 0.22) % 1;
        const px = sx + dx * Math.max(0, progress - trail * 0.08);
        const py = sy + (ty - sy) * Math.max(0, progress - trail * 0.08);
        ctx.globalAlpha = 0.25 + (1 - trail) * 0.55;
        ctx.fillStyle = movement.bySea ? "#9de8ef" : "#ffe4a3";
        const size = (i % 2 ? 0.85 : 1.2) / this.s;
        ctx.fillRect(px - size / 2, py - size / 2, size, size);
      }

      if (movement.bySea) {
        ctx.globalAlpha = 1;
        ctx.fillStyle = "#4b2515";
        ctx.fillRect(x - 0.65, y + 0.22, 1.3, 0.23);
        ctx.fillStyle = "#d8aa61";
        ctx.fillRect(x - 0.42, y + 0.02, 0.82, 0.2);
        ctx.fillStyle = "#fff0c4";
        ctx.fillRect(x - 0.08, y - 0.64, 0.14, 0.65);
        ctx.fillRect(x + 0.08, y - 0.48, 0.43, 0.4);
        ctx.fillStyle = "#75d6df";
        ctx.fillRect(x - 0.38, y + 0.5, 0.76, 0.09);
      } else {
        ctx.globalAlpha = 0.95;
        ctx.fillStyle = "#fff0c4";
        ctx.fillRect(x - 0.1, y - 0.1, 0.2, 0.2);
      }
    }
    ctx.restore();
  }

  drawNumbers(g, targetName) {
    const ctx = this.ctx;
    const totals = new Float64Array(NAMES.length);
    const xTotals = new Float64Array(NAMES.length);
    const yTotals = new Float64Array(NAMES.length);
    const cells = new Uint32Array(NAMES.length);
    for (let c = 0; c < N; c++) {
      const owner = g.owner[c];
      if (!owner) continue;
      totals[owner] += g.troops[c];
      xTotals[owner] += (c % W) + 0.5;
      yTotals[owner] += Math.floor(c / W) + 0.5;
      cells[owner]++;
    }

    const fontSize = 11 / Math.max(1, this.s);
    ctx.font = `700 ${fontSize}px 'JetBrains Mono', ui-monospace, monospace`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const labels = [];
    for (let id = 1; id < NAMES.length; id++) {
      if (!cells[id] || totals[id] < 1) continue;
      const cap = g.capCell[NAMES[id]];
      const c = cap !== undefined && g.owner[cap] === id ? cap : -1;
      const x = c >= 0 ? (c % W) + 0.5 : xTotals[id] / cells[id];
      const y = c >= 0 ? Math.floor(c / W) + 0.5 : yTotals[id] / cells[id];
      const text = Math.floor(totals[id]).toLocaleString("en");
      labels.push({ id, x, y, text, target: NAMES[id] === targetName, priority: (NAMES[id] === targetName ? 100000000 : 0) + totals[id] });
    }
    labels.sort((a, b) => b.priority - a.priority);
    const occupied = [];
    for (const label of labels) {
      const screenX = this.ox + label.x * this.s;
      const screenY = this.oy + label.y * this.s;
      if (screenX < 0 || screenX > this.cw || screenY < 0 || screenY > this.ch) continue;
      const width = ctx.measureText(label.text).width;
      const height = fontSize;
      const box = {
        left: screenX - width * this.s / 2 - 4,
        right: screenX + width * this.s / 2 + 4,
        top: screenY - height * this.s / 2 - 3,
        bottom: screenY + height * this.s / 2 + 3,
      };
      if (occupied.some((other) => box.left < other.right && box.right > other.left && box.top < other.bottom && box.bottom > other.top)) continue;
      occupied.push(box);

      const paddingX = 4 / this.s, paddingY = 3 / this.s;
      ctx.fillStyle = "rgba(5, 13, 17, .86)";
      ctx.strokeStyle = label.target ? "#e2b65c" : "#b9c9c4";
      ctx.lineWidth = 0.7 / this.s;
      ctx.fillRect(label.x - width / 2 - paddingX, label.y - height / 2 - paddingY, width + paddingX * 2, height + paddingY * 2);
      ctx.strokeRect(label.x - width / 2 - paddingX, label.y - height / 2 - paddingY, width + paddingX * 2, height + paddingY * 2);
      ctx.fillStyle = "#f7f3e3";
      ctx.fillText(label.text, label.x, label.y);
    }
  }
}
