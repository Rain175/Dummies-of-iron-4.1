// Campaign rules and simulation at province level. No DOM access, so it runs in the browser and in Node tests.
// The map is drawn per cell, but every battle, regrowth and surrender works on provinces (js/provinces.js).
import { MAP } from "./map-data.js";
import { PROVINCES } from "./provinces.js";
import * as R from "./rules.js";
import { STAGES, EVENTS, RANDOM_EVENTS } from "./content.js";

export const W = MAP.w;
export const H = MAP.h;
export const N = W * H;
export const NAMES = MAP.names; // index 0 = sea, 1 = unnamed land
export const SAVE_VERSION = 4;
const LAST = STAGES.length - 1;
const JAPAN = "Empire of Japan";

export function neighbours(c) {
  const r = Math.floor(c / W), col = c % W, out = [];
  if (r > 0) out.push(c - W);
  if (r < H - 1) out.push(c + W);
  if (col > 0) out.push(c - 1);
  if (col < W - 1) out.push(c + 1);
  return out;
}

function decodeRuns(runs) {
  const out = new Uint16Array(N);
  let p = 0;
  for (let k = 0; k < runs.length; k += 2) {
    out.fill(runs[k], p, p + runs[k + 1]);
    p += runs[k + 1];
  }
  return out;
}

/* ---------- static province geometry (built once) ---------- */

const base = decodeRuns(MAP.runs);            // nation index per cell
const prov = decodeRuns(PROVINCES.runs);      // province id per cell, 0 = none
const P = PROVINCES.provNation.length;        // province ids 0..P-1 (0 unused)
const pNation = Uint16Array.from(PROVINCES.provNation); // origin nation per province
const pCells = Array.from({ length: P }, () => []);
const pAdj = Array.from({ length: P }, () => new Set());
const pCoast = new Uint8Array(P);
const pLabel = new Int32Array(P).fill(-1);
const nationProvs = Array.from({ length: NAMES.length }, () => []);

for (let c = 0; c < N; c++) {
  const p = prov[c];
  if (!p) continue;
  pCells[p].push(c);
  for (const n of neighbours(c)) {
    const q = prov[n];
    if (q && q !== p) pAdj[p].add(q);
    if (base[n] === 0) pCoast[p] = 1;
  }
}
for (let p = 1; p < P; p++) {
  const cells = pCells[p];
  if (!cells.length) continue;
  let mx = 0, my = 0;
  for (const c of cells) { mx += c % W; my += Math.floor(c / W); }
  mx /= cells.length; my /= cells.length;
  let best = cells[0], bd = Infinity;
  for (const c of cells) {
    const d = (c % W - mx) ** 2 + (Math.floor(c / W) - my) ** 2;
    if (d < bd) { bd = d; best = c; }
  }
  pLabel[p] = best;
  nationProvs[pNation[p]].push(p);
}

