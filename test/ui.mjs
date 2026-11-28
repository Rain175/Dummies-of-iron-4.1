import { createRequire } from "module";
const { chromium } = createRequire(import.meta.url)("playwright");
const base = "http://127.0.0.1:8765/build/local.html";
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log(c ? "ok  " : "FAIL", m); };
const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
const page = await browser.newPage({ viewport: { width: 1100, height: 900 } });
const errors = [];
page.on("pageerror", (e) => errors.push("pageerror: " + e.message));
page.on("console", (m) => { if (m.type() === "error" && !/fonts\.g|googleapis|ERR_/.test(m.text())) errors.push("console: " + m.text()); });
await page.goto(base, { waitUntil: "domcontentloaded" });
await page.waitForFunction(() => window.__dummies && window.__dummies.game);
await page.evaluate(() => localStorage.clear());
await page.reload({ waitUntil: "domcontentloaded" });
await page.waitForFunction(() => window.__dummies && window.__dummies.game);

ok(await page.isVisible("#vn"), "opening dialogue is visible on start");
await page.click(".vn-skip");
await page.waitForTimeout(200);
ok(await page.evaluate(() => !__dummies.game.vn), "skip closes the intro");
ok((await page.textContent("#objective-panel .objective")).includes("Defeat the warlords"), "objective shows stage 1");
ok(await page.evaluate(() => localStorage.getItem("dummies-of-iron-4-save-v4") !== null), "progress saved to localStorage");

// zoom controls
const s0 = await page.evaluate(() => __dummies.ui.r.s);
await page.click("[data-act=zoom-in]");
const s1 = await page.evaluate(() => __dummies.ui.r.s);
ok(s1 > s0, `zoom in increases scale (${s0.toFixed(2)} -> ${s1.toFixed(2)})`);
await page.click("[data-act=fit]");
ok(await page.evaluate(() => Math.abs(__dummies.ui.r.s - __dummies.ui.r.minS) < 1e-6), "fit resets zoom");

// speed and clock
await page.click("[data-act=speed][data-v='4']");
const t0 = await page.evaluate(() => __dummies.game.S.gameSeconds);
await page.waitForTimeout(2000);
const t1 = await page.evaluate(() => __dummies.game.S.gameSeconds);
ok(t1 - t0 > 4, `4x speed advances game time (${(t1 - t0).toFixed(1)} days in 2 s)`);
await page.click("[data-act=pause]");
ok(await page.evaluate(() => __dummies.game.S.paused), "pause button pauses");
await page.click("[data-act=pause]");
await page.click("[data-act=speed][data-v='1']");

// real click attack: select a China province next to a warlord, then click the warlord
const target = await page.evaluate(() => {
  const g = __dummies.game, W = __dummies.W, H = __dummies.H, N = __dummies.N, ui = __dummies.ui, R = ui.r;
  const cv = ui.canvas;
  // Centre the view on a cell at a zoom where neighbours are easy to hit, then check the click would land on the map.
  const hit = (c) => {
    const rect = cv.getBoundingClientRect();
    const x = rect.left + R.ox + ((c % W) + 0.5) * R.s, y = rect.top + R.oy + (Math.floor(c / W) + 0.5) * R.s;
    return document.elementFromPoint(x, y) === cv;
  };
  const centre = (c) => {
    R.s = Math.max(R.minS, 16);
    R.ox = cv.clientWidth / 2 - ((c % W) + 0.5) * R.s;
    R.oy = cv.clientHeight / 2 - (Math.floor(c / W) + 0.5) * R.s;
    R.clamp();
  };
  for (let c = 0; c < N; c++) {
    if (g.factionOf(c) !== "china" || g.troops[c] < 2) continue;
    for (const n of [c - 1, c + 1, c - W, c + W]) {
      if (!(n >= 0 && n < N && g.factionOf(n) === "warlord")) continue;
      centre(c);
      if (hit(c) && hit(n)) return { c, n };
    }
  }
  return null;
});
ok(target !== null, "found a China province next to a warlord");
if (target) {
  const pos = await page.evaluate(({ c }) => {
    const r = __dummies.ui.canvas.getBoundingClientRect(), R = __dummies.ui.r;
    return { x: r.left + R.ox + ((c % __dummies.W) + 0.5) * R.s, y: r.top + R.oy + (Math.floor(c / __dummies.W) + 0.5) * R.s };
  }, target);
  const before = await page.evaluate((n) => ({ o: __dummies.game.owner[n], t: __dummies.game.troops[n] }), target.n);
  await page.mouse.click(pos.x, pos.y);
  const sel = await page.evaluate(() => __dummies.ui.sel);
  ok(sel === target.c, "clicking your province selects it");
  const npos = await page.evaluate(({ n }) => {
    const r = __dummies.ui.canvas.getBoundingClientRect(), R = __dummies.ui.r;
    return { x: r.left + R.ox + ((n % __dummies.W) + 0.5) * R.s, y: r.top + R.oy + (Math.floor(n / __dummies.W) + 0.5) * R.s };
  }, target);
  await page.mouse.click(npos.x, npos.y);
  const launched = await page.evaluate(() => __dummies.game.S.pending.length);
  ok(launched > 0, "clicking the enemy sends troops on the march");
  await page.evaluate(() => { for (let i = 0; i < 8; i++) __dummies.game.step(1); });
  const after = await page.evaluate((n) => ({ o: __dummies.game.owner[n], t: __dummies.game.troops[n] }), target.n);
  ok(after.o !== before.o || after.t !== before.t, `clicking the enemy attacks it (owner ${before.o} -> ${after.o}, troops ${before.t} -> ${after.t})`);
}

