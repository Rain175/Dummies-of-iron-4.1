// UI controller: panels, dialogue, letters, overlays, pointer and keyboard controls.
import * as R from "./rules.js";
import { STAGES, FIGURES } from "./content.js";
import { Game, W, H } from "./game.js";
import { Renderer } from "./render.js";
import { saveGame, saveSettings } from "./storage.js";
import { Sound } from "./sound.js";

const $ = (id) => document.getElementById(id);
const collapseBtn = (id) => {
  const c = $(id) && $(id).classList.contains("collapsed");
  return `<button type="button" class="collapse-btn" data-act="collapse" data-v="${id}" aria-expanded="${!c}" aria-label="${c ? "Expand" : "Collapse"} panel">${c ? "\u25B8" : "\u25BE"}</button>`;
};
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const num = (n) => Math.floor(n).toLocaleString("en");
const pad2 = (n) => String(n).padStart(2, "0");

const FACTION_LABEL = {
  china: "China", warlord: "Warlords", axis: "Axis", allied: "Allies", soviet: "USSR", usa: "USA", passive: "Neutral",
};
const LEGEND = [["china", "China"], ["warlord", "Warlords"], ["axis", "Axis"], ["allied", "Allies"], ["soviet", "USSR"], ["usa", "USA"]];
const DEFAULT_HOVER = "Click a province you hold, then an enemy next to it (or an enemy capital, once you can invade). Drag to pan, scroll to zoom.";

function slot(el, src, label) {
  el.innerHTML = `<span class="slot">${esc(label)}: ${esc(src)}</span><img alt="" src="${esc(src)}">`;
  const img = el.querySelector("img");
  img.addEventListener("error", () => img.remove());
}

export class UI {
  constructor(app) {
    this.app = app;
    this.sound = new Sound();
    this.toastId = 0;
    this.sel = -1;
    this.kcell = -1;
    this.hover = -1;
    this.tab = "mission";
    this.sig = "";
    this.vnKey = "";
    this.confirmReset = false;
    this.endDismissed = false;
    this.overlay = null;
    this.uiPaused = false;
    this.pts = new Map();
    this.drag = null;
    this.pinch = 0;
    this.canvas = $("map");
    this.r = new Renderer(this.canvas);
    this.applySettings();
    this.bind();
    this.r.resize();
    this.r.fit();
    this.refresh(true);
    this.updateHover();
  }

  get g() { return this.app.game; }

  /* ---------- settings ---------- */

  applySettings() {
    const s = this.app.settings;
    const b = document.body;
    b.classList.toggle("cb", !!s.colourBlind);
    b.classList.toggle("reduce-motion", !!s.reduceMotion);
    b.classList.toggle("large-text", !!s.largeText);
    this.r.palette = s.colourBlind ? "colorblind" : "standard";
    this.r.showNumbers = s.numbers !== false;
    this.sound.enabled = s.sound !== false;
    document.querySelectorAll("[data-setting]").forEach((i) => {
      const k = i.dataset.setting;
      if (i.tagName === "SELECT") i.value = s[k] || R.DEFAULT_DIFFICULTY;
      else if (i.type === "text") i.value = s[k] || "";
      else i.checked = k === "numbers" ? s.numbers !== false : !!s[k];
    });
    const pal = R.FACTION_COLOR[this.r.palette];
    $("legend").innerHTML = LEGEND.map(([k, l]) => `<span><i style="background:rgb(${pal[k].join(",")})"></i>${l}</span>`).join("")
      + `<span><i style="background:rgb(58,62,52)"></i>Neutral (cannot be attacked)</span>`;
  }

  setSetting(k, v) {
    this.app.settings[k] = v;
    saveSettings(this.app.settings);
    this.applySettings();
  }

  /* ---------- input ---------- */