// Naval routes. The sea is searched on a coarse grid (4 x 4 cells per block). A province can attack
// another across the water when a sea route joins a block touching each of them. The route is
// found when the attack is launched, so the ship can sail along it.
const SEA_BLOCK = 4;
const CW = Math.ceil(W / SEA_BLOCK), CH = Math.ceil(H / SEA_BLOCK);
const blockSea = new Uint8Array(CW * CH);
const blockAttach = new Map(); // block -> provinces that touch the sea there
const pBlocks = Array.from({ length: P }, () => []);
for (let c = 0; c < N; c++) {
  if (base[c] !== 0) continue;
  const x = c % W, y = (c - x) / W;
  const b = Math.floor(y / SEA_BLOCK) * CW + Math.floor(x / SEA_BLOCK);
  blockSea[b] = 1;
  for (const n of neighbours(c)) {
    const q = prov[n];
    if (!q) continue;
    let arr = blockAttach.get(b);
    if (!arr) { arr = []; blockAttach.set(b, arr); }
    if (!arr.includes(q)) { arr.push(q); pBlocks[q].push(b); }
  }
}
const seaStamp = new Int32Array(CW * CH);
const seaParent = new Int32Array(CW * CH);
let seaRun = 0;
function seaNeighbours(b, out) {
  out.length = 0;
  const x = b % CW, y = (b - x) / CW;
  if (x > 0 && blockSea[b - 1]) out.push(b - 1);
  if (x < CW - 1 && blockSea[b + 1]) out.push(b + 1);
  if (y > 0 && blockSea[b - CW]) out.push(b - CW);
  if (y < CH - 1 && blockSea[b + CW]) out.push(b + CW);
  return out;
}
// Provinces reachable by sea from p (full search, once at load).
const pNavalSet = Array.from({ length: P }, () => new Set());
(function buildNavalSets() {
  const nb = [];
  for (let p = 1; p < P; p++) {
    if (!pBlocks[p].length) continue;
    seaRun++;
    const q = [];
    for (const b of pBlocks[p]) { if (seaStamp[b] !== seaRun) { seaStamp[b] = seaRun; q.push(b); } }
    for (let h = 0; h < q.length; h++) {
      const b = q[h];
      for (const o of blockAttach.get(b) || []) if (o !== p) pNavalSet[p].add(o);
      for (const m of seaNeighbours(b, nb)) if (seaStamp[m] !== seaRun) { seaStamp[m] = seaRun; q.push(m); }
    }
  }
})();
// The sea route from province a to province b, as fine cell ids of the blocks it crosses. Null if none.
function seaRoute(a, b) {
  if (!pBlocks[a].length || !pBlocks[b].length) return null;
  seaRun++;
  const goal = new Set(pBlocks[b]);
  const q = [];
  for (const s0 of pBlocks[a]) { if (seaStamp[s0] !== seaRun) { seaStamp[s0] = seaRun; seaParent[s0] = -1; q.push(s0); } }
  const nb = [];
  let found = -1;
  for (let h = 0; h < q.length && found < 0; h++) {
    const x = q[h];
    if (goal.has(x)) { found = x; break; }
    for (const m of seaNeighbours(x, nb)) if (seaStamp[m] !== seaRun) { seaStamp[m] = seaRun; seaParent[m] = x; q.push(m); }
  }
  if (found < 0) return null;
  const chain = [];
  for (let x = found; x !== -1; x = seaParent[x]) chain.push(x);
  chain.reverse();
  return chain.map((blk) => {
    const bx = blk % CW, by = (blk - bx) / CW;
    const col = Math.min(W - 1, bx * SEA_BLOCK + 2), row = Math.min(H - 1, by * SEA_BLOCK + 2);
    return row * W + col;
  });
}

function nearestCell(name, lon, lat) {
  const id = NAMES.indexOf(name);
  if (id < 0) return null;
  const cc = Math.floor(((lon + 180) / 360) * W);
  const rr = Math.floor(((90 - lat) / 180) * H);
  let best = null, bd = Infinity;
  const RAD = Math.round((8 * W) / 180); // search radius scales with the map's resolution
  for (let r = Math.max(0, rr - RAD); r <= Math.min(H - 1, rr + RAD); r++)
    for (let c = Math.max(0, cc - RAD); c <= Math.min(W - 1, cc + RAD); c++) {
      const i = r * W + c;
      if (base[i] !== id || !prov[i]) continue;
      const d = (r - rr) ** 2 + (c - cc) ** 2;
      if (d < bd) { bd = d; best = i; }
    }
  return best;
}

export function freshState(letters = [], difficulty = R.DEFAULT_DIFFICULTY) {
  return {
    difficulty, nextRiotCheck: 0, nextEvent: 0, supplyUntil: 0,
    stage: 0, gameSeconds: 0, stageStart: 0, speed: 1, paused: false,
    letters: letters.slice(), over: null, victory: false,
    betrayed: false, betrayalShown: false, postWar: false, postWarShown: false,
    introDone: false, outroQueued: false,
    allianceAccepted: false, declineUntil: 0,
    japanHostile: false, usaChinaTaken: 0, sovietHelpGiven: 0,
    defeatedBy: {}, bots: {}, regenAcc: 0, helpNext: 0, log: [],
    pending: [],
  };
}

export class Game {
  constructor(S, pOwner, pTroops, capCell) {
    this.S = S;
    this.pOwner = pOwner;          // current owner (nation index) per province
    this.pTroops = pTroops;        // troops per province
    this.capCell = capCell;        // capital name -> cell
    this.capIsProv = new Uint8Array(P);
    for (const name in capCell) if (prov[capCell[name]]) this.capIsProv[prov[capCell[name]]] = 1;
    this.capSet = new Set();
    for (let p = 1; p < P; p++) if (this.capIsProv[p]) for (const c of pCells[p]) this.capSet.add(c);
    // Cell mirrors, used by the renderer and UI. Written by sync().
    this.owner = new Uint16Array(N);
    this.troops = new Float32Array(N);
    for (let c = 0; c < N; c++) this.owner[c] = base[c];
    this.syncAll();
    this.queue = [];
    this.vn = null;
    this.checkAcc = 0;
    this.fx = [];
    this.sfxQ = [];
    this.toast = null;      // battle flashes for the renderer (not saved)
  }