// hover text and attack preview
await page.evaluate(() => { __dummies.ui.sel = -1; });
ok((await page.textContent("#hover")).length > 0, "hover panel has text");

// keyboard: help opens and Esc closes; zoom key
await page.keyboard.press("h");
ok(await page.isVisible("#help"), "H opens help");
await page.keyboard.press("Escape");
ok(!(await page.isVisible("#help")), "Esc closes help");

// Fast-forward through the campaign in the page with the same policy, UI kept live
const result = await page.evaluate(async () => {
  const { game } = __dummies;
  const N = __dummies.N;
  let guard = 0; const marks = {};
  const { ui } = __dummies;
  const P = game.P, prov = game.prov;
  // Province pairs (land and naval) the player can use, rebuilt each turn.
  const hostilePairs = () => {
    const out = [];
    for (let p = 1; p < P; p++) {
      if (game.factionOfProv(p) !== "china" || game.pTroops[p] < 2) continue;
      for (let q = 1; q < P; q++) if (q !== p && game.canProvAttack(p, q)) out.push([p, q]);
    }
    return out;
  };
  while (!game.ended && guard++ < 60000) {
    while (game.vn) game.vnSkip();
    if (game.S.stage === 2 && game.canDecide()) game.accept();
    // Attack only when the send wins; if none does, wear a defender down with a full stack.
    let best = null, bd = Infinity;
    for (const [p, q] of hostilePairs()) {
      if (Math.floor(game.pTroops[p] * __dummies.R.ATTACK_FRACTION) <= game.pTroops[q]) continue;
      if (game.pTroops[q] < bd) { bd = game.pTroops[q]; best = [p, q]; }
    }
    if (!best) for (let p = 1; p < P && !best; p++) {
      if (game.factionOfProv(p) !== "china" || game.pTroops[p] < game.capForProv(p) - 1) continue;
      for (let q = 1; q < P; q++) if (q !== p && game.canProvAttack(p, q)) { best = [p, q]; break; }
    }
    if (best) game.attackProv(best[0], best[1]);
    void prov;
    game.step(0.25);
    if (guard % 20 === 0) ui.frame();
    marks[game.S.stage] ??= Math.round(game.S.gameSeconds);
  }
  return { victory: game.S.victory, over: game.S.over, days: Math.round(game.S.gameSeconds), marks, letters: game.S.letters.length, dbg: { paused: game.S.paused, pending: game.S.pending.length, vn: !!game.vn, queue: game.queue.length, speed: game.S.speed, stage: game.S.stage, chinaTroops: [...Array(game.P).keys()].filter(p=>p&&game.factionOfProv(p)==='china').reduce((a,p)=>a+Math.round(game.pTroops[p]),0) } };
});
console.log("campaign:", JSON.stringify(result));
ok(result.victory, "campaign reaches victory through the UI");
await page.waitForTimeout(300);
ok(await page.isVisible("#end"), "end overlay shows after victory");
ok((await page.textContent("#end-title")) === "Victory", "end title says Victory");
ok(await page.isVisible("#tab-gallery"), "gallery tab is visible");
await page.click("[data-act=dismiss-end]");
await page.click("[data-act=tab][data-v=gallery]");
ok((await page.locator(".letter-card").count()) === 8, "all eight letters in the gallery");
await page.click(".letter-card >> nth=0");
ok(await page.isVisible("#letter"), "letter reader opens from the gallery");
await page.keyboard.press("Escape");
ok(!(await page.isVisible("#letter")), "Esc closes the letter reader");

// screenshots: desktop and phone
await page.reload({ waitUntil: "domcontentloaded" });
await page.waitForTimeout(500);
await page.evaluate(() => { document.getElementById("end").hidden = true; });
await page.screenshot({ path: "/tmp/claude-0/shot-desktop.png", fullPage: true });
const phone = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
await phone.goto(base, { waitUntil: "domcontentloaded" });
await phone.waitForFunction(() => window.__dummies && window.__dummies.game);
await phone.waitForTimeout(300);
const overflow = await phone.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
ok(overflow <= 0, `no horizontal scroll at 390px (overflow ${overflow})`);
await phone.screenshot({ path: "/tmp/claude-0/shot-phone.png", fullPage: true });

console.log("errors:", errors.length ? errors : "none");
console.log(fails ? `${fails} FAILED` : "ALL PASSED");
await browser.close();
