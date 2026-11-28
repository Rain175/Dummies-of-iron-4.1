import { createRequire } from "module";
const { chromium } = createRequire(import.meta.url)("playwright");
const base = "http://127.0.0.1:8765/build/local.html";
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log(c ? "ok  " : "FAIL", m); };
const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
const page = await browser.newPage({ viewport: { width: 1100, height: 900 } });
const errors = []; page.on("pageerror", (e) => errors.push(e.message));
await page.goto(base, { waitUntil: "domcontentloaded" });
await page.waitForFunction(() => window.__dummies);
await page.evaluate(() => localStorage.clear());
await page.reload({ waitUntil: "domcontentloaded" });
await page.waitForFunction(() => window.__dummies);

// Jump to stage 3 (index 2) through the real game API, then use the buttons.
await page.evaluate(() => { const g = __dummies.game; while (g.vn) g.vnSkip(); g.S.stage = 2; g.S.introDone = true; g.S.gameSeconds = 300; g.S.stageStart = 300; g.S.postWar = true; g.S.postWarShown = true; g.S.paused = false; __dummies.ui.frame(); });
await page.waitForTimeout(200);
ok(await page.isEnabled("[data-act=decline]"), "decline button enabled in stage 3");
await page.click("[data-act=decline]");
const blocked = await page.evaluate(() => __dummies.game.declineActive());
ok(blocked, "decline starts the 60 s no-attack window");
ok((await page.textContent("[data-live=decline]")).includes("no attacks on USSR"), "decline button shows the countdown");
await page.click("[data-act=accept]");
await page.waitForTimeout(200);
ok(await page.isVisible("#vn"), "accepting opens the stage outro");
for (let k = 0; k < 6 && await page.isVisible("#vn"); k++) { await page.click(".vn-skip"); await page.waitForTimeout(120); }
ok(await page.evaluate(() => __dummies.game.S.allianceAccepted && __dummies.game.S.stage === 3), "accept completes stage 3 and moves to stage 4");

// Settings: colour-blind palette and numbers toggle persist
await page.click("[data-act=open][data-v=settings]");
await page.check("[data-setting=colourBlind]");
ok(await page.evaluate(() => document.body.classList.contains("cb") && __dummies.ui.r.palette === "colorblind"), "colour-blind toggle switches palette");
ok(await page.evaluate(() => JSON.parse(localStorage.getItem("dummies-of-iron-4-settings-v1")).colourBlind === true), "settings persist");
await page.keyboard.press("Escape");
ok(!(await page.isVisible("#settings")), "Esc closes settings");

// Save export, then import a modified save
await page.click("[data-act=open][data-v=save]");
await page.click("[data-act=export]");
const text = await page.inputValue("#save-text");
ok(text.startsWith("{") && text.includes('"ownerRuns"'), "export writes the save JSON into the box");
await page.fill("#save-text", "not json");
await page.click("[data-act=import]");
ok((await page.textContent("#save-msg")).includes("not a valid save"), "bad save text is rejected with a message");
const before = await page.evaluate(() => __dummies.game.S.stage);
await page.fill("#save-text", text);
await page.evaluate(() => { __dummies.game.S.stage = 0; });
await page.click("[data-act=import]");
await page.waitForTimeout(150);
ok(await page.evaluate(() => __dummies.game.S.stage) === before, "import restores the exported stage");

// Reset needs two clicks (no confirm() in the viewer)
await page.click("[data-act=open][data-v=help]");
await page.keyboard.press("Escape");
ok(errors.length === 0, "no page errors: " + (errors.join(" | ") || "none"));
console.log(fails ? `${fails} FAILED` : "ALL PASSED");
await browser.close();