  // Exposed for the renderer: province of each cell, and the cell that carries each province's number.
  get prov() { return prov; }
  get pLabel() { return pLabel; }
  get P() { return P; }
  provSize(p) { return pCells[p] ? pCells[p].length : 0; }

  /* ---------- construction and saves ---------- */

  static create(letters = [], difficulty = R.DEFAULT_DIFFICULTY) {
    const pOwner = Uint16Array.from(pNation);
    const pTroops = new Float64Array(P);
    const capCell = {};
    for (const name in R.CAPITALS) {
      const [lon, lat] = R.CAPITALS[name];
      const cell = nearestCell(name, lon, lat);
      if (cell !== null) capCell[name] = cell;
    }
    const diff = R.DIFFICULTY[difficulty] ? difficulty : R.DEFAULT_DIFFICULTY;
    const g = new Game(freshState(letters, diff), pOwner, pTroops, capCell);
    for (let p = 1; p < P; p++) g.pTroops[p] = Math.floor(g.capForProv(p) / 2);
    g.syncAll();
    g.log(`Difficulty: ${R.DIFFICULTY[diff].label}.`);
    g.log("Campaign started. You play as China, 1938.");
    g.startStage(0);
    return g;
  }

  serialize() {
    return {
      v: SAVE_VERSION,
      S: { ...this.S },
      pOwner: Array.from(this.pOwner),
      pTroops: Array.from(this.pTroops, (v) => Math.round(v * 10) / 10),
      capCell: { ...this.capCell },
    };
  }

