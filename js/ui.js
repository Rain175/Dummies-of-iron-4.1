// UI controller: panels, dialogue, letters, overlays, pointer and keyboard controls.
import * as R from "./rules.js";
import { STAGES, FIGURES } from "./content.js";
import { Game, W, H } from "./game.js";
import { Renderer } from "./render.js";
import { saveGame, saveSettings } from "./storage.js";

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const num = (n) => Math.floor(n).toLocaleString("en");
const pad2 = (n) => String(n).padStart(2, "0");

const FACTION_LABEL = {
  china: "China", warlord: "Warlords", axis: "Axis", allied: "Allies", soviet: "USSR", usa: "USA", passive: "Neutral",
};
const LEGEND = [["china", "China"], ["warlord", "Warlords"], ["axis", "Axis"], ["allied", "Allies"], ["soviet", "USSR"], ["usa", "USA"]];
const DEFAULT_HOVER = "Click a hostile country to order an automatic attack; click it again to cancel. Your forces travel by land or ship before battle. Drag the stage and log panels by their grip.";

function slot(el, src, label) {
  el.innerHTML = `<span class="slot">${esc(label)}: ${esc(src)}</span><img alt="" src="${esc(src)}">`;
  const img = el.querySelector("img");
  img.addEventListener("error", () => img.remove());
}

export class UI {
  constructor(app) {
    this.app = app;
    this.sel = -1;
    this.attackFraction = this.g.S.playerAttackFraction;
    this.kcell = -1;
    this.hover = -1;
    this.tab = "mission";
    this.sig = "";
    this.vnKey = "";
    this.confirmReset = false;
    this.endDismissed = false;
    this.overlay = null;
    this.uiPaused = false;
    const savedPanels = app.settings.panelLayout || {};
    this.panelLayout = {
      stages: this.readPanelLayout(savedPanels.stages),
      log: this.readPanelLayout(savedPanels.log),
    };
    this.panelDrag = null;
    this.pts = new Map();
    this.drag = null;
    this.pinch = 0;
    this.canvas = $("map");
    this.r = new Renderer(this.canvas);
    this.syncAttackControl();
    this.applySettings();
    this.bind();
    this.r.resize();
    this.r.fit();
    this.refresh(true);
    this.updateHover();
  }

  get g() { return this.app.game; }

  readPanelLayout(saved) {
    return {
      dx: saved && Number.isFinite(saved.dx) ? saved.dx : 0,
      dy: saved && Number.isFinite(saved.dy) ? saved.dy : 0,
      collapsed: !!(saved && saved.collapsed),
    };
  }

  savePanelLayout() {
    this.app.settings.panelLayout = this.panelLayout;
    saveSettings(this.app.settings);
  }

  startPanelDrag(e) {
    const grip = e.target.closest && e.target.closest("[data-panel-drag]");
    if (!grip || e.button !== 0) return;
    const widget = grip.closest("[data-panel]");
    const key = grip.dataset.panelDrag;
    const layout = this.panelLayout[key];
    if (!widget || !layout) return;
    const rect = widget.getBoundingClientRect();
    this.panelDrag = { key, widget, grip, pointerId: e.pointerId, x: e.clientX, y: e.clientY, dx: layout.dx, dy: layout.dy, rect };
    widget.classList.add("dragging");
    if (grip.setPointerCapture) grip.setPointerCapture(e.pointerId);
    e.preventDefault();
  }

  movePanelDrag(e) {
    const drag = this.panelDrag;
    if (!drag || e.pointerId !== drag.pointerId) return;
    const dx = drag.dx + e.clientX - drag.x;
    const dy = drag.dy + e.clientY - drag.y;
    const minDx = drag.dx - drag.rect.left;
    const maxDx = drag.dx + window.innerWidth - drag.rect.right;
    const minDy = drag.dy - drag.rect.top;
    const maxDy = drag.dy + window.innerHeight - drag.rect.bottom;
    const layout = this.panelLayout[drag.key];
    layout.dx = Math.min(maxDx, Math.max(minDx, dx));
    layout.dy = Math.min(maxDy, Math.max(minDy, dy));
    drag.widget.style.transform = `translate(${layout.dx}px, ${layout.dy}px)`;
  }

  finishPanelDrag(e) {
    if (!this.panelDrag || (e && e.pointerId !== this.panelDrag.pointerId)) return;
    this.panelDrag.widget.classList.remove("dragging");
    this.panelDrag = null;
    this.savePanelLayout();
  }

