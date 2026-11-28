// Headless check of the province rules: setup, Japan gate, and a full campaign run with a greedy China policy.
import { PROVINCES } from "../js/provinces.js";
import * as G from "../js/game.js";
import { STAGES } from "../js/content.js";
import * as R from "../js/rules.js";
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exitCode = 1; } else console.log("ok:", m); };

const g = G.Game.create();
assert(g.P === PROVINCES.provNation.length, "province table matches the generated file");
assert(STAGES.length === 8, "8 stages");
assert(g.S.stage === 0, "starts at stage 0");
assert(g.S.japanHostile === false, "Japan not hostile at start");


// Full run: China starts strong, greedy attacks, dialogue skipped, stages completed when their objective is met.
const g2 = G.Game.create();
if (!process.env.REAL) for (let p = 1; p < g2.P; p++) if (g2.factionOfProv(p) === "china") g2.pTroops[p] = 300;
g2.syncAll();
let steps = 0;
const cap = 40000;
const seen = new Set();
while (!g2.ended && steps < cap) {
  steps++;
  if (g2.vn) { g2.vnSkip(); continue; }
  if (g2.queue.length) { g2.openNext(); continue; }
  if (g2.S.stage === 2 && g2.canDecide()) g2.accept();
  if (g2.S.introDone && !g2.S.outroQueued && g2.objectiveMet(g2.S.stage)) { g2.completeStage(); continue; }
  // Attack: any hostile pair from a China stack that can win, weakest defence first (land or naval).
  let best = null, bd = Infinity;
  for (let p = 1; p < g2.P; p++) {
    if (g2.factionOfProv(p) !== "china" || g2.pTroops[p] < 2) continue;
    for (let q = 1; q < g2.P; q++) {
      if (q === p || !g2.canProvAttack(p, q)) continue;
      if (Math.floor(g2.pTroops[p] * R.ATTACK_FRACTION) <= g2.pTroops[q]) continue;
      if (g2.pTroops[q] < bd) { bd = g2.pTroops[q]; best = [p, q]; }
    }
  }
  if (!best) {
    // Nothing wins outright: wear a defender down with a full stack (failed attacks still cost it troops).
    for (let p = 1; p < g2.P; p++) {
      if (g2.factionOfProv(p) !== "china" || g2.pTroops[p] < g2.capForProv(p) - 1) continue;
      for (let q = 1; q < g2.P; q++) if (q !== p && g2.canProvAttack(p, q)) { best = [p, q]; break; }
      if (best) break;
    }
  }
  if (best) g2.attackProv(best[0], best[1]);
  g2.step(1); // one game day: regrowth, bots, scripted events, end checks
  if (g2.vn) continue;
  if (g2.S.stage !== undefined) seen.add(g2.S.stage);
}
console.log("days:", Math.round(g2.S.gameSeconds), "min at 1x:", (g2.S.gameSeconds/60).toFixed(1));
console.log("stages seen:", [...seen].sort().join(","), "steps:", steps, "over:", g2.S.over);
assert(g2.S.victory, `campaign reaches victory (steps ${steps}, stage ${g2.S.stage}, over=${g2.S.over})`);

// Japan only fights after China provokes it: with no player attacks, bots run for a long time and Japan never strikes.
{
  const gj = G.Game.create([], "normal");
  gj.S.stage = 1; gj.S.introDone = true; gj.queue = []; gj.vn = null;
  const jp = G.NAMES.indexOf("Empire of Japan");
  const before = [...gj.pOwner];
  let jpAttacks = 0;
  for (let i = 0; i < 3000; i++) {
    gj.step(1);
    if (gj.vn) gj.vnSkip();
  }
  for (let p = 1; p < gj.P; p++) if (gj.pOwner[p] !== before[p] && before[p] === jp) jpAttacks++;
  assert(!gj.S.japanHostile, "Japan never provoked on its own (bots only, 3000 days)");
  assert(jpAttacks === 0, "Japan lost no provinces, so it did not start the fight");
  // Every Japanese province that changed hands must have been taken by China-side owners, never the reverse.
  let japanGained = 0;
  for (let p = 1; p < gj.P; p++) if (gj.pOwner[p] === jp && before[p] !== jp) japanGained++;
  assert(japanGained === 0, "Japan did not take any province from China");
}