  static fromSave(data) {
    if (!data || typeof data !== "object" || data.v !== SAVE_VERSION) {
      throw new Error("This save is from a different version of the game.");
    }
    if (!Array.isArray(data.pOwner) || !Array.isArray(data.pTroops) || data.pOwner.length !== P || data.pTroops.length !== P) {
      throw new Error("This save does not match the map.");
    }
    const S = { ...freshState(), ...data.S };
    if (!R.DIFFICULTY[S.difficulty]) S.difficulty = R.DEFAULT_DIFFICULTY;
    if (!Number.isInteger(S.stage) || S.stage < 0 || S.stage > LAST + 1) throw new Error("Bad stage in save.");
    if (!S.victory && S.stage > LAST) S.stage = LAST;
    if (!R.SPEEDS.includes(S.speed)) S.speed = 1;
    const g = new Game(S, Uint16Array.from(data.pOwner), Float64Array.from(data.pTroops), data.capCell || {});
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

  /* ---------- province helpers ---------- */

  sync(p) {
    const o = this.pOwner[p], t = this.pTroops[p];
    for (const c of pCells[p]) { this.owner[c] = o; this.troops[c] = t; }
  }
  syncAll() {
    for (let p = 1; p < P; p++) this.sync(p);
  }
  factionOfProv(p) {
    if (!p) return null;
    return R.FACTION[NAMES[this.pOwner[p]]] || "passive";
  }
  capForProv(p) {
    if (!p) return 0;
    const f = this.factionOfProv(p);
    let b = f ? R.DEF_CAP[f] || 0 : 0;
    if (!b) return 0;
    if (this.capIsProv[p]) b += R.CAPITAL_BONUS;
    // Clear Europe: enemy-held European provinces are garrisoned harder, so China can lose attacks.
    if (this.S.stage >= R.EUROPE_STAGE && f !== "china" && f !== "soviet" && R.EUROPE_NATIONS.includes(NAMES[pNation[p]])) b += R.EUROPE_DEFENCE_BONUS;
    return b;
  }

  /* ---------- cell queries (the UI works in cells) ---------- */

  get running() {
    const S = this.S;
    return !S.paused && !S.over && !S.victory && !this.vn && this.queue.length === 0;
  }
  get ended() { return !!(this.S.over || this.S.victory); }
  log(msg) {
    this.S.log.unshift(msg);
    if (this.S.log.length > 40) this.S.log.length = 40;
  }
  // Players see a toast and a map ring for news; the UI plays the sound. Neither is saved.
  notify(text, p = 0, kind = "news") {
    this.toast = { text, id: (this.toast ? this.toast.id : 0) + 1 };
    if (p) this.fx.push({ p, at: this.S.gameSeconds, won: false, kind });
    this.sfx(kind === "news" ? "event" : kind);
  }
  sfx(name) {
    this.sfxQ.push(name);
    if (this.sfxQ.length > 20) this.sfxQ.shift();
  }
  factionOf(c) {
    const p = prov[c];
    if (!p) return base[c] === 0 ? null : "passive";
    return this.factionOfProv(p);
  }
  nameOf(c) {
    const p = prov[c];
    return NAMES[p ? this.pOwner[p] : base[c]];
  }
  isCapital(c) { return this.capSet.has(c); }
  capFor(c) { return this.capForProv(prov[c]); }
  countFaction(f) {
    let n = 0;
    for (let p = 1; p < P; p++) if (this.factionOfProv(p) === f) n++;
    return n;
  }
  // Provinces of a nation (by origin) and how many of them are now held by someone else.
  nationTally(name) {
    const id = NAMES.indexOf(name);
    const provs = nationProvs[id] || [];
    const lost = provs.filter((p) => this.pOwner[p] !== id).length;
    return { total: provs.length, lost, taken: lost };
  }
  europeLeft() {
    let n = 0;
    for (let p = 1; p < P; p++) {
      if (!R.EUROPE_NATIONS.includes(NAMES[pNation[p]])) continue;
      const name = NAMES[this.pOwner[p]];
      if (name !== "USSR" && R.FACTION[name] !== "china") n++;
    }
    return n;
  }
  alliesTimeLeft() {
    return R.ALLY_TIME_LIMIT - (this.S.gameSeconds - this.S.stageStart);
  }

  /* ---------- relations ---------- */

  // Relations depend on the stage and on whether Japan has been provoked.
  isEnemy(a, b) {
    if (!a || !b || a === b) return false;
    const S = this.S;
    const pair = (x, y) => (a === x && b === y) || (a === y && b === x);
    if (pair("china", "warlord")) return true;
    if (pair("china", "axis")) return true;
    if (pair("axis", "allied") && S.stage >= R.ALLIES_STAGE) return true;
    if (pair("axis", "usa") && S.stage >= R.ALLIES_STAGE) return true;
    if (pair("china", "usa") && S.stage >= R.USA_STAGE) return true;
    if (pair("china", "soviet") && S.betrayed) return true;
    return false;
  }

  // Province-to-province hostility, used by the player and the bots.
  isHostile(ps, pt) {
    const S = this.S;
    const aName = NAMES[this.pOwner[ps]], bName = NAMES[this.pOwner[pt]];
    if (aName === bName) return false;
    // Japan only fights once it has been provoked (the first China attack on Japan sets japanHostile).
    if (aName === JAPAN && !S.japanHostile) return false;
    if (bName === JAPAN && !S.japanHostile && this.factionOfProv(ps) !== "china") return false;
    const a = this.factionOfProv(ps), b = this.factionOfProv(pt);
    // Clear Europe: China is at war with every European province that is not its own or USSR land.
    if (a === "china" && S.stage === R.EUROPE_STAGE && b !== "soviet" && b !== "china"
      && R.EUROPE_NATIONS.includes(NAMES[pNation[pt]])) return true;
    return this.isEnemy(a, b);
  }

  canProvAttack(ps, pt) {
    if (!ps || !pt || ps === pt) return false;
    if (this.factionOfProv(ps) !== "china") return false;
    const fb = this.factionOfProv(pt);
    if (!fb || fb === "china") return false;
    if (fb === "soviet" && this.S.gameSeconds < this.S.declineUntil) return false;
    // Germany is the Allies' objective, so China leaves German provinces alone. Before the Allies stage,
    // China may still fight over Italian provinces that Germany has taken, so they never become unattackable.
    if (NAMES[this.pOwner[pt]] === "Germany") {
      if (this.S.stage >= R.ALLIES_STAGE) return false;
      if (NAMES[pNation[pt]] !== "Italy") return false;
    }
    const reachable = pAdj[ps].has(pt) || (this.S.stage >= R.INVASION_STAGE && pNavalSet[ps].has(pt));
    return reachable && this.isHostile(ps, pt);
  }
  canPlayerAttack(src, tgt) { return this.canProvAttack(prov[src], prov[tgt]); }

  // Provinces the player can attack from a cell's province (for highlights).
  attackTargets(src) {
    const ps = prov[src];
    const out = [];
    if (!ps) return out;
    for (let p = 1; p < P; p++) if (this.canProvAttack(ps, p)) out.push(p);
    return out;
  }

  attackPreview(src, tgt) {
    const ps = prov[src], pt = prov[tgt];
    const send = Math.floor(this.pTroops[ps] * R.ATTACK_FRACTION);
    const defence = Math.floor(this.pTroops[pt]);
    return { send, defence, win: send > defence };
  }

  objectiveMet(i) {
    const S = this.S;
    switch (i) {
      case 0: return this.countFaction("warlord") === 0;
      case 1: return S.defeatedBy[JAPAN] === "china";
      case 2: return S.allianceAccepted;
      case 3: return S.defeatedBy["Italy"] === "china";
      case 4: return ["allied", "usa"].includes(S.defeatedBy["Germany"]);
      case 5: return this.europeLeft() === 0;
      case 6: return !!S.defeatedBy["United States"] && S.usaChinaTaken > 0;
      case 7: return S.defeatedBy["USSR"] === "china";
    }
    return false;
  }

  progressText(i) {
    const S = this.S;
    const tally = (name) => {
      const t = this.nationTally(name);
      const need = Math.ceil(R.SURRENDER_FRACTION * t.total);
      return `${t.taken} of ${t.total} provinces taken (need ${need})`;
    };
    switch (i) {
      case 0: return `Warlord provinces left: ${this.countFaction("warlord")}`;
      case 1: return tally(JAPAN);
      case 2: return S.allianceAccepted ? "Alliance formed." : "Waiting for your answer.";
      case 3: return tally("Italy");
      case 4: return `Time left for the Allies: ${fmtTime(this.alliesTimeLeft())}`;
      case 5: return `European provinces left: ${this.europeLeft()}`;
      case 6: return `${tally("United States")} · your provinces: ${S.usaChinaTaken}`;
      case 7: return tally("USSR");
    }
    return "";
  }

  /* ---------- combat ---------- */

  // Launch an attack: the troops leave the attacking province and march. They fight on arrival.
  attackProv(ps, pt, fraction = R.ATTACK_FRACTION) {
    const send = Math.floor(this.pTroops[ps] * fraction);
    if (send < 1) return false;
    const S = this.S;
    const naval = !pAdj[ps].has(pt);
    const path = naval ? seaRoute(ps, pt) : null;
    const travel = naval ? R.NAVAL_TRAVEL_DAYS + (path ? path.length * R.NAVAL_DAYS_PER_BLOCK : 0) : R.ATTACK_TRAVEL_DAYS;
    this.pTroops[ps] -= send;
    this.sync(ps);
    S.pending.push({ s: ps, t: pt, by: this.pOwner[ps], send, naval, path, start: S.gameSeconds, arrive: S.gameSeconds + travel });
    this.sfx(naval ? "ship" : "march");
    return true;
  }

  resolveAttacks() {
    const S = this.S;
    if (!S.pending.length) return;
    const due = S.pending.filter((a) => a.arrive <= S.gameSeconds);
    if (!due.length) return;
    S.pending = S.pending.filter((a) => a.arrive > S.gameSeconds);
    for (const a of due) this.fight(a);
    this.fx = this.fx.filter((f) => S.gameSeconds - f.at < 3);
  }

  // The marching troops meet the defence. Regrowth during the march counts.
  fight(a) {
    const S = this.S;
    const pt = a.t, by = a.by;
    if (this.pOwner[pt] === by) { // already ours: the troops reinforce it
      this.pTroops[pt] += a.send;
      this.sync(pt);
      return;
    }
    const defence = this.pTroops[pt];
    const origin = pNation[pt];
    const attackerFaction = R.FACTION[NAMES[by]] || "passive";
    const won = a.send > defence;
    this.fx.push({ p: pt, at: S.gameSeconds, won, naval: !!a.naval });
    this.sfx(won ? "win" : "lose");
    if (won) {
      const prevOwner = this.pOwner[pt];
      this.pOwner[pt] = by;
      this.pTroops[pt] = a.send - defence;
      this.sync(pt);
      if (attackerFaction === "china") {
        if (NAMES[prevOwner] === JAPAN || NAMES[origin] === JAPAN) S.japanHostile = true;
        if (NAMES[origin] === "United States") S.usaChinaTaken++;
      }
      this.checkSurrender(origin, by);
    } else {
      this.pTroops[pt] = defence - a.send;
      this.sync(pt);
    }
    if (NAMES[by] === JAPAN) S.japanHostile = true;
  }

  // A nation surrenders when SURRENDER_FRACTION of its provinces are held by others.
  checkSurrender(origin, conquerorIdx) {
    const name = NAMES[origin];
    if (!R.SURRENDER_NATIONS.includes(name) || this.S.defeatedBy[name]) return;
    const provs = nationProvs[origin];
    const lost = provs.filter((p) => this.pOwner[p] !== origin).length;
    if (lost < Math.ceil(R.SURRENDER_FRACTION * provs.length)) return;
    // Everything the surrendering nation holds passes over, including provinces it captured from others.
    for (let p = 1; p < P; p++) if (this.pOwner[p] === origin) { this.pOwner[p] = conquerorIdx; this.sync(p); }
    this.S.defeatedBy[name] = R.FACTION[NAMES[conquerorIdx]] || "passive";
    this.sfx("surrender");
    this.log(`${name} has surrendered to ${NAMES[conquerorIdx]}.`);
  }

  // Player click: returns the new selection cell (-1 for none).
  // Selected province + hostile neighbour = attack. Selected + own neighbour = move troops.
  clickCell(c, sel) {
    if (this.vn || this.ended || c < 0) return sel;
    if (sel >= 0 && this.canPlayerAttack(sel, c)) {
      this.attackProv(prov[sel], prov[c]);
      return this.pTroops[prov[sel]] >= R.PLAYER_MIN_TROOPS ? sel : -1;
    }
    if (sel >= 0 && prov[sel] !== prov[c] && this.canMove(sel, c)) {
      this.moveTroops(sel, c);
      return sel;
    }
    if (this.factionOf(c) === "china" && this.pTroops[prov[c]] >= R.PLAYER_MIN_TROOPS) return c;
    return -1;
  }

  // Troops can move between adjacent provinces of the same owner.
  canMove(src, dst) {
    const ps = prov[src], pt = prov[dst];
    return !!ps && !!pt && this.factionOfProv(ps) === "china" && this.pOwner[ps] === this.pOwner[pt]
      && pAdj[ps].has(pt) && this.pTroops[ps] > 1 && this.capForProv(pt) > this.pTroops[pt];
  }
  moveTroops(src, dst) {
    const ps = prov[src], pt = prov[dst];
    const room = this.capForProv(pt) - this.pTroops[pt];
    const moved = Math.min(this.pTroops[ps] - 1, room);
    if (moved <= 0) return 0;
    this.pTroops[ps] -= moved;
    this.pTroops[pt] += moved;
    this.sync(ps); this.sync(pt);
    return moved;
  }

  difficulty() { return R.DIFFICULTY[this.S.difficulty] || R.DIFFICULTY[R.DEFAULT_DIFFICULTY]; }

  regen() {
    const rate = R.REGEN_PER_SECOND * this.difficulty().regen * (this.S.gameSeconds < this.S.supplyUntil ? 0.5 : 1);
    for (let p = 1; p < P; p++) {
      const cap = this.capForProv(p);
      if (cap && this.pTroops[p] < cap) this.pTroops[p] = Math.min(cap, this.pTroops[p] + rate);
    }
    this.syncAll();
  }

  /* ---------- bots and scripted campaign events ---------- */

  isChinaCapitalProv(p) {
    return this.capIsProv[p] && this.factionOfProv(p) === "china";
  }

  botAct(fac) {
    const S = this.S;
    const preferName = S.stage === R.ALLIES_STAGE && fac === "allied" ? "Germany" : null;
    const pairs = [];
    for (let p = 1; p < P; p++) {
      if (this.factionOfProv(p) !== fac || this.pTroops[p] < R.BOT_MIN_TROOPS) continue;
      for (const q of pAdj[p]) {
        if (!this.isHostile(p, q)) continue;
        if (fac === "soviet" && S.betrayed && this.isChinaCapitalProv(q)) continue;
        // Bots only attack when the send can win, so they do not throw stacks away.
        // Warlords are raiders: they hit China's weakest neighbour even when the odds are poor.
        if (fac !== "warlord" && Math.floor(this.pTroops[p] * R.ATTACK_FRACTION) <= this.pTroops[q]) continue;
        const preferred = preferName && NAMES[this.pOwner[q]] === preferName;
        pairs.push([p, q, preferred ? 1 : 0]);
      }
    }
    if (pairs.length === 0) return;
    if (fac === "warlord") {
      const weakest = pairs.reduce((a, b) => (this.pTroops[b[1]] < this.pTroops[a[1]] ? b : a));
      this.attackProv(weakest[0], weakest[1]);
      return;
    }
    const best = pairs.some((x) => x[2]) ? pairs.filter((x) => x[2]) : pairs;
    const [s, t] = best[Math.floor(Math.random() * best.length)];
    this.attackProv(s, t);
  }

  runBots() {
    const S = this.S;
    for (const fac of Object.keys(R.BOT_INTERVAL)) {
      if (fac === "usa" && S.stage < R.ALLIES_STAGE) continue;
      if (fac === "soviet" && !S.betrayed) continue;   // before betrayal the USSR acts only through the scripted help
      const base = fac === "soviet" ? R.BETRAYAL_ATTACK_INTERVAL : R.BOT_INTERVAL[fac];
      const interval = base * this.difficulty().bots;
      const due = S.bots[fac] ?? 0;
      if (S.gameSeconds >= due) {
        this.botAct(fac);
        S.bots[fac] = S.gameSeconds + interval * (0.8 + Math.random() * 0.4);
      }
    }
  }

  // USA stage: the USSR takes provinces from the USA, one every SOVIET_HELP_INTERVAL days, up to half.
  sovietHelp() {
    const S = this.S;
    if (S.stage !== R.USA_STAGE || !S.introDone || S.gameSeconds < S.helpNext) return;
    S.helpNext = S.gameSeconds + R.SOVIET_HELP_INTERVAL;
    const usa = NAMES.indexOf("United States");
    const total = nationProvs[usa].length;
    if (S.sovietHelpGiven >= Math.floor(total * R.SOVIET_HELP_SHARE)) return;
    const candidates = nationProvs[usa].filter((p) => this.pOwner[p] === usa);
    if (!candidates.length) return;
    const p = candidates[Math.floor(Math.random() * candidates.length)];
    this.pOwner[p] = NAMES.indexOf("USSR");
    this.sync(p);
    S.sovietHelpGiven++;
    this.log(`Soviet forces take ${NAMES[pNation[p]]} province from the USA.`);
    this.checkSurrender(usa, this.pOwner[p]);
  }

  // Propaganda and riots. A weak China province may rebel into a warlord province;
  // a weak enemy province next to China may defect to China.
  rollRiotsAndPropaganda() {
    const d = this.difficulty();
    const S = this.S;
    const warlord = NAMES.indexOf("Xinjiang");
    const china = NAMES.indexOf("Chinese warlords");
    if (Math.random() < d.riot && warlord > 0) {
      const cands = [];
      for (let p = 1; p < P; p++) if (this.factionOfProv(p) === "china" && !this.capIsProv[p] && this.pTroops[p] <= R.RIOT_MAX_TROOPS) cands.push(p);
      if (cands.length) {
        const p = cands[Math.floor(Math.random() * cands.length)];
        this.pOwner[p] = warlord;
        this.sync(p);
        this.log("Riot: one of your provinces rises and falls to local warlords.");
        this.notify("Riot! A province rises against you.", p, "riot");
      }
    }
    if (Math.random() < d.propaganda) {
      const cands = [];
      for (let p = 1; p < P; p++) {
        const f = this.factionOfProv(p);
        if (!f || f === "china" || f === "passive" || this.pTroops[p] > 2 || this.capIsProv[p]) continue;
        if (!this.isEnemy("china", f)) continue;
        for (const q of pAdj[p]) if (this.factionOfProv(q) === "china") { cands.push(p); break; }
      }
      if (cands.length) {
        const p = cands[Math.floor(Math.random() * cands.length)];
        const origin = pNation[p];
        this.pOwner[p] = china;
        this.sync(p);
        this.log(`Propaganda works: a ${NAMES[origin]} province defects to you.`);
        this.notify(`Propaganda: a ${NAMES[origin]} province defects to you.`, p, "propaganda");
        this.checkSurrender(origin, china);
      }
    }
  }

  // Random events, weighted by difficulty.
  rollEvent() {
    const ev = RANDOM_EVENTS[Math.floor(Math.random() * RANDOM_EVENTS.length)];
    const S = this.S;
    const mine = [];
    for (let p = 1; p < P; p++) if (this.factionOfProv(p) === "china") mine.push(p);
    if (!mine.length) return;
    const pick = () => mine[Math.floor(Math.random() * mine.length)];
    switch (ev.id) {
      case "famine":
        for (const p of mine) this.pTroops[p] = Math.floor(this.pTroops[p] * 0.8);
        break;
      case "hero": {
        const p = pick();
        this.pTroops[p] += 6;
        break;
      }
      case "supply":
        S.supplyUntil = S.gameSeconds + R.SUPPLY_SHOCK_DAYS;
        break;
      case "aid":
        for (let i = 0; i < 3; i++) this.pTroops[pick()] += 4;
        break;
    }
    this.syncAll();
    this.log(`${ev.title}. ${ev.text}`);
  }

  // Provinces and troops per faction, for the statistics panel.
  factionStats() {
    const out = {};
    for (let p = 1; p < P; p++) {
      const f = this.factionOfProv(p) || "passive";
      if (!out[f]) out[f] = { provinces: 0, troops: 0 };
      out[f].provinces++;
      out[f].troops += this.pTroops[p];
    }
    return out;
  }

  // Move spare troops from the rear toward the front: one step per press. Front provinces keep their troops.
  autoDistribute() {
    const front = (p) => { for (const q of pAdj[p]) if (this.isHostile(p, q)) return true; return false; };
    const dist = new Int32Array(P).fill(-1);
    const queue = [];
    for (let p = 1; p < P; p++) {
      if (this.factionOfProv(p) === "china" && front(p)) { dist[p] = 0; queue.push(p); }
    }
    for (let h = 0; h < queue.length; h++) {
      const p = queue[h];
      for (const n of pAdj[p]) {
        if (dist[n] < 0 && this.factionOfProv(n) === "china") { dist[n] = dist[p] + 1; queue.push(n); }
      }
    }
    let moved = 0;
    for (let p = 1; p < P; p++) {
      if (dist[p] <= 0 || this.pTroops[p] <= 2) continue;
      let hop = -1;
      for (const n of pAdj[p]) {
        if (dist[n] === dist[p] - 1 && this.factionOfProv(n) === "china") { hop = n; break; }
      }
      if (hop < 0) continue;
      const amount = Math.min(this.capForProv(hop) - this.pTroops[hop], this.pTroops[p] - 1);
      if (amount < 1) continue;
      this.pTroops[p] -= amount;
      this.pTroops[hop] += amount;
      moved += amount;
    }
    // Second step: border provinces that face little enemy strength pass spare troops to a neighbour facing more.
    const threat = (p) => {
      let t = 0;
      for (const q of pAdj[p]) if (this.isHostile(p, q)) t += this.pTroops[q];
      return t;
    };
    for (let p = 1; p < P; p++) {
      if (this.factionOfProv(p) !== "china" || this.pTroops[p] <= 2) continue;
      const tp = threat(p);
      let best = -1, bt = tp;
      for (const n of pAdj[p]) {
        if (this.factionOfProv(n) !== "china" || this.capForProv(n) - this.pTroops[n] < 1) continue;
        const tn = threat(n);
        if (tn > bt) { bt = tn; best = n; }
      }
      if (best < 0) continue;
      const amount = Math.min(this.capForProv(best) - this.pTroops[best], this.pTroops[p] - 1);
      if (amount < 1) continue;
      this.pTroops[p] -= amount;
      this.pTroops[best] += amount;
      moved += amount;
    }
    if (moved > 0) {
      this.syncAll();
      this.log(`Troops moved toward the front (${Math.round(moved)} troops).`);
    } else {
      this.log("No spare troops to move toward the front.");
    }
    return moved;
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
    this.sovietHelp();
    this.resolveAttacks();
    if (S.gameSeconds >= S.nextRiotCheck) {
      S.nextRiotCheck = S.gameSeconds + R.RIOT_CHECK_DAYS;
      if (S.stage >= 1) this.rollRiotsAndPropaganda();
    }
    if (S.gameSeconds >= S.nextEvent) {
      S.nextEvent = S.gameSeconds + R.EVENT_INTERVAL_DAYS / this.difficulty().events;
      if (S.stage >= 1) this.rollEvent();
    }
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
    if (S.stage === R.ALLIES_STAGE && S.introDone && this.alliesTimeLeft() <= 0) {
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
    for (let p = 1; p < P; p++) {
      if (R.POST_WAR_EASTERN.includes(NAMES[pNation[p]]) && this.pOwner[p] !== target) {
        this.pOwner[p] = target; moved++;
      }
    }
    this.syncAll();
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
    this.sfx("stage");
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
