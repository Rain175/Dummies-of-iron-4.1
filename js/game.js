// Campaign rules and simulation. No DOM access, so it runs in the browser and in Node tests.
import { MAP } from "./map-data.js";
import * as R from "./rules.js";
import { STAGES, EVENTS } from "./content.js";

export const W = MAP.w;
export const H = MAP.h;
export const N = W * H;
export const NAMES = MAP.names; // index 0 = sea, 1 = unnamed land
export const SAVE_VERSION = 3;
const LAST = STAGES.length - 1;

function decodeGrid(runs) {
  const out = new Uint16Array(N);
  let p = 0;
  for (let k = 0; k < runs.length; k += 2) {
    out.fill(runs[k], p, p + runs[k + 1]);
    p += runs[k + 1];
  }
  return out;
}

function encodeGrid(arr) {
  const runs = [];
  let i = 0;
  while (i < arr.length) {
    let j = i;
    while (j < arr.length && arr[j] === arr[i]) j++;
    runs.push(arr[i], j - i);
    i = j;
  }
  return runs;
}

export function neighbours(c) {
  const r = Math.floor(c / W), col = c % W, out = [];
  if (r > 0) out.push(c - W);
  if (r < H - 1) out.push(c + W);
  if (col > 0) out.push(c - 1);
  if (col < W - 1) out.push(c + 1);
  return out;
}

function nearestOwned(owner, name, lon, lat) {
  const id = NAMES.indexOf(name);
  if (id < 0) return null;
  const cc = Math.floor(((lon + 180) / 360) * W);
  const rr = Math.floor(((90 - lat) / 180) * H);
  let best = null, bd = Infinity;
  for (let r = Math.max(0, rr - 8); r <= Math.min(H - 1, rr + 8); r++)
    for (let c = Math.max(0, cc - 8); c <= Math.min(W - 1, cc + 8); c++) {
      const i = r * W + c;
      if (owner[i] !== id) continue;
      const d = (r - rr) * (r - rr) + (c - cc) * (c - cc);
      if (d < bd) { bd = d; best = i; }
    }
  return best;
}

export function freshState(letters = []) {
  return {
    stage: 0, gameSeconds: 0, stageStart: 0, speed: 1, paused: false,
    letters: letters.slice(), over: null, victory: false,
    betrayed: false, betrayalShown: false, postWar: false, postWarShown: false,
    introDone: false, outroQueued: false,
    allianceAccepted: false, declineUntil: 0,
    defeatedBy: {}, bots: {}, regenAcc: 0, log: [],
  };
}

export class Game {
  constructor(S, owner, troops, capCell) {
    this.S = S;
    this.owner = owner;
    this.troops = troops;
    this.capCell = capCell;
    this.capSet = new Set(Object.values(capCell));
    this.queue = [];
    this.vn = null;
    this.checkAcc = 0;
  }

  /* ---------- construction and saves ---------- */

  static create(letters = []) {
    const owner = decodeGrid(MAP.runs);
    const troops = new Float32Array(N);
    for (let c = 0; c < N; c++) {
      const f = R.FACTION[NAMES[owner[c]]];
      if (f && R.DEF_CAP[f]) troops[c] = Math.floor(R.DEF_CAP[f] / 2);
    }
    const capCell = {};
    for (const name in R.CAPITALS) {
      const [lon, lat] = R.CAPITALS[name];
      const cell = nearestOwned(owner, name, lon, lat);
      if (cell !== null) { capCell[name] = cell; }
    }
    const g = new Game(freshState(letters), owner, troops, capCell);
    for (const name in capCell) g.troops[capCell[name]] = Math.floor(g.capFor(capCell[name]) / 2);
    g.log("Campaign started. You play as China, 1938.");
    g.startStage(0);
    return g;
  }

  serialize() {
    return {
      v: SAVE_VERSION,
      S: { ...this.S },
      ownerRuns: encodeGrid(this.owner),
      troops: Array.from(this.troops, (v) => Math.round(v * 10) / 10),
      capCell: { ...this.capCell },
    };
  }

  static fromSave(data) {
    if (!data || typeof data !== "object" || data.v !== SAVE_VERSION) {
      throw new Error("This save is from a different version of the game.");
    }
    if (!Array.isArray(data.ownerRuns) || !Array.isArray(data.troops) || data.troops.length !== N) {
      throw new Error("This save does not match the map.");
    }
    const S = { ...freshState(), ...data.S };
    if (!Number.isInteger(S.stage) || S.stage < 0 || S.stage > LAST + 1) throw new Error("Bad stage in save.");
    if (!S.victory && S.stage > LAST) S.stage = LAST;
    if (!R.SPEEDS.includes(S.speed)) S.speed = 1;
    const owner = decodeGrid(data.ownerRuns);
    const troops = Float32Array.from(data.troops);
    const capCell = data.capCell || {};
    const g = new Game(S, owner, troops, capCell);
    g.restoreQueues();
    return g;
  }

