// Campaign rules and simulation. No DOM access, so it runs in the browser and in Node tests.
import { MAP } from "./map-data.js";
import * as R from "./rules.js";
import { STAGES, EVENTS } from "./content.js";

export const GRID_SCALE = 2;
export const W = MAP.w * GRID_SCALE;
export const H = MAP.h * GRID_SCALE;
export const N = W * H;
export const NAMES = MAP.names; // index 0 = sea, 1 = unnamed land
export const SAVE_VERSION = 5;
const LAST = STAGES.length - 1;

function clampAttackFraction(fraction, minimum = 0) {
  const value = Number.isFinite(fraction) ? fraction : R.ATTACK_FRACTION;
  return Math.min(1, Math.max(minimum, value));
}

function decodeRuns(runs, length) {
  const out = new Uint16Array(length);
  let p = 0;
  for (let k = 0; k < runs.length; k += 2) {
    out.fill(runs[k], p, p + runs[k + 1]);
    p += runs[k + 1];
  }
  if (p !== length) throw new Error("Save ownership data does not match the map.");
  return out;
}

function upscaleGrid(base, valueScale = 1) {
  const out = new base.constructor(N);
  for (let y = 0; y < MAP.h; y++) {
    for (let x = 0; x < MAP.w; x++) {
      const value = base[y * MAP.w + x] * valueScale;
      const top = y * GRID_SCALE * W + x * GRID_SCALE;
      for (let dy = 0; dy < GRID_SCALE; dy++) {
        for (let dx = 0; dx < GRID_SCALE; dx++) out[top + dy * W + dx] = value;
      }
    }
  }
  return out;
}

function decodeGrid(runs) {
  return upscaleGrid(decodeRuns(runs, MAP.w * MAP.h));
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
  const radius = 8 * GRID_SCALE;
  for (let r = Math.max(0, rr - radius); r <= Math.min(H - 1, rr + radius); r++)
    for (let c = Math.max(0, cc - radius); c <= Math.min(W - 1, cc + radius); c++) {
      const i = r * W + c;
      if (owner[i] !== id) continue;
      const d = (r - rr) * (r - rr) + (c - cc) * (c - cc);
      if (d < bd) { bd = d; best = i; }
    }
  return best;
}

function buildCapCells(owner) {
  const capCell = {};
  for (const name in R.CAPITALS) {
    const [lon, lat] = R.CAPITALS[name];
    const cell = nearestOwned(owner, name, lon, lat);
    if (cell !== null) capCell[name] = cell;
  }
  return capCell;
}

