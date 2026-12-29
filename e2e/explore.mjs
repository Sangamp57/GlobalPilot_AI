import { chromium } from "playwright";
import fs from "node:fs";

const BASE = process.env.E2E_BASE_URL || "http://localhost:3000";
const OUT = "e2e/.explore";
fs.mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ channel: "chrome", headless: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();
const errors = [];
page.on("console", (m) => { if (m.type() === "error") errors.push(m.text().slice(0, 200)); });
page.on("pageerror", (e) => errors.push("PAGEERROR " + String(e).slice(0, 200)));

for (const route of ["/", "/login", "/register", "/dashboard", "/products", "/markets", "/forecast", "/profitability", "/marketing", "/assistant"]) {
  errors.length = 0;
  await page.goto(BASE + route, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(4500);
  const name = route === "/" ? "landing" : route.slice(1);
  await page.screenshot({ path: `${OUT}/${name}.png`, fullPage: false });
  const text = (await page.locator("body").innerText()).replace(/\s+/g, " ").slice(0, 420);
  console.log(`\n=== ${route} | title=${await page.title()} | errors=${errors.length}`);
  if (errors.length) console.log("  ERR:", errors.slice(0, 3).join(" || "));
  console.log("  TEXT:", text);
  const buttons = await page.locator("button:visible").allInnerTexts();
  console.log("  BUTTONS:", [...new Set(buttons.map((b) => b.trim().replace(/\s+/g, " ")).filter(Boolean))].slice(0, 22).join(" | "));
}
await browser.close();
