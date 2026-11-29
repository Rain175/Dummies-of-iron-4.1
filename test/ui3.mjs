// Collapsible HUD panels: each panel's header button hides and shows its body.
import { createRequire } from "module";
const { chromium } = createRequire(import.meta.url)("playwright");
const base = "http://127.0.0.1:8765/build/local.html";
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log(c ? "ok  " : "FAIL", m); };
const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
const page = await browser.newPage({ viewport: { width: 1100, height: 900 } });
await page.goto(base, { waitUntil: "domcontentloaded" });
await page.waitForFunction(() => window.__dummies);
await page.evaluate(() => localStorage.clear());
await page.reload({ waitUntil: "domcontentloaded" });
await page.waitForFunction(() => window.__dummies);
await page.waitForTimeout(300);
for (const id of ["stats", "objective-panel", "side-panel"]) {
  const body = () => page.evaluate((i) => {
    const b = document.querySelector(`#${i} > .panel-b`); return b ? getComputedStyle(b).display : "none-missing";
  }, id);
  const btn = () => page.locator(`#${id} [data-act="collapse"]`);
  ok(await btn().count() === 1, `${id} has a collapse button`);
  ok(await body() !== "none", `${id} body visible at start`);
  await page.evaluate((i) => document.querySelector(`#${i} [data-act="collapse"]`).click(), id);
  ok((await body()) === "none", `${id} body hides after collapse`);
  ok((await page.evaluate((i) => document.querySelector(`#${i} [data-act="collapse"]`).getAttribute("aria-expanded"), id)) === "false", `${id} aria-expanded false`);
  await page.waitForTimeout(1100); // let the panel re-render; collapse must survive it
  ok((await body()) === "none", `${id} stays collapsed after a re-render`);
  await page.evaluate((i) => document.querySelector(`#${i} [data-act="collapse"]`).click(), id);
  ok((await body()) !== "none", `${id} expands again`);
}
await browser.close();
console.log(fails ? `${fails} FAILED` : "ALL PASSED");
process.exitCode = fails ? 1 : 0;