  // Re-open anything the player had not seen yet.
  restoreQueues() {
    const S = this.S;
    if (S.over || S.victory) return;
    if (S.outroQueued) S.outroQueued = false; // outro was never finished, so the objective check queues it again
    if (S.postWar && !S.postWarShown) this.queueEvent(EVENTS.postwar, "postWarShown");
    if (S.betrayed && !S.betrayalShown) this.queueEvent(EVENTS.betrayal, "betrayalShown");
    if (!S.introDone) this.queueStageIntro(S.stage);
    this.openNext();
  }

  /* ---------- state queries ---------- */

  get running() {
    const S = this.S;
    return !S.paused && !S.over && !S.victory && !this.vn && this.queue.length === 0;
  }
  get ended() { return !!(this.S.over || this.S.victory); }
  log(msg) {
    this.S.log.unshift(msg);
    if (this.S.log.length > 40) this.S.log.length = 40;
  }
  factionOf(c) {
    const o = this.owner[c];
    if (o === 0) return null;
    return R.FACTION[NAMES[o]] || "passive";
  }
  nameOf(c) { return NAMES[this.owner[c]]; }
  isCapital(c) { return this.capSet.has(c); }
  // Regrowth cap for a province; 0 for passive and neutral land.
  capFor(c) {
    const f = this.factionOf(c);
    const base = f ? R.DEF_CAP[f] || 0 : 0;
    return base ? base + (this.capSet.has(c) ? R.CAPITAL_BONUS : 0) : 0;
  }
  countFaction(f) {
    let n = 0;
    for (let c = 0; c < N; c++) if (this.factionOf(c) === f) n++;
    return n;
  }
  countName(name) {
    const id = NAMES.indexOf(name);
    if (id < 0) return 0;
    let n = 0;
    for (let c = 0; c < N; c++) if (this.owner[c] === id) n++;
    return n;
  }
  alliesTimeLeft() {
    return R.ALLY_TIME_LIMIT - (this.S.gameSeconds - this.S.stageStart);
  }

  // Relations depend on the campaign stage.
  isEnemy(a, b) {
    if (!a || !b || a === b) return false;
    const S = this.S;
    const pair = (x, y) => (a === x && b === y) || (a === y && b === x);
    if (pair("china", "warlord")) return true;
    if (pair("china", "axis")) return true;
    if (pair("axis", "allied") && S.stage >= 4) return true;
    if (pair("axis", "usa") && S.stage >= 4) return true;
    if (pair("china", "usa") && S.stage >= 5) return true;
    if (pair("china", "soviet") && S.betrayed) return true;
    return false;
  }
  isCoastal(c) { return neighbours(c).some((n) => this.owner[n] === 0); }
  canPlayerAttack(src, tgt) {
    if (this.factionOf(src) !== "china") return false;
    const ft = this.factionOf(tgt);
    if (!ft) return false;
    if (ft === "soviet" && this.S.gameSeconds < this.S.declineUntil) return false;
    // Germany is the Allies' objective: China never attacks it.
    if (NAMES[this.owner[tgt]] === "Germany") return false;
    const reachable = neighbours(src).includes(tgt)
      || (this.S.stage >= R.INVASION_STAGE && this.isCoastal(src));
    return reachable && this.isEnemy("china", ft);
  }
  attackPreview(src, tgt) {
    const send = Math.floor(this.troops[src] * R.ATTACK_FRACTION);
    const defence = Math.floor(this.troops[tgt]);
    return { send, defence, win: send > defence };
  }

  objectiveMet(i) {
    const S = this.S;
    switch (i) {
      case 0: return this.countFaction("warlord") === 0;
      case 1: return S.defeatedBy["Empire of Japan"] === "china";
      case 2: return S.allianceAccepted;
      case 3: return S.defeatedBy["Italy"] === "china";
      case 4: return ["allied", "usa"].includes(S.defeatedBy["Germany"]);
      case 5: return S.defeatedBy["United States"] === "china";
      case 6: return S.defeatedBy["USSR"] === "china";
    }
    return false;
  }