export function freshState(letters = []) {
  return {
    stage: 0, gameSeconds: 0, stageStart: 0, speed: 1, paused: false,
    letters: letters.slice(), over: null, victory: false,
    betrayed: false, betrayalShown: false, japanHostile: false, postWar: false, postWarShown: false,
    introDone: false, outroQueued: false,
    allianceAccepted: false, declineUntil: 0,
    defeatedBy: {}, bots: {}, regenAcc: 0, playerAttackAcc: 0,
    playerTarget: null, playerAttackFraction: R.ATTACK_FRACTION,
    attacksInTransit: [], log: [],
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
    this.combatEffects = [];
  }

  /* ---------- construction and saves ---------- */

  static create(letters = []) {
    const owner = decodeGrid(MAP.runs);
    const troops = new Float32Array(N);
    const areaScale = GRID_SCALE * GRID_SCALE;
    for (let c = 0; c < N; c++) {
      const f = R.FACTION[NAMES[owner[c]]];
      if (f && R.DEF_CAP[f]) troops[c] = R.DEF_CAP[f] / (2 * areaScale);
    }
    const capCell = buildCapCells(owner);
    const g = new Game(freshState(letters), owner, troops, capCell);
    for (const name in capCell) g.troops[capCell[name]] = g.capFor(capCell[name]) / 2;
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
    if (!data || typeof data !== "object" || ![3, 4, SAVE_VERSION].includes(data.v)) {
      throw new Error("This save is from a different version of the game.");
    }
    if (!Array.isArray(data.ownerRuns) || !Array.isArray(data.troops)) {
      throw new Error("This save does not match the map.");
    }
    const legacy = data.v === 3;
    const expectedLength = legacy ? MAP.w * MAP.h : N;
    if (data.troops.length !== expectedLength) throw new Error("This save does not match the map.");
    const owner = legacy
      ? upscaleGrid(decodeRuns(data.ownerRuns, expectedLength))
      : decodeRuns(data.ownerRuns, expectedLength);
    const troops = legacy
      ? upscaleGrid(Float32Array.from(data.troops), 1 / (GRID_SCALE * GRID_SCALE))
      : Float32Array.from(data.troops);
    const S = { ...freshState(), ...data.S };
    if (data.v < SAVE_VERSION) {
      if (S.stage >= 5) S.stage++;
      if (!Array.isArray(S.letters)) S.letters = [];
      S.letters = S.letters.map((index) => index >= 5 ? index + 1 : index);
    }
    if (typeof S.japanHostile !== "boolean") {
      S.japanHostile = !!S.defeatedBy["Empire of Japan"] || S.playerTarget === "Empire of Japan"
        || (Array.isArray(S.attacksInTransit)
          && S.attacksInTransit.some((movement) => movement && movement.target === "Empire of Japan"));
    }
    if (!S.bots || typeof S.bots !== "object") S.bots = {};
    if (S.betrayed && data.v < SAVE_VERSION) {
      S.bots.soviet = S.gameSeconds + R.BETRAYAL_ATTACK_DELAY;
    } else if (S.betrayed && !Number.isFinite(S.bots.soviet)) {
      S.bots.soviet = S.gameSeconds + R.BETRAYAL_ATTACK_DELAY;
    }
    if (!Number.isInteger(S.stage) || S.stage < 0 || S.stage > LAST + 1) throw new Error("Bad stage in save.");
    if (!S.victory && S.stage > LAST) S.stage = LAST;
    if (!R.SPEEDS.includes(S.speed)) S.speed = 1;
    if (!NAMES.includes(S.playerTarget)) S.playerTarget = null;
    if (!Number.isFinite(S.playerAttackAcc) || S.playerAttackAcc < 0 || S.playerAttackAcc >= R.PLAYER_ATTACK_INTERVAL) {
      S.playerAttackAcc = 0;
    }
    if (!Number.isFinite(S.playerAttackFraction) || S.playerAttackFraction < 0.1 || S.playerAttackFraction > 1) {
      S.playerAttackFraction = R.ATTACK_FRACTION;
    }
    if (!Array.isArray(S.attacksInTransit)) S.attacksInTransit = [];
    S.attacksInTransit = S.attacksInTransit.filter((movement) =>
      movement && NAMES.includes(movement.attacker) && NAMES.includes(movement.target)
      && Number.isInteger(movement.src) && movement.src >= 0 && movement.src < N
      && Number.isInteger(movement.tgt) && movement.tgt >= 0 && movement.tgt < N
      && Number.isInteger(movement.from) && movement.from >= 0 && movement.from < N
      && Number.isFinite(movement.troops) && movement.troops > 0
      && Number.isFinite(movement.remaining) && movement.remaining >= 0
      && Number.isFinite(movement.duration) && movement.duration > 0
      && typeof movement.bySea === "boolean");
    const capCell = legacy ? buildCapCells(owner) : (data.capCell || {});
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
  countryFaction(name) {
    if (this.S.stage === 5 && R.EUROPE_TARGETS.includes(name)) return "allied";
    return R.FACTION[name] || null;
  }
  factionOf(c) {
    const o = this.owner[c];
    if (o === 0) return null;
    return this.countryFaction(NAMES[o]) || "passive";
  }
  nameOf(c) { return NAMES[this.owner[c]]; }
  isCapital(c) { return this.capSet.has(c); }
  isCapitalOf(c, countryId) { return this.capCell[NAMES[countryId]] === c; }
  // Regrowth cap for a province; 0 for passive and neutral land.
  capFor(c) {
    const f = this.factionOf(c);
    const base = f ? R.DEF_CAP[f] || 0 : 0;
    const areaScale = GRID_SCALE * GRID_SCALE;
    return base ? (base + (this.capSet.has(c) ? R.CAPITAL_BONUS : 0)) / areaScale : 0;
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
  countryTroops(name) {
    const id = typeof name === "number" ? name : NAMES.indexOf(name);
    if (id <= 0) return 0;
    let total = 0;
    for (let c = 0; c < N; c++) if (this.owner[c] === id) total += this.troops[c];
    return total;
  }
  loseCountryTroops(name, amount, firstCell = -1) {
    const id = typeof name === "number" ? name : NAMES.indexOf(name);
    let remaining = Math.max(0, amount);
    const drain = (c) => {
      if (this.owner[c] !== id || remaining <= 0) return;
      const loss = Math.min(this.troops[c], remaining);
      this.troops[c] -= loss;
      remaining -= loss;
    };
    if (firstCell >= 0 && firstCell < N) drain(firstCell);
    for (let c = 0; c < N && remaining > 0; c++) if (c !== firstCell) drain(c);
    return amount - remaining;
  }
  restoreCountryTroops(name, amount, firstCell = -1) {
    const id = typeof name === "number" ? name : NAMES.indexOf(name);
    if (id <= 0 || amount <= 0) return 0;
    let cell = firstCell >= 0 && this.owner[firstCell] === id ? firstCell : this.capCell[NAMES[id]];
    if (cell === undefined || this.owner[cell] !== id) cell = this.owner.findIndex((owner) => owner === id);
    if (cell < 0) return 0;
    this.troops[cell] += amount;
    return amount;
  }
  armyCenter(id) {
    const capital = this.capCell[NAMES[id]];
    if (capital !== undefined && this.owner[capital] === id) return capital;
    let x = 0, y = 0, count = 0;
    for (let c = 0; c < N; c++) {
      if (this.owner[c] !== id) continue;
      x += c % W;
      y += Math.floor(c / W);
      count++;
    }
    if (!count) return -1;
    x /= count; y /= count;
    let nearest = -1, distance = Infinity;
    for (let c = 0; c < N; c++) {
      if (this.owner[c] !== id) continue;
      const dx = c % W - x, dy = Math.floor(c / W) - y;
      const d = dx * dx + dy * dy;
      if (d < distance) { nearest = c; distance = d; }
    }
    return nearest;
  }
  travelRoute(src, tgt, bySea, attackerId, landOrigin = -1) {
    const from = bySea ? src : landOrigin >= 0 ? landOrigin : this.armyCenter(attackerId);
    if (from < 0) return null;
    let dx = (tgt % W) - (from % W);
    if (dx > W / 2) dx -= W;
    else if (dx < -W / 2) dx += W;
    const dy = Math.floor(tgt / W) - Math.floor(from / W);
    const distance = Math.hypot(dx, dy);
    const duration = bySea
      ? R.SEA_TRAVEL_BASE + distance * R.SEA_TRAVEL_PER_CELL
      : R.LAND_TRAVEL_BASE + distance * R.LAND_TRAVEL_PER_CELL;
    return { from, distance, duration, bySea };
  }
  hasAttackInTransit(attackerId, targetId) {
    const attacker = NAMES[attackerId], target = NAMES[targetId];
    return this.S.attacksInTransit.some((movement) => movement.attacker === attacker && movement.target === target);
  }
  alliesTimeLeft() {
    return R.ALLY_TIME_LIMIT - (this.S.gameSeconds - this.S.stageStart);
  }

  isCountryEnemy(attackerName, targetName) {
    if (!attackerName || !targetName || attackerName === targetName) return false;
    const S = this.S;
    if ((attackerName === "Empire of Japan" || targetName === "Empire of Japan") && !S.japanHostile) return false;
    const attacker = this.countryFaction(attackerName);
    const target = this.countryFaction(targetName);
    if (!attacker || !target) return false;
    const pair = (x, y) => (attacker === x && target === y) || (attacker === y && target === x);

    if (pair("china", "warlord")) return true;
    if (pair("china", "axis")) {
      const axisCountry = attacker === "china" ? targetName : attackerName;
      if (axisCountry === "Empire of Japan") return S.japanHostile;
      if (axisCountry === "Italy") return S.stage >= 3;
      if (axisCountry === "Germany") return S.stage >= 4;
      return false;
    }
    if (pair("axis", "allied") || pair("axis", "usa")) return S.stage >= 4;
    if (pair("china", "usa")) return S.stage >= 6;
    if (pair("china", "soviet")) return S.betrayed;
    if (S.stage === 5 && R.EUROPE_TARGETS.includes(targetName)
      && (attackerName === "Chinese warlords" || attackerName === "USSR")) return true;
    if (S.stage === 5 && R.EUROPE_TARGETS.includes(attackerName)
      && (targetName === "Chinese warlords" || targetName === "USSR")) return true;
    return false;
  }
  isCoastal(c) { return neighbours(c).some((n) => this.owner[n] === 0); }
  canPlayerAttack(src, tgt) {
    if (this.factionOf(src) !== "china") return false;
    const ft = this.factionOf(tgt);
    if (!ft) return false;
    if (ft === "soviet" && this.S.gameSeconds < this.S.declineUntil) return false;
    const reachable = neighbours(src).includes(tgt)
      || (this.S.stage >= R.INVASION_STAGE && this.isCoastal(src));
    return reachable && this.isCountryEnemy("Chinese warlords", this.nameOf(tgt));
  }
  attackPreview(src, tgt, fraction = R.ATTACK_FRACTION) {
    const send = Math.floor(this.countryTroops(this.owner[src]) * clampAttackFraction(fraction));
    const defence = this.countryTroops(this.owner[tgt]);
    const damage = Math.min(defence, Math.floor(send * R.ATTACK_DAMAGE_MULTIPLIER));
    const isCapital = this.isCapitalOf(tgt, this.owner[tgt]);
    const takesCapital = isCapital && damage > this.troops[tgt]
      && damage >= defence * R.CAPITAL_CAPTURE_FRACTION;
    const surrenders = damage >= defence || takesCapital;
    const capturesProvince = surrenders || (!isCapital
      && damage >= this.troops[tgt] + defence * R.FRONT_DEFENSE_FRACTION);
    return { send, defence, damage, win: capturesProvince, capturesProvince, surrenders };
  }

  objectiveMet(i) {
    const S = this.S;
    switch (i) {
      case 0: return this.countFaction("warlord") === 0;
      case 1: return S.defeatedBy["Empire of Japan"] === "china";
      case 2: return S.allianceAccepted;
      case 3: return S.defeatedBy["Italy"] === "china";
      case 4: return ["china", "allied", "usa"].includes(S.defeatedBy["Germany"]);
      case 5: return this.europeanStatesLeft() === 0;
      case 6: return S.defeatedBy["United States"] === "china";
      case 7: return S.defeatedBy["USSR"] === "china";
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
      case 4: return `Time left to take Germany: ${fmtTime(this.alliesTimeLeft() / R.DAYS_PER_SECOND)}`;
      case 5: return `European states left: ${this.europeanStatesLeft()}`;
      case 6: return `US provinces left: ${this.countName("United States")}`;
      case 7: return `Soviet provinces left: ${this.countName("USSR")}`;
    }
    return "";
  }
  europeanStatesLeft() {
    return R.EUROPE_TARGETS.reduce((remaining, name) => remaining + Number(this.countName(name) > 0), 0);
  }

  /* ---------- combat ---------- */

  defeat(prevId, conquerorId) {
    const name = NAMES[prevId];
    for (let c = 0; c < N; c++) if (this.owner[c] === prevId) this.owner[c] = conquerorId;
    this.S.defeatedBy[name] = R.FACTION[NAMES[conquerorId]] || "passive";
    this.log(`${name} has surrendered to ${NAMES[conquerorId]}.`);
  }

  attack(src, tgt, fraction = R.ATTACK_FRACTION) {
    const attackerId = this.owner[src], defenderId = this.owner[tgt];
    if (!attackerId || !defenderId || attackerId === defenderId) return false;
    const send = Math.floor(this.countryTroops(attackerId) * clampAttackFraction(fraction));
    if (send < 1) return false;
    this.loseCountryTroops(attackerId, send, src);
    return this.resolveBattle(src, tgt, attackerId, defenderId, send);
  }

  launchAttack(src, tgt, fraction, bySea) {
    const attackerId = this.owner[src], defenderId = this.owner[tgt];
    if (!attackerId || !defenderId || attackerId === defenderId || this.hasAttackInTransit(attackerId, defenderId)) return false;
    const send = Math.floor(this.countryTroops(attackerId) * clampAttackFraction(fraction));
    if (send < 1) return false;
    const route = this.travelRoute(src, tgt, bySea, attackerId);
    if (!route) return false;
    this.loseCountryTroops(attackerId, send, src);
    this.S.attacksInTransit.push({
      attacker: NAMES[attackerId], target: NAMES[defenderId], src, tgt,
      from: route.from, troops: send, remaining: route.duration,
      duration: route.duration, bySea: route.bySea,
    });
    if (bySea) this.log(`A naval force is sailing toward ${NAMES[defenderId]}.`);
    return true;
  }

  resolveBattle(src, tgt, attackerId, defenderId, send, bySea = false) {
    if (this.owner[tgt] !== defenderId || !this.owner.some((id) => id === attackerId)) {
      this.restoreCountryTroops(attackerId, send, src);
      return false;
    }
    const attackerName = NAMES[attackerId], defenderName = NAMES[defenderId];
    const defence = this.countryTroops(defenderId);
    const damage = Math.min(defence, Math.floor(send * R.ATTACK_DAMAGE_MULTIPLIER));
    const wonByForce = damage >= defence;
    const isCapital = this.isCapitalOf(tgt, defenderId);
    const takesCapital = !wonByForce && isCapital && damage > this.troops[tgt]
      && damage >= defence * R.CAPITAL_CAPTURE_FRACTION;
    const won = wonByForce || takesCapital;
    const capturesProvince = won || (!isCapital
      && damage >= this.troops[tgt] + defence * R.FRONT_DEFENSE_FRACTION);
    const attackerLoss = Math.min(send, Math.ceil(damage * R.ATTACKER_LOSS_FRACTION));
    this.restoreCountryTroops(attackerId, send - attackerLoss, src);
    if (won) {
      this.loseCountryTroops(defenderId, defence, tgt);
      this.defeat(defenderId, attackerId);
    } else {
      this.loseCountryTroops(defenderId, damage, tgt);
      if (capturesProvince) {
        this.owner[tgt] = attackerId;
        this.troops[tgt] = 0;
        this.log(`${attackerName} captured a border province from ${defenderName}.`);
      }
    }
    this.combatEffects.push({
      src, tgt, won: capturesProvince, captured: capturesProvince, age: 0,
      duration: capturesProvince ? bySea ? 2.6 : 1.8 : 0.65, bySea,
      attacker: attackerName, target: defenderName,
      damage: won ? defence : damage,
    });
    if (this.combatEffects.length > 32) this.combatEffects.shift();
    return true;
  }

  advanceAttacks(dt) {
    for (let i = this.S.attacksInTransit.length - 1; i >= 0; i--) {
      const movement = this.S.attacksInTransit[i];
      movement.remaining -= dt;
      if (movement.remaining > 0) continue;
      this.S.attacksInTransit.splice(i, 1);
      const attackerId = NAMES.indexOf(movement.attacker);
      const defenderId = NAMES.indexOf(movement.target);
      if (attackerId < 1 || defenderId < 1 || !this.isCountryEnemy(movement.attacker, movement.target)) {
        this.restoreCountryTroops(attackerId, movement.troops, movement.src);
        continue;
      }
      let target = this.owner[movement.tgt] === defenderId ? movement.tgt : -1;
      if (target < 0) {
        let nearest = Infinity;
        for (let c = 0; c < N; c++) {
          if (this.owner[c] !== defenderId) continue;
          const dx = Math.min(Math.abs(c % W - movement.tgt % W), W - Math.abs(c % W - movement.tgt % W));
          const dy = Math.floor(c / W) - Math.floor(movement.tgt / W);
          const d = dx * dx + dy * dy;
          if (d < nearest) { target = c; nearest = d; }
        }
      }
      if (target < 0) this.restoreCountryTroops(attackerId, movement.troops, movement.src);
      else this.resolveBattle(movement.src, target, attackerId, defenderId, movement.troops, movement.bySea);
    }
  }

  // Player clicks issue country-wide attack orders or select a friendly province.
  clickCell(c, sel, attackFraction = R.ATTACK_FRACTION) {
    if (this.vn || this.ended || c < 0) return sel;
    const targetName = this.nameOf(c);
    if (targetName === "Empire of Japan" && !this.S.japanHostile) {
      this.S.japanHostile = true;
      this.log("China has declared war on Japan. Japan is now hostile.");
    }
    if (this.isCountryEnemy("Chinese warlords", targetName)) {
      if (this.S.playerTarget === targetName) {
        this.cancelAttackOrder();
        return sel;
      }
      this.issueAttackOrder(c, attackFraction);
      return sel >= 0 && this.factionOf(sel) === "china" ? sel : -1;
    }
    if (this.factionOf(c) === "china") return c;
    return -1;
  }

  regen() {
    for (let c = 0; c < N; c++) {
      const cap = this.capFor(c);
      if (cap && this.troops[c] < cap) {
        this.troops[c] = Math.min(cap, this.troops[c] + R.REGEN_PER_DAY / (GRID_SCALE * GRID_SCALE));
      }
    }
  }

  /* ---------- bots ---------- */

  issueAttackOrder(c, fraction = R.ATTACK_FRACTION) {
    if (c < 0 || c >= N || this.owner[c] === 0) return false;
    const target = NAMES[this.owner[c]];
    if (target === "Empire of Japan" && !this.S.japanHostile) {
      this.S.japanHostile = true;
      this.log("China has declared war on Japan. Japan is now hostile.");
    }
    if (!this.countryFaction(target) || !this.isCountryEnemy("Chinese warlords", target)) return false;
    if (this.S.playerTarget && this.S.playerTarget !== target) this.cancelAttackOrder();
    this.S.playerTarget = target;
    this.S.playerAttackFraction = clampAttackFraction(fraction, 0.1);
    this.S.playerAttackAcc = 0;
    this.log(`Orders issued: attack ${target}.`);
    if (this.running) this.runPlayerAttack(this.S.playerAttackFraction);
    return true;
  }

  cancelAttackOrder() {
    if (!this.S.playerTarget) return false;
    const target = this.S.playerTarget;
    for (let i = this.S.attacksInTransit.length - 1; i >= 0; i--) {
      const movement = this.S.attacksInTransit[i];
      if (movement.attacker !== "Chinese warlords" || movement.target !== target) continue;
      this.restoreCountryTroops(movement.attacker, movement.troops, movement.src);
      this.S.attacksInTransit.splice(i, 1);
    }
    this.log(`Orders canceled: attack ${target}.`);
    this.S.playerTarget = null;
    this.S.playerAttackAcc = 0;
    return true;
  }

  runPlayerAttack(fraction = this.S.playerAttackFraction) {
    const target = this.S.playerTarget;
    if (!target) return false;
    const targetId = NAMES.indexOf(target);
    if (targetId < 0 || !this.countryFaction(target) || !this.isCountryEnemy("Chinese warlords", target)
      || this.owner.indexOf(targetId) < 0) {
      this.S.playerTarget = null;
      return false;
    }
    const attackerId = NAMES.indexOf("Chinese warlords");
    const attackerArmy = this.countryTroops(attackerId);
    if (attackerArmy < 1) return false;
    if (this.hasAttackInTransit(attackerId, targetId)) return false;
    const send = Math.floor(attackerArmy * clampAttackFraction(fraction));
    const defenderArmy = this.countryTroops(targetId);
    const landOrigin = this.armyCenter(attackerId);
    if (landOrigin < 0) return false;
    const coastalTargets = [];
    for (let c = 0; c < N; c++) {
      if (this.owner[c] !== targetId) continue;
      if (this.isCoastal(c)) coastalTargets.push(c);
    }

    let best = null;
    const consider = (src, tgt, bySea = false) => {
      if (!this.canPlayerAttack(src, tgt)) return;
      bySea = bySea && !neighbours(src).includes(tgt);
      const damage = Math.min(defenderArmy, Math.floor(send * R.ATTACK_DAMAGE_MULTIPLIER));
      const isCapital = this.isCapitalOf(tgt, targetId);
      const takesCapital = isCapital && damage > this.troops[tgt]
        && damage >= defenderArmy * R.CAPITAL_CAPTURE_FRACTION;
      const wins = damage >= defenderArmy || takesCapital || (!isCapital
        && damage >= this.troops[tgt] + defenderArmy * R.FRONT_DEFENSE_FRACTION);
      const route = this.travelRoute(src, tgt, bySea, attackerId, landOrigin);
      if (!route) return;
      const score = (this.isCapitalOf(tgt, targetId) ? 1000000 : 0) + (wins ? 100000 : 0) - route.duration * 100;
      if (!best || score > best.score) best = { src, tgt, bySea, route, score };
    };

    for (let src = 0; src < N; src++) {
      if (this.owner[src] !== attackerId) continue;
      for (const tgt of neighbours(src)) {
        if (this.owner[tgt] === targetId) consider(src, tgt);
      }
      if (this.S.stage >= R.INVASION_STAGE && this.isCoastal(src)) {
        for (const tgt of coastalTargets) consider(src, tgt, true);
      }
    }
    if (!best) return false;
    return this.launchAttack(best.src, best.tgt, fraction, best.bySea);
  }

  botAct(fac) {
    const preferName = this.S.stage === 4 && fac === "allied" ? "Germany" : null;
    const minTroops = R.BOT_MIN_TROOPS[fac] ?? 6;
    const pairs = [], seaPairs = [];
    const countryArmies = new Float64Array(NAMES.length);
    for (let c = 0; c < N; c++) countryArmies[this.owner[c]] += this.troops[c];
    const sourceCoasts = [], targetCoasts = [];
    for (let c = 0; c < N; c++) {
      const sourceName = this.nameOf(c);
      if (this.factionOf(c) !== fac || countryArmies[this.owner[c]] < minTroops
        || sourceName === "Empire of Japan" && !this.S.japanHostile) continue;
      if (this.isCoastal(c)) sourceCoasts.push(c);
      for (const n of neighbours(c)) {
        const targetName = this.nameOf(n);
        if (!this.isCountryEnemy(sourceName, targetName)) continue;
        const fn = this.factionOf(n);
        const preferred = preferName && targetName === preferName;
        const retaliation = sourceName === this.S.playerTarget && fn === "china";
        pairs.push([c, n, preferred ? 1 : 0, retaliation ? 1 : 0, false]);
      }
    }
    const canInvade = fac === "axis" || fac === "allied" && this.S.stage >= 4
      || fac === "usa" && this.S.stage >= 6 || fac === "soviet" && (this.S.stage === 5 || this.S.betrayed);
    if (canInvade && sourceCoasts.length) {
      const sourceNames = [...new Set(sourceCoasts.map((c) => this.nameOf(c)))];
      for (let c = 0; c < N; c++) {
        if (this.isCoastal(c) && sourceNames.some((name) => this.isCountryEnemy(name, this.nameOf(c)))) targetCoasts.push(c);
      }
      const activeSourceNames = new Set(sourceNames.filter((name) =>
        targetCoasts.some((tgt) => this.isCountryEnemy(name, this.nameOf(tgt)))));
      const activeSourceCoasts = sourceCoasts.filter((src) => activeSourceNames.has(this.nameOf(src)));
      for (let i = 0; i < 8 && targetCoasts.length; i++) {
        if (!activeSourceCoasts.length) break;
        const src = activeSourceCoasts[Math.floor(Math.random() * activeSourceCoasts.length)];
        const eligibleTargets = targetCoasts.filter((tgt) => this.isCountryEnemy(this.nameOf(src), this.nameOf(tgt)));
        if (!eligibleTargets.length) continue;
        const tgt = eligibleTargets[Math.floor(Math.random() * eligibleTargets.length)];
        const sourceName = this.nameOf(src), targetName = this.nameOf(tgt);
        const retaliation = sourceName === this.S.playerTarget && this.factionOf(tgt) === "china";
        seaPairs.push([src, tgt, Number(targetName === preferName), Number(retaliation), true]);
      }
    }
    pairs.push(...seaPairs);
    if (pairs.length === 0) return;
    const retaliate = this.S.playerTarget && R.FACTION[this.S.playerTarget] === fac
      ? pairs.filter((p) => p[3])
      : [];
    const best = retaliate.length
      ? retaliate
      : pairs.some((p) => p[2]) ? pairs.filter((p) => p[2]) : pairs;
    const [s, t, , , bySea] = best[Math.floor(Math.random() * best.length)];
    const fraction = fac === "soviet" && this.S.betrayed
      ? R.BETRAYAL_ATTACK_FRACTION : R.BOT_ATTACK_FRACTION;
    this.launchAttack(s, t, fraction, bySea);
  }

  runBots() {
    const S = this.S;
    for (const fac of Object.keys(R.BOT_INTERVAL)) {
      if (fac === "usa" && S.stage < 4) continue;
      if (fac === "soviet" && S.stage !== 5 && !S.betrayed) continue;
      const due = S.bots[fac] ?? 0;
      if (S.gameSeconds >= due) {
        this.botAct(fac);
        const interval = fac === "soviet" && S.betrayed
          ? R.BETRAYAL_ATTACK_INTERVAL : R.BOT_INTERVAL[fac];
        S.bots[fac] = S.gameSeconds + interval * (0.8 + Math.random() * 0.4);
      }
    }
  }

  /* ---------- time and stage flow ---------- */

  step(dt) {
    for (let i = this.combatEffects.length - 1; i >= 0; i--) {
      this.combatEffects[i].age += dt;
      if (this.combatEffects[i].age >= (this.combatEffects[i].duration || 0.65)) this.combatEffects.splice(i, 1);
    }
    if (!this.running) return;
    const S = this.S;
    const gained = dt * S.speed * R.DAYS_PER_SECOND;
    S.gameSeconds += gained;
    S.regenAcc += gained;
    while (S.regenAcc >= 1) { S.regenAcc -= 1; this.regen(); }
    this.advanceAttacks(gained);
    if (S.playerTarget) {
      S.playerAttackAcc += gained;
      while (S.playerAttackAcc >= R.PLAYER_ATTACK_INTERVAL && S.playerTarget) {
        S.playerAttackAcc -= R.PLAYER_ATTACK_INTERVAL;
        this.runPlayerAttack(S.playerAttackFraction);
      }
    }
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
      return this.failGame("Campaign deadline reached before the USSR fell.");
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
  activateEuropeanFront() {
    for (let c = 0; c < N; c++) {
      const name = this.nameOf(c);
      if (!R.EUROPE_TARGETS.includes(name) || R.FACTION[name]) continue;
      this.troops[c] = Math.max(this.troops[c], this.capFor(c) / 2);
    }
    this.log("The USSR has joined China on the European front. European states are mobilizing.");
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
    if (i === 5) this.activateEuropeanFront();
    if (i === LAST) {
      S.betrayed = true;
      S.bots.soviet = S.gameSeconds + R.BETRAYAL_ATTACK_DELAY;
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
    this.S.declineUntil = this.S.gameSeconds + R.DECLINE_DAYS;
    this.log("You declined the USSR. No attacks on the USSR for 60 seconds at 1x.");
  }
  declineActive() { return this.S.gameSeconds < this.S.declineUntil; }
}

export function fmtTime(seconds) {
  const s = Math.max(0, Math.floor(seconds));
  return String(Math.floor(s / 60)).padStart(2, "0") + ":" + String(s % 60).padStart(2, "0");
}
