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
ok(await page.evaluate(() => localStorage.getItem("dummies-of-iron-4-save-v3") !== null), "progress saved to localStorage");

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
  const g = __dummies.game, W = __dummies.W, N = __dummies.N;
  for (let c = 0; c < N; c++) {
    if (g.factionOf(c) !== "china" || g.troops[c] < 2) continue;
    for (const n of [c - 1, c + 1, c - W, c + W]) if (n >= 0 && n < N && g.factionOf(n) === "warlord") return { c, n };
  }
  return null;
});
ok(target !== null, "found a China province next to a warlord");
if (target) {
  const pos = await page.evaluate(({ c }) => {
    const r = __dummies.ui.canvas.getBoundingClientRect(), R = __dummies.ui.r;
    return { x: r.left + R.ox + ((c % __dummies.W) + 0.5) * R.s, y: r.top + R.oy + (Math.floor(c / __dummies.W) + 0.5) * R.s };
  }, target);
  const before = await page.evaluate((n) => __dummies.game.troops[n], target.n);
  await page.mouse.click(pos.x, pos.y);
  const sel = await page.evaluate(() => __dummies.ui.sel);
  ok(sel === target.c, "clicking your province selects it");
  const npos = await page.evaluate(({ n }) => {
    const r = __dummies.ui.canvas.getBoundingClientRect(), R = __dummies.ui.r;
    return { x: r.left + R.ox + ((n % __dummies.W) + 0.5) * R.s, y: r.top + R.oy + (Math.floor(n / __dummies.W) + 0.5) * R.s };
  }, target);
  await page.mouse.click(npos.x, npos.y);
  const after = await page.evaluate((n) => __dummies.game.troops[n], target.n);
  ok(after !== before, `clicking the enemy attacks it (${before.toFixed(1)} -> ${after.toFixed(1)})`);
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
  const N = __dummies.N, W = __dummies.W;
  const nb = (c) => [c - W, c + W, c - 1, c + 1].filter((n) => n >= 0 && n < N);
  let guard = 0; const marks = {};
  const { ui } = __dummies;
  while (!game.ended && guard++ < 60000) {
    while (game.vn) game.vnSkip();
    if (game.S.stage === 2 && game.canDecide()) game.accept();
    let done = false;
    for (let c = 0; c < N && !done; c++) {
      if (game.factionOf(c) !== "china" || game.troops[c] < 2) continue;
      for (const n of [...nb(c), ...Object.values(game.capCell)]) if (game.canPlayerAttack(c, n) && game.attackPreview(c, n).win) { game.attack(c, n); done = true; break; }
    }
    for (let c = 0; c < N && !done; c++) {
      if (game.factionOf(c) !== "china" || game.troops[c] < 4) continue;
      const touches = nb(c).some((n) => game.factionOf(n) && game.isEnemy("china", game.factionOf(n)));
      if (touches || (game.S.stage >= 3 && game.isCoastal(c))) continue;
      for (const d of nb(c)) {
        if (!game.canMove(c, d)) continue;
        const frontier = nb(d).some((n) => game.factionOf(n) && game.isEnemy("china", game.factionOf(n)));
        if (frontier) { game.moveTroops(c, d); done = true; break; }
      }
    }
    game.step(0.25);
    if (guard % 20 === 0) ui.frame();
    marks[game.S.stage] ??= Math.round(game.S.gameSeconds);
  }
  return { victory: game.S.victory, over: game.S.over, days: Math.round(game.S.gameSeconds), marks, letters: game.S.letters.length };
});
console.log("campaign:", JSON.stringify(result));
ok(result.victory, "campaign reaches victory through the UI");
await page.waitForTimeout(300);
ok(await page.isVisible("#end"), "end overlay shows after victory");
ok((await page.textContent("#end-title")) === "Victory", "end title says Victory");
ok(await page.isVisible("#tab-gallery"), "gallery tab is visible");
await page.click("[data-act=dismiss-end]");
await page.click("[data-act=tab][data-v=gallery]");
ok((await page.locator(".letter-card").count()) === 7, "all seven letters in the gallery");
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