  progressText(i) {
    const S = this.S;
    switch (i) {
      case 0: return `Warlord provinces left: ${this.countFaction("warlord")}`;
      case 1: return `Japanese provinces left: ${this.countName("Empire of Japan")}`;
      case 2: return S.allianceAccepted ? "Alliance formed." : "Waiting for your answer.";
      case 3: return `Italian provinces left: ${this.countName("Italy")}`;
      case 4: return `Time left for the Allies: ${fmtTime(this.alliesTimeLeft())}`;
      case 5: return `US provinces left: ${this.countName("United States")}`;
      case 6: return `Soviet provinces left: ${this.countName("USSR")}`;
    }
    return "";
  }

  /* ---------- combat ---------- */

  defeat(prevId, conquerorId) {
    const name = NAMES[prevId];
    for (let c = 0; c < N; c++) if (this.owner[c] === prevId) this.owner[c] = conquerorId;
    this.S.defeatedBy[name] = R.FACTION[NAMES[conquerorId]] || "passive";
    this.log(`${name} has surrendered to ${NAMES[conquerorId]}.`);
  }

  attack(src, tgt) {
    const send = Math.floor(this.troops[src] * R.ATTACK_FRACTION);
    if (send < 1) return false;
    this.troops[src] -= send;
    const defence = this.troops[tgt];
    if (send > defence) {
      const prev = this.owner[tgt];
      this.owner[tgt] = this.owner[src];
      this.troops[tgt] = send - defence;
      if (this.capSet.has(tgt) && prev > 1) this.defeat(prev, this.owner[tgt]);
    } else {
      this.troops[tgt] = defence - send;
    }
    return true;
  }

  // Player click: returns the new selection (-1 for none).
  // Selected province + enemy neighbour = attack. Selected province + own neighbour = move troops.
  clickCell(c, sel) {
    if (this.vn || this.ended || c < 0) return sel;
    if (sel >= 0 && this.canPlayerAttack(sel, c)) {
      this.attack(sel, c);
      return this.troops[sel] >= R.PLAYER_MIN_TROOPS ? sel : -1;
    }
    if (sel >= 0 && sel !== c && this.canMove(sel, c)) {
      this.moveTroops(sel, c);
      return sel;
    }
    if (this.factionOf(c) === "china" && this.troops[c] >= R.PLAYER_MIN_TROOPS) return c;
    return -1;
  }

  // Troops can move between adjacent provinces of the same owner.
  canMove(src, dst) {
    return this.factionOf(src) === "china" && this.owner[src] === this.owner[dst]
      && neighbours(src).includes(dst) && this.troops[src] > 1 && this.capFor(dst) > this.troops[dst];
  }
  moveTroops(src, dst) {
    const room = this.capFor(dst) - this.troops[dst];
    const moved = Math.min(this.troops[src] - 1, room);
    if (moved <= 0) return 0;
    this.troops[src] -= moved;
    this.troops[dst] += moved;
    return moved;
  }

  regen() {
    for (let c = 0; c < N; c++) {
      const cap = this.capFor(c);
      if (cap && this.troops[c] < cap) this.troops[c] = Math.min(cap, this.troops[c] + R.REGEN_PER_SECOND);
    }
  }

  /* ---------- bots ---------- */

  botAct(fac) {
    const preferName = this.S.stage === 4 && fac === "allied" ? "Germany" : null;
    const pairs = [];
    for (let c = 0; c < N; c++) {
      if (this.factionOf(c) !== fac || this.troops[c] < R.BOT_MIN_TROOPS) continue;
      for (const n of neighbours(c)) {
        const fn = this.factionOf(n);
        if (!fn || !this.isEnemy(fac, fn)) continue;
        const preferred = preferName && NAMES[this.owner[n]] === preferName;
        pairs.push([c, n, preferred ? 1 : 0]);
      }
    }
    if (pairs.length === 0) return;
    const best = pairs.some((p) => p[2]) ? pairs.filter((p) => p[2]) : pairs;
    const [s, t] = best[Math.floor(Math.random() * best.length)];
    this.attack(s, t);
  }

  runBots() {
    const S = this.S;
    for (const fac of Object.keys(R.BOT_INTERVAL)) {
      if (fac === "usa" && S.stage < 4) continue;
      if (fac === "soviet" && !S.betrayed) continue;
      const due = S.bots[fac] ?? 0;
      if (S.gameSeconds >= due) {
        this.botAct(fac);
        S.bots[fac] = S.gameSeconds + R.BOT_INTERVAL[fac] * (0.8 + Math.random() * 0.4);
      }
    }
  }

  /* ---------- time and stage flow ---------- */

  step(dt) {
    if (!this.running) return;
    const S = this.S;
    const gained = dt * S.speed;
    S.gameSeconds += gained;
    S.regenAcc += gained;
    while (S.regenAcc >= 1) { S.regenAcc -= 1; this.regen(); }
    this.runBots();
    this.checkAcc += dt;
    if (this.checkAcc >= 0.25) {
      this.checkAcc = 0;
      this.checkEnds();
    }
  }