  bind() {
    document.addEventListener("click", (e) => this.onClick(e));
    document.addEventListener("change", (e) => {
      const i = e.target.closest && e.target.closest("[data-setting]");
      if (!i) return;
      let v = i.type === "checkbox" ? i.checked : i.value;
      if (i.dataset.setting === "distributeKey") v = String(v).trim().slice(0, 1).toLowerCase() || "d";
      this.setSetting(i.dataset.setting, v);
    });
    document.addEventListener("keydown", (e) => this.onKey(e));

    const cv = this.canvas;
    cv.addEventListener("pointerdown", (e) => {
      cv.setPointerCapture(e.pointerId);
      this.pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.pts.size === 1) this.drag = { sx: e.clientX, sy: e.clientY, moved: false };
      if (this.pts.size === 2) { this.pinch = this.pinchDist(); this.drag = null; }
    });
    cv.addEventListener("pointermove", (e) => {
      const p = this.pts.get(e.pointerId);
      if (!p) { this.setHover(this.r.cellAt(e.clientX, e.clientY)); return; }
      if (this.pts.size === 1 && this.drag) {
        this.r.panBy(e.clientX - p.x, e.clientY - p.y);
        if (Math.hypot(e.clientX - this.drag.sx, e.clientY - this.drag.sy) > 6) this.drag.moved = true;
      } else if (this.pts.size === 2) {
        const d = this.pinchDist();
        if (this.pinch > 0) { const m = this.mid(); this.r.zoomAt(m.x, m.y, d / this.pinch); }
        this.pinch = d;
        if (this.drag) this.drag.moved = true;
      }
      p.x = e.clientX; p.y = e.clientY;
    });
    const up = (e) => {
      const single = this.pts.size === 1 && this.drag;
      this.pts.delete(e.pointerId);
      if (e.type === "pointerup" && single && !this.drag.moved) {
        this.clickCell(this.r.cellAt(e.clientX, e.clientY));
      }
      if (this.pts.size === 0) this.drag = null;
      if (this.pts.size < 2) this.pinch = 0;
    };
    cv.addEventListener("pointerup", up);
    cv.addEventListener("pointercancel", up);
    cv.addEventListener("pointerleave", () => { if (this.pts.size === 0) this.setHover(-1); });
    cv.addEventListener("wheel", (e) => {
      e.preventDefault();
      const rect = cv.getBoundingClientRect();
      this.r.zoomAt(e.clientX - rect.left, e.clientY - rect.top, e.deltaY < 0 ? 1.15 : 1 / 1.15);
    }, { passive: false });