  nudgePanel(key, dx, dy) {
    const layout = this.panelLayout[key];
    const widget = document.querySelector(`[data-panel="${key}"]`);
    if (!layout || !widget) return;
    const rect = widget.getBoundingClientRect();
    layout.dx = Math.min(layout.dx + window.innerWidth - rect.right, Math.max(layout.dx - rect.left, layout.dx + dx));
    layout.dy = Math.min(layout.dy + window.innerHeight - rect.bottom, Math.max(layout.dy - rect.top, layout.dy + dy));
    widget.style.transform = `translate(${layout.dx}px, ${layout.dy}px)`;
    this.savePanelLayout();
  }

  syncAttackControl() {
    this.attackFraction = this.g.S.playerAttackFraction;
    $("attack-strength").value = String(Math.round(this.attackFraction * 100));
    $("attack-value").textContent = `${$("attack-strength").value}%`;
  }

  /* ---------- settings ---------- */

  applySettings() {
    const s = this.app.settings;
    const b = document.body;
    b.classList.toggle("cb", !!s.colourBlind);
    b.classList.toggle("reduce-motion", !!s.reduceMotion);
    b.classList.toggle("large-text", !!s.largeText);
    this.r.palette = s.colourBlind ? "colorblind" : "standard";
    this.r.showNumbers = s.numbers !== false;
    document.querySelectorAll("[data-setting]").forEach((i) => {
      const k = i.dataset.setting;
      i.checked = k === "numbers" ? s.numbers !== false : !!s[k];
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
    document.addEventListener("pointerdown", (e) => this.startPanelDrag(e));
    document.addEventListener("pointermove", (e) => this.movePanelDrag(e));
    document.addEventListener("pointerup", (e) => this.finishPanelDrag(e));
    document.addEventListener("pointercancel", (e) => this.finishPanelDrag(e));
    document.addEventListener("change", (e) => {
      const i = e.target.closest && e.target.closest("[data-setting]");
      if (i) this.setSetting(i.dataset.setting, i.type === "checkbox" ? i.checked : i.value);
    });
    document.addEventListener("keydown", (e) => this.onKey(e));
    const strength = $("attack-strength");
    strength.addEventListener("input", () => {
      this.attackFraction = Number(strength.value) / 100;
      this.g.S.playerAttackFraction = this.attackFraction;
      $("attack-value").textContent = `${strength.value}%`;
      saveGame(this.g.serialize());
      this.updateHover();
    });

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

    const resize = () => { this.r.resize(); this.applyPanelLayout(); };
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
    const grip = e.target.closest && e.target.closest("[data-panel-drag]");
    if (grip && ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)) {
      e.preventDefault();
      const step = e.shiftKey ? 30 : 10;
      this.nudgePanel(grip.dataset.panelDrag,
        e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0,
        e.key === "ArrowUp" ? -step : e.key === "ArrowDown" ? step : 0);
      return;
    }
    if (e.key === "Escape") {
      if (g.vn) { g.vnSkip(); return this.changed(); }
      if (this.overlay) return this.closeOverlay();
      if (this.sel >= 0 || this.kcell >= 0 || g.S.playerTarget) {
        this.sel = -1;
        this.kcell = -1;
        g.cancelAttackOrder();
        this.changed();
      }
      return;
    }
    if (g.vn) {
      if (e.key === " " || e.key === "Enter") { e.preventDefault(); g.vnAdvance(); this.changed(); }
      return;
    }
    if (this.overlay) return;
    const t = e.target;
    if (t && t.closest && t.closest("input,textarea,select")) return;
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
    this.sel = this.g.clickCell(c, this.sel, this.attackFraction);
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
      case "collapse-panel": {
        const layout = this.panelLayout[v];
        if (!layout) return;
        layout.collapsed = !layout.collapsed;
        this.applyPanelLayout();
        this.savePanelLayout();
        return;
      }
      case "accept": g.accept(); break;
      case "decline": g.decline(); break;
      case "clear":
        this.sel = -1;
        g.cancelAttackOrder();
        break;
      case "letter": return this.openLetter(Number(v));
      case "vn-skip": g.vnSkip(); break;
      case "open": return this.openOverlay(v);
      case "close": return this.closeOverlay();
      case "restart": return this.restart(true);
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
    this.app.game = Game.create(keepLetters ? this.g.S.letters : []);
    this.syncAttackControl();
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
      this.syncAttackControl();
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
    const status = g.ended ? "Ended" : g.vn ? "Dialogue" : S.paused ? "Paused" : S.playerTarget ? `Attacking ${S.playerTarget}` : "Running";
    const inTransit = S.attacksInTransit.length;
    $("status").textContent = inTransit && !S.paused && !g.vn && !g.ended
      ? `${status} · ${inTransit} force${inTransit === 1 ? "" : "s"} en route`
      : status;
    $("btn-clear").textContent = S.playerTarget ? "Cancel order" : "Clear";
    $("attack-order").hidden = !S.playerTarget;
    $("attack-order").textContent = S.playerTarget ? `AUTO-ATTACK ORDER · ${S.playerTarget.toUpperCase()}` : "";
    const hasLetters = S.letters.length > 0;
    $("tab-gallery").hidden = !hasLetters;
    $("letter-count").textContent = hasLetters ? `(${S.letters.length})` : "";
    if (!hasLetters && this.tab === "gallery") this.tab = "mission";
    document.querySelectorAll("[data-act=tab]").forEach((t) => t.setAttribute("aria-selected", String(t.dataset.v === this.tab)));
    $("mission").hidden = this.tab !== "mission";
    $("gallery").hidden = this.tab !== "gallery";
    $("date").textContent = fmtDate(S.gameSeconds);
    const days = Math.floor(S.gameSeconds);
    $("days-left").textContent = `Day ${num(days)} of ${num(R.DEADLINE_DAYS)} · ${num(Math.max(0, R.DEADLINE_DAYS - days))} days left`;
    $("territory-count").textContent = num(g.countFaction("china"));
    $("army-count").textContent = num(g.countryTroops("Chinese warlords"));
  }

  renderSide() {
    const g = this.g, S = g.S, st = STAGES[S.stage];
    let obj;
    if (S.victory) {
      obj = `<div class="panel-h"><span>Complete</span><span class="tag brass">Victory</span></div>
      <div class="panel-b"><div class="objective">Victory</div><p>The USSR has fallen. Stage 8 complete.</p></div>`;
    } else {
      const canDecide = g.canDecide();
      obj = `<div class="panel-h"><span>Stage ${S.stage + 1} of ${STAGES.length}</span>
          <span class="tag ${S.betrayed ? "alert" : "brass"}">${S.betrayed ? "Betrayal" : "Campaign"}</span></div>
        <div class="panel-b">
          <div class="objective">${esc(st.objective)}</div>
          <div class="timer">Stage time <b data-live="stage-time"></b> · pacing target ${R.fmtClock(R.PACE_SECONDS)}</div>
          <div class="progress" data-live="progress"></div>
          <p class="note">${esc(st.note)}</p>
          ${st.decision ? `<div class="row">
            <button type="button" class="primary" data-act="accept" ${canDecide ? "" : "disabled"}>Accept alliance</button>
            <button type="button" data-act="decline" ${canDecide ? "" : "disabled"}><span data-live="decline">Decline (60s no attacks on USSR)</span></button>
          </div>` : ""}
          ${S.stage === 4 ? `<p class="note">China can attack Germany alongside the Allies.</p>` : ""}
          ${S.stage === 5 ? `<p class="note">The USSR is advancing with China. Its betrayal comes later.</p>` : ""}
          ${S.stage >= R.INVASION_STAGE ? `<p class="note">Naval invasion: coastal provinces can attack distant enemies.</p>` : ""}
        </div>`;
    }
    $("objective-panel").innerHTML = obj;

    let stages = `<section class="panel side-widget" data-panel="stages">
      <div class="panel-h widget-header"><span>Stages</span><div class="widget-tools">
        <button type="button" class="widget-grip" data-panel-drag="stages" aria-label="Move stages panel" title="Drag to move; arrow keys also move">⠿</button>
        <button type="button" class="widget-toggle" data-act="collapse-panel" data-v="stages" aria-label="Collapse stages panel" aria-expanded="true">−</button>
      </div></div><div class="panel-b side-widget-body"><ol class="stages">`;
    STAGES.forEach((s, i) => {
      const done = i < S.stage || S.victory;
      const now = i === S.stage && !S.victory;
      stages += `<li class="${done ? "done" : now ? "now" : ""}"><span class="n">${pad2(i + 1)}</span><span>${esc(s.title)}</span><span class="tag">${done ? "done" : now ? "now" : "locked"}</span></li>`;
    });
    stages += `</ol>`;
    if (S.betrayed) stages += `<p class="banner">USSR betrayal. Attack incoming.</p>`;
    stages += `</div></section>`;
    let log = `<section class="panel side-widget" data-panel="log">
      <div class="panel-h widget-header"><span>Log</span><div class="widget-tools">
        <button type="button" class="widget-grip" data-panel-drag="log" aria-label="Move log panel" title="Drag to move; arrow keys also move">⠿</button>
        <button type="button" class="widget-toggle" data-act="collapse-panel" data-v="log" aria-label="Collapse log panel" aria-expanded="true">−</button>
      </div></div><div class="panel-b side-widget-body"><div class="log">`;
    log += (S.log.length ? S.log.slice(0, 12) : ["No events yet."]).map((l) => `<div>${esc(l)}</div>`).join("");
    log += `</div></div></section>`;
    $("side-panel").innerHTML = stages + log;
    this.applyPanelLayout();
  }

  applyPanelLayout() {
    document.querySelectorAll("[data-panel]").forEach((widget) => {
      const key = widget.dataset.panel;
      const layout = this.panelLayout[key];
      if (!layout) return;
      widget.style.transform = `translate(${layout.dx}px, ${layout.dy}px)`;
      widget.dataset.collapsed = String(layout.collapsed);
      const body = widget.querySelector(".side-widget-body");
      const toggle = widget.querySelector(".widget-toggle");
      body.hidden = layout.collapsed;
      toggle.textContent = layout.collapsed ? "+" : "−";
      toggle.setAttribute("aria-expanded", String(!layout.collapsed));
      toggle.setAttribute("aria-label", `${layout.collapsed ? "Expand" : "Collapse"} ${key} panel`);
      const rect = widget.getBoundingClientRect();
      layout.dx = Math.min(layout.dx + window.innerWidth - rect.right, Math.max(layout.dx - rect.left, layout.dx));
      layout.dy = Math.min(layout.dy + window.innerHeight - rect.bottom, Math.max(layout.dy - rect.top, layout.dy));
      widget.style.transform = `translate(${layout.dx}px, ${layout.dy}px)`;
    });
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
    if (st && S.stage < STAGES.length) st.textContent = R.fmtClock((S.gameSeconds - S.stageStart) / R.DAYS_PER_SECOND);
    const pr = document.querySelector("[data-live=progress]");
    if (pr && S.stage < STAGES.length) pr.textContent = g.progressText(S.stage);
    const dl = document.querySelector("[data-live=decline]");
    if (dl) {
      dl.textContent = g.declineActive()
        ? `Decline (no attacks on USSR, ${R.fmtClock((S.declineUntil - S.gameSeconds) / R.DAYS_PER_SECOND)})`
        : "Decline (60s no attacks on USSR)";
    }
    this.refresh();
    this.updateHover();
    this.r.draw(g, { sel: this.sel, kcell: this.kcell, targetName: S.playerTarget });
  }

  updateHover() {
    const el = $("hover");
    const c = this.hover >= 0 ? this.hover : this.kcell;
    const description = c >= 0 ? this.describe(c) : esc(DEFAULT_HOVER);
    const order = this.g.S.playerTarget ? `<br><b>ATTACK ORDER</b> · ${esc(this.g.S.playerTarget)}` : "";
    el.innerHTML = description + order;
  }

  describe(c) {
    const g = this.g;
    if (g.owner[c] === 0) return "Sea.";
    const f = g.factionOf(c);
    const cap = g.capSet.has(c) ? " · capital" : "";
    const army = g.countryTroops(g.owner[c]);
    const troops = army ? ` · national army ${num(army)}` : "";
    const name = g.nameOf(c);
    const japanStatus = name === "Empire of Japan" && !g.S.japanHostile ? " · neutral until attacked" : "";
    let out = `<b>${esc(name)}</b> · ${FACTION_LABEL[f] || "Neutral"}${japanStatus}${cap}${troops}`;
    if (this.sel >= 0 && this.sel !== c) {
      if (g.canPlayerAttack(this.sel, c)) {
        const p = g.attackPreview(this.sel, c, this.attackFraction);
        const outcome = p.surrenders
          ? "<b>Can defeat them.</b>"
          : p.capturesProvince ? "<b>Can capture this border province.</b>" : "They can hold.";
        out += `<br>Commit ${num(p.send)} troops; expected damage ${num(p.damage)} against ${num(p.defence)}. ${outcome}`;
      }
    }
    return out;
  }
}

function fmtDate(days) {
  return new Date(R.START_DATE + Math.floor(days) * 86400000).toISOString().slice(0, 10);
}