  checkEnds() {
    const S = this.S;
    if (S.over || S.victory) return;
    if (!S.outroQueued && S.introDone && S.stage < STAGES.length && this.objectiveMet(S.stage)) {
      S.outroQueued = true;
      this.completeStage();
      return;
    }
    if (S.stage === 4 && S.introDone && this.alliesTimeLeft() <= 0) {
      return this.failGame("The Allies did not take Berlin in time.");
    }
    if (this.countFaction("china") === 0) return this.failGame("China has fallen.");
    if (Math.floor(S.gameSeconds) >= R.DEADLINE_DAYS) {
      return this.failGame("1970 deadline reached before the USSR fell.");
    }
  }

  enqueue(entry) { this.queue.push(entry); }

  openNext() {
    if (this.vn || this.queue.length === 0) return;
    this.vn = this.queue.shift();
    this.vn.i = 0;
  }

  vnAdvance() {
    if (!this.vn) return;
    if (this.vn.i < this.vn.lines.length - 1) { this.vn.i++; return; }
    const done = this.vn.onDone;
    this.vn = null;
    if (done) done();
    this.openNext();
  }

  vnSkip() {
    if (!this.vn) return;
    this.vn.i = this.vn.lines.length - 1;
    this.vnAdvance();
  }

  queueStageIntro(i) {
    const st = STAGES[i];
    this.enqueue({
      title: `Stage ${i + 1}: ${st.title}`, scene: st.scene, lines: st.intro,
      onDone: () => { this.S.introDone = true; },
    });
  }

  queueEvent(ev, flag) {
    this.enqueue({ title: ev.title, scene: ev.scene, lines: ev.lines, onDone: () => { this.S[flag] = true; } });
  }

  applyPostWar() {
    const target = NAMES.indexOf("USSR");
    let moved = 0;
    for (let c = 0; c < N; c++) {
      if (R.POST_WAR_EASTERN.includes(NAMES[this.owner[c]])) { this.owner[c] = target; moved++; }
    }
    this.S.postWar = true;
    this.log(`Post-WW2 borders: Eastern Europe (${moved} provinces) passes to the USSR.`);
  }

  startStage(i) {
    const S = this.S;
    S.stage = i;
    S.stageStart = S.gameSeconds;
    S.declineUntil = 0;
    S.introDone = false;
    S.outroQueued = false;
    S.bots = {};
    if (i === 3 && !S.postWar) {
      this.applyPostWar();
      this.queueEvent(EVENTS.postwar, "postWarShown");
    }
    if (i === LAST) {
      S.betrayed = true;
      if (!S.betrayalShown) this.queueEvent(EVENTS.betrayal, "betrayalShown");
    }
    this.queueStageIntro(i);
    this.openNext();
  }

  completeStage() {
    const idx = this.S.stage;
    if (idx >= STAGES.length) return;
    const st = STAGES[idx];
    this.enqueue({
      title: `Stage ${idx + 1}: ${st.title}`, scene: st.scene, lines: st.outro,
      onDone: () => {
        if (!this.S.letters.includes(idx)) this.S.letters.push(idx);
        if (idx === LAST) {
          this.S.victory = true;
          this.S.stage = STAGES.length;
          this.log("The USSR has fallen. Campaign complete.");
        } else {
          this.startStage(idx + 1);
        }
      },
    });
    this.openNext();
  }

  failGame(reason) {
    this.S.over = reason;
    this.queue = [];
    this.vn = null;
    this.log(reason);
  }

  /* ---------- Stage 3 decision ---------- */

  canDecide() {
    const S = this.S;
    return S.stage === 2 && S.introDone && !S.allianceAccepted && !this.ended;
  }
  accept() {
    if (!this.canDecide()) return;
    const S = this.S;
    S.allianceAccepted = true;
    S.declineUntil = 0;
    this.log("You accepted the alliance with the USSR.");
    if (!S.outroQueued) { S.outroQueued = true; this.completeStage(); }
  }
  decline() {
    if (!this.canDecide()) return;
    this.S.declineUntil = this.S.gameSeconds + R.DECLINE_SECONDS;
    this.log(`You declined the USSR. No attacks on the USSR for ${R.DECLINE_SECONDS} seconds.`);
  }
  declineActive() { return this.S.gameSeconds < this.S.declineUntil; }
}

export function fmtTime(seconds) {
  const s = Math.max(0, Math.floor(seconds));
  return String(Math.floor(s / 60)).padStart(2, "0") + ":" + String(s % 60).padStart(2, "0");
}