    const resize = () => this.r.resize();
    if (window.ResizeObserver) new ResizeObserver(resize).observe(cv);
    else window.addEventListener("resize", resize);
  }

  pinchDist() {
    const [a, b] = [...this.pts.values()];
    return Math.hypot(a.x - b.x, a.y - b.y);
  }
  mid() {
    const [a, b] = [...this.pts.values()];
    const rect = this.canvas.getBoundingClientRect();
    return { x: (a.x + b.x) / 2 - rect.left, y: (a.y + b.y) / 2 - rect.top };
  }

  onClick(e) {
    const act = e.target.closest && e.target.closest("[data-act]");
    if (act) return this.act(act.dataset.act, act);
    if (e.target.matches && e.target.matches("[data-backdrop]")) return this.closeOverlay();
    if (this.g.vn && e.target.closest("#vn")) { this.g.vnAdvance(); return this.changed(); }
  }

  onKey(e) {
    const g = this.g;
    if (e.key === "Escape") {
      if (g.vn) { g.vnSkip(); return this.changed(); }
      if (this.overlay) return this.closeOverlay();
      if (this.sel >= 0 || this.kcell >= 0) { this.sel = -1; this.kcell = -1; this.updateHover(); }
      return;
    }
    if (g.vn) {
      if (e.key === " " || e.key === "Enter") { e.preventDefault(); g.vnAdvance(); this.changed(); }
      return;
    }
    if (this.overlay) return;
    const t = e.target;
    if (t && t.closest && t.closest("input,textarea,select")) return;
    if (!e.ctrlKey && !e.metaKey && !e.altKey && e.key.length === 1
      && e.key.toLowerCase() === String(this.app.settings.distributeKey || "d").toLowerCase()) {
      if (!g.vn) { g.autoDistribute(); this.statDay = -1; this.changed(); }
      return;
    }
    const onButton = t && t.tagName === "BUTTON";
    const onCanvas = document.activeElement === this.canvas;

    if (onCanvas && ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)) {
      e.preventDefault();
      const dx = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0;
      const dy = e.key === "ArrowUp" ? -1 : e.key === "ArrowDown" ? 1 : 0;
      const base = this.kcell >= 0 ? this.kcell : this.sel >= 0 ? this.sel : (H / 2) * W + W / 2;
      const col = Math.min(W - 1, Math.max(0, (base % W) + dx));
      const row = Math.min(H - 1, Math.max(0, Math.floor(base / W) + dy));
      this.kcell = row * W + col;
      this.r.reveal(this.kcell);
      return this.updateHover();
    }
    if (onCanvas && (e.key === "Enter" || e.key === " ") && this.kcell >= 0) {
      e.preventDefault();
      return this.clickCell(this.kcell);
    }
    if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key) && !onButton) {
      e.preventDefault();
      const d = 40;
      this.r.panBy(e.key === "ArrowLeft" ? d : e.key === "ArrowRight" ? -d : 0, e.key === "ArrowUp" ? d : e.key === "ArrowDown" ? -d : 0);
      return;
    }
    if (onButton) return;
    switch (e.key) {
      case " ": case "p": case "P": e.preventDefault(); g.S.paused = !g.S.paused; break;
      case "1": g.S.speed = 1; break;
      case "2": g.S.speed = 2; break;
      case "4": g.S.speed = 4; break;
      case "+": case "=": this.r.zoomCentre(1.25); break;
      case "-": case "_": this.r.zoomCentre(0.8); break;
      case "0": this.r.fit(); break;
      case "h": case "H": case "?": return this.openOverlay("help");
      default: return;
    }
    this.changed();
  }

  setHover(c) {
    if (c === this.hover) return;
    this.hover = c;
    this.updateHover();
  }

  clickCell(c) {
    if (c < 0 || this.g.vn) return;
    this.sel = this.g.clickCell(c, this.sel);
    this.kcell = c;
    this.changed();
  }

  act(name, el) {
    const g = this.g, S = g.S, v = el.dataset.v;
    switch (name) {
      case "speed": S.speed = Number(v); break;
      case "pause": S.paused = !S.paused; break;
      case "tab": this.tab = v; break;
      case "zoom-in": this.r.zoomCentre(1.25); break;
      case "zoom-out": this.r.zoomCentre(0.8); break;
      case "fit": this.r.fit(); break;
      case "accept": g.accept(); break;
      case "decline": g.decline(); break;
      case "clear": this.sel = -1; break;
      case "autodist": g.autoDistribute(); this.statDay = -1; break;
      case "collapse": {
        const panel = $(el.dataset.v);
        if (panel) panel.classList.toggle("collapsed");
        el.setAttribute("aria-expanded", String(!(panel && panel.classList.contains("collapsed"))));
        break;
      }
      case "panels": { const m = $("mission"); m.classList.toggle("show-side"); el.setAttribute("aria-pressed", String(m.classList.contains("show-side"))); break; }
      case "letter": return this.openLetter(Number(v));
      case "vn-skip": g.vnSkip(); break;
      case "open": return this.openOverlay(v);
      case "close": return this.closeOverlay();
      case "restart": return this.restart(true);
      case "surrender":
        if (!this.confirmSurrender) {
          this.confirmSurrender = true;
          this.statDay = -1; this.refresh(true);
          setTimeout(() => { this.confirmSurrender = false; this.statDay = -1; this.refresh(true); }, 4000);
          return;
        }
        this.confirmSurrender = false;
        return this.restart(true);
      case "dismiss-end": this.endDismissed = true; break;
      case "reset":
        if (!this.confirmReset) {
          this.confirmReset = true;
          this.refresh(true);
          setTimeout(() => { this.confirmReset = false; this.refresh(true); }, 4000);
          return;
        }
        return this.restart(false);
      case "export":
        $("save-text").value = JSON.stringify(g.serialize());
        $("save-msg").textContent = "Save exported. Select the text and copy it somewhere safe.";
        return this.selectSave();
      case "import": return this.importSave();
      case "copy": return this.copySave();
      case "select": return this.selectSave();
      default: return;
    }
    this.changed();
  }

  /* ---------- overlays ---------- */

  openOverlay(name) {
    if (this.overlay) this.closeOverlay(true);
    this.overlay = name;
    $(name).hidden = false;
    if (!this.g.S.paused) { this.g.S.paused = true; this.uiPaused = true; }
    const focus = $(name).querySelector("[data-autofocus]") || $(name).querySelector("button");
    if (focus) focus.focus();
    this.changed();
  }

  closeOverlay(silent) {
    if (!this.overlay) return;
    $(this.overlay).hidden = true;
    this.overlay = null;
    if (this.uiPaused) { this.g.S.paused = false; this.uiPaused = false; }
    if (!silent) this.changed();
  }

  openLetter(i) {
    const L = STAGES[i].letter;
    $("letter-title").textContent = L.title;
    $("letter-body").textContent = L.body;
    this.openOverlay("letter");
  }

  restart(keepLetters) {
    this.app.game = Game.create(keepLetters ? this.g.S.letters : [], this.app.settings.difficulty || R.DEFAULT_DIFFICULTY);
    this.sel = -1; this.kcell = -1; this.confirmReset = false; this.vnKey = ""; this.endDismissed = false;
    this.uiPaused = false;
    if (this.overlay) { $(this.overlay).hidden = true; this.overlay = null; }
    saveGame(this.g.serialize());
    this.refresh(true);
  }

  selectSave() {
    const t = $("save-text");
    t.focus();
    t.select();
  }
  async copySave() {
    const text = $("save-text").value;
    try {
      await navigator.clipboard.writeText(text);
      $("save-msg").textContent = "Copied.";
    } catch (_) {
      this.selectSave();
      $("save-msg").textContent = "Copy is blocked here. The text is selected, so press Ctrl+C.";
    }
  }
  importSave() {
    try {
      const data = JSON.parse($("save-text").value);
      this.app.game = Game.fromSave(data);
      this.sel = -1; this.kcell = -1; this.vnKey = ""; this.uiPaused = false; this.endDismissed = false;
      $("save-msg").textContent = "Save loaded.";
      if (this.overlay) { $(this.overlay).hidden = true; this.overlay = null; }
      saveGame(this.g.serialize());
      this.refresh(true);
    } catch (err) {
      $("save-msg").textContent = "That text is not a valid save: " + err.message;
    }
  }

  /* ---------- rendering ---------- */

  changed() {
    saveGame(this.g.serialize());
    this.refresh();
  }

  // Structure rebuilds only when something structural changes. Numbers update every frame in frame().
  refresh(force = false) {
    const g = this.g, S = g.S;
    const key = JSON.stringify([
      S.stage, S.victory, S.over, S.introDone, S.allianceAccepted, S.betrayed, S.paused, S.speed,
      S.letters, S.log[0], S.log.length, !!g.vn, g.queue.length, this.sel, this.tab, this.confirmReset, this.endDismissed,
      g.canDecide(), g.declineActive(), this.overlay,
    ]);
    if (force || key !== this.sig) {
      this.sig = key;
      this.renderSide();
      this.renderLetters();
      this.renderEnd();
    }
    this.renderChrome();
    this.renderVN();
  }

  renderChrome() {
    const g = this.g, S = g.S;
    document.querySelectorAll("[data-act=speed]").forEach((b) => b.setAttribute("aria-pressed", String(Number(b.dataset.v) === S.speed)));
    const pb = $("btn-pause");
    pb.textContent = S.paused ? "Resume" : "Pause";
    pb.setAttribute("aria-pressed", String(S.paused));
    $("status").textContent = g.ended ? "Ended" : g.vn ? "Dialogue" : S.paused ? "Paused" : "Running";
    const hasLetters = S.letters.length > 0;
    $("tab-gallery").hidden = !hasLetters;
    $("letter-count").textContent = hasLetters ? `(${S.letters.length})` : "";
    if (!hasLetters && this.tab === "gallery") this.tab = "mission";
    document.querySelectorAll("[data-act=tab]").forEach((t) => t.setAttribute("aria-selected", String(t.dataset.v === this.tab)));
    $("mission").hidden = this.tab !== "mission";
    $("gallery").hidden = this.tab !== "gallery";
    $("date").textContent = fmtDate(S.gameSeconds);
    const day = Math.floor(S.gameSeconds);
    if (day !== this.statDay) { this.statDay = day; this.renderStats(); }
    const days = Math.floor(S.gameSeconds);
    $("days-left").textContent = `Day ${num(days)} of ${num(R.DEADLINE_DAYS)} · ${num(Math.max(0, R.DEADLINE_DAYS - days))} days left`;
  }

  renderStats() {
    const g = this.g, S = g.S;
    const st = g.factionStats();
    const rows = [["china", "You (China)"], ["warlord", "Warlords"], ["axis", "Axis"], ["allied", "Allies"], ["usa", "USA"], ["soviet", "USSR"], ["passive", "Neutral"]];
    const level = R.DIFFICULTY[S.difficulty] || R.DIFFICULTY[R.DEFAULT_DIFFICULTY];
    const levelIdx = Object.keys(R.DIFFICULTY).indexOf(S.difficulty);
    const mine = st.china ? st.china.troops : 0;
    const enemy = rows.slice(1, 6).reduce((a, [f]) => a + (st[f] ? st[f].troops : 0), 0);
    const share = mine + enemy > 0 ? mine / (mine + enemy) : 0;
    const body = rows.filter(([f]) => st[f]).map(([f, label]) => `<tr><td>${esc(label)}</td><td>${num(st[f].provinces)}</td><td>${num(Math.round(st[f].troops))}</td></tr>`).join("");
    $("stats").innerHTML = `<div class="panel-h"><span>Statistics</span><span class="tag ${S.difficulty === "nightmare" ? "alert" : "brass"}">${esc(level.label)}</span>${collapseBtn("stats")}</div>
      <div class="panel-b">
        <div class="meter" role="img" aria-label="Difficulty ${esc(level.label)}">${[0, 1, 2, 3].map((i) => `<i class="${i <= levelIdx ? "on" : ""}"></i>`).join("")}</div>
        <table class="stats"><thead><tr><th>Faction</th><th>Provinces</th><th>Troops</th></tr></thead><tbody>${body}</tbody></table>
        <div class="balance"><span>Your share of troops on the map</span>
          <div class="bar" role="meter" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(share * 100)}"><i style="width:${(share * 100).toFixed(1)}%"></i></div>
        </div>
        <div class="row"><button type="button" data-act="autodist" title="Spread spare troops over every province that borders another country">Distribute troops to the border</button>
          <button type="button" class="danger" data-act="surrender" title="Give up this campaign and start again (letters are kept)">${this.confirmSurrender ? "Click again to surrender" : "Surrender"}</button></div>
      </div>`;
  }

  renderSide() {
    const g = this.g, S = g.S, st = STAGES[S.stage];
    let obj;
    if (S.victory) {
      obj = `<div class="panel-h"><span>Complete</span><span class="tag brass">Victory</span>${collapseBtn("objective-panel")}</div>
        <div class="panel-b"><div class="objective">Victory</div><p>The USSR has fallen. Stage 7 complete.</p></div>`;
    } else {
      const canDecide = g.canDecide();
      obj = `<div class="panel-h"><span>Stage ${S.stage + 1} of ${STAGES.length}</span>
          <span class="tag ${S.betrayed ? "alert" : "brass"}">${S.betrayed ? "Betrayal" : "Campaign"}</span>${collapseBtn("objective-panel")}</div>
        <div class="panel-b">
          <div class="objective">${esc(st.objective)}</div>
          <div class="timer">Stage time <b data-live="stage-time"></b> · pacing target ${R.fmtClock(R.PACE_SECONDS)}</div>
          <div class="progress" data-live="progress"></div>
          <p class="note">${esc(st.note)}</p>
          ${st.decision ? `<div class="row">
            <button type="button" class="primary" data-act="accept" ${canDecide ? "" : "disabled"}>Accept alliance</button>
            <button type="button" data-act="decline" ${canDecide ? "" : "disabled"}><span data-live="decline">Decline (60s no attacks on USSR)</span></button>
          </div>` : ""}
          ${S.stage === 4 ? `<p class="note">The Allies attack Germany. China never attacks it.</p>` : ""}
          ${S.stage >= R.INVASION_STAGE ? `<p class="note">Naval invasion: coastal provinces can attack distant enemies.</p>` : ""}
        </div>`;
    }
    $("objective-panel").innerHTML = obj;

    let side = `<div class="panel-h"><span>Stages</span>${collapseBtn("side-panel")}</div><div class="panel-b"><ol class="stages">`;
    STAGES.forEach((s, i) => {
      const done = i < S.stage || S.victory;
      const now = i === S.stage && !S.victory;
      side += `<li class="${done ? "done" : now ? "now" : ""}"><span class="n">${pad2(i + 1)}</span><span>${esc(s.title)}</span><span class="tag">${done ? "done" : now ? "now" : "locked"}</span></li>`;
    });
    side += `</ol>`;
    if (S.betrayed) side += `<p class="banner">USSR betrayal. Attack incoming.</p>`;
    side += `<div class="panel-h mt"><span>Log</span></div><div class="log">`;
    side += (S.log.length ? S.log.slice(0, 12) : ["No events yet."]).map((l) => `<div>${esc(l)}</div>`).join("");
    side += `</div></div>`;
    $("side-panel").innerHTML = side;
  }

  renderLetters() {
    const S = this.g.S;
    let h = `<div class="panel-h"><span>Letters</span><span>${S.letters.length} of ${STAGES.length}</span></div><div class="panel-b"><div class="letters">`;
    STAGES.forEach((s, i) => {
      h += S.letters.includes(i)
        ? `<button type="button" class="parchment letter-card" data-act="letter" data-v="${i}" aria-label="Open ${esc(s.letter.title)}"><h3>${esc(s.letter.title)}</h3><p>${esc(s.letter.body)}</p></button>`
        : `<div class="locked-card">Locked · Stage ${i + 1}</div>`;
    });
    $("letters").innerHTML = h + `</div></div>`;
  }

  renderEnd() {
    const S = this.g.S, ended = this.g.ended;
    $("end").hidden = !ended || this.endDismissed;
    if (!ended) return;
    $("end-title").textContent = S.victory ? "Victory" : "Game over";
    $("end-text").textContent = S.victory
      ? `You conquered the USSR on ${fmtDate(S.gameSeconds)}. Your letters are kept until you reset.`
      : S.over;
    $("end-reset").textContent = this.confirmReset ? "Click again to confirm" : "Reset save and letters";
  }

  renderVN() {
    const vn = this.g.vn;
    const box = $("vn");
    if (!vn) {
      box.hidden = true;
      this.vnKey = "";
      return;
    }
    const key = `${vn.title}|${vn.i}`;
    box.hidden = false;
    if (key === this.vnKey) return;
    this.vnKey = key;
    const line = vn.lines[vn.i];
    const fig = FIGURES[line.fig] || { name: "", sprite: "" };
    slot($("vn-scene"), vn.scene, "PNG slot");
    slot($("vn-sprite"), fig.sprite, "PNG slot");
    $("vn-title").textContent = vn.title;
    $("vn-progress").textContent = `${vn.i + 1} / ${vn.lines.length}`;
    $("vn-tag").textContent = fig.name;
    $("vn-line").textContent = line.text;
  }

  // Per-frame: clock, timers, hover and the map.
  frame() {
    const g = this.g, S = g.S;
    const st = $("stage-time");
    if (st && S.stage < STAGES.length) st.textContent = R.fmtClock(S.gameSeconds - S.stageStart);
    const pr = document.querySelector("[data-live=progress]");
    if (pr && S.stage < STAGES.length) pr.textContent = g.progressText(S.stage);
    const dl = document.querySelector("[data-live=decline]");
    if (dl) {
      dl.textContent = g.declineActive()
        ? `Decline (no attacks on USSR, ${R.fmtClock(S.declineUntil - S.gameSeconds)})`
        : "Decline (60s no attacks on USSR)";
    }
    this.playEffects();
    this.refresh();
    this.updateHover();
    this.r.draw(g, { sel: this.sel, kcell: this.kcell });
  }

  // Plays queued sound effects and shows the newest toast (news such as riots and propaganda).
  playEffects() {
    const g = this.g;
    while (g.sfxQ.length) this.sound.play(g.sfxQ.shift());
    const t = g.toast;
    if (t && t.id !== this.toastId) {
      this.toastId = t.id;
      const el = $("toast");
      if (el) {
        el.textContent = t.text;
        el.hidden = false;
        clearTimeout(this.toastTimer);
        this.toastTimer = setTimeout(() => { el.hidden = true; }, 3500);
      }
    }
  }

  updateHover() {
    const el = $("hover");
    const c = this.hover >= 0 ? this.hover : this.kcell;
    el.innerHTML = c >= 0 ? this.describe(c) : esc(DEFAULT_HOVER);
  }

  describe(c) {
    const g = this.g;
    if (g.owner[c] === 0) return "Sea.";
    const f = g.factionOf(c);
    const cap = g.capSet.has(c) ? " · capital" : "";
    const cap0 = g.capFor(c);
    const troops = cap0 ? ` · troops ${Math.floor(g.troops[c])}/${cap0}` : "";
    let out = `<b>${esc(g.nameOf(c))}</b> · ${FACTION_LABEL[f] || "Neutral"}${cap}${troops}`;
    if (this.sel >= 0 && this.sel !== c) {
      if (g.canPlayerAttack(this.sel, c)) {
        const p = g.attackPreview(this.sel, c);
        out += `<br>Attack from ${esc(g.nameOf(this.sel))}: send ${p.send} against ${p.defence}. ${p.win ? "<b>Will take it.</b>" : "Will not take it."}`;
      } else if (g.canMove(this.sel, c)) {
        const room = Math.min(Math.floor(g.troops[this.sel]) - 1, Math.floor(cap0 - g.troops[c]));
        out += `<br>Click to move up to ${Math.max(0, room)} troops here.`;
      }
    }
    return out;
  }
}

function fmtDate(days) {
  return new Date(R.START_DATE + Math.floor(days) * 86400000).toISOString().slice(0, 10);
}

