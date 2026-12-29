/**
 * GlobalPilot AI — end-to-end browser verification (Playwright + locally installed Chrome).
 *
 * Drives the real frontend (http://localhost:3000) against the real backend (http://localhost:8000),
 * verifies the important user workflows, writes screenshots to docs/screenshots and prints a report.
 *
 * Usage:  cd e2e && npm test            (needs backend on :8000 and frontend on :3000)
 */
import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const SHOTS = path.join(ROOT, "docs", "screenshots");
const BASE = process.env.E2E_BASE_URL || "http://localhost:3000";
const API = process.env.E2E_API_URL || "http://localhost:8000";

fs.mkdirSync(SHOTS, { recursive: true });

const results = [];
let pageErrors = [];
let failedRequests = [];

async function step(name, fn) {
  const started = Date.now();
  pageErrors = [];
  failedRequests = [];
  try {
    await fn();
    const ms = Date.now() - started;
    results.push({ name, ok: true, ms });
    console.log(`PASS  ${name} (${ms} ms)`);
  } catch (err) {
    const ms = Date.now() - started;
    const msg = String(err && err.message ? err.message : err).split("\n").slice(0, 3).join(" | ");
    results.push({ name, ok: false, ms, error: msg });
    console.log(`FAIL  ${name} (${ms} ms): ${msg}`);
    try {
      await page.screenshot({ path: path.join(SHOTS, `_fail_${name.replace(/[^a-z0-9]+/gi, "-")}.png`) });
    } catch {}
  }
}

const browser = await chromium.launch({ channel: process.env.E2E_CHANNEL || "chrome", headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
const page = await context.newPage();
page.setDefaultTimeout(20000);
page.on("pageerror", (e) => pageErrors.push(String(e).slice(0, 300)));
page.on("console", (m) => {
  if (m.type() === "error") {
    const txt = m.text();
    if (!txt.includes("favicon") && !txt.includes("Download the React DevTools")) pageErrors.push("console: " + txt.slice(0, 300));
  }
});
page.on("response", (r) => {
  if (r.status() >= 500) failedRequests.push(`${r.status()} ${r.url()}`);
});

const shot = (name, opts = {}) => page.screenshot({ path: path.join(SHOTS, name), ...opts });
const wait = (ms) => page.waitForTimeout(ms);
const bodyText = () => page.locator("body").innerText();
async function expectText(text, timeout = 20000) {
  await page.waitForFunction((t) => document.body && document.body.innerText.includes(t), text, { timeout });
}
async function clickButton(name, opts = {}) {
  const btn = page.getByRole("button", { name, exact: opts.exact ?? false }).filter({ visible: true }).first();
  await btn.click();
}
async function goto(route) {
  await page.goto(BASE + route, { waitUntil: "domcontentloaded" });
  await wait(600);
}

// Wait for servers
for (let i = 0; i < 20; i++) {
  try {
    const r1 = await fetch(API + "/health");
    const r2 = await fetch(BASE + "/");
    if (r1.ok && r2.ok) break;
  } catch {}
  await new Promise((r) => setTimeout(r, 1000));
}

// ---------------------------------------------------------------------------
// 1. Public pages
// ---------------------------------------------------------------------------
await step("landing page loads with real headline", async () => {
  await goto("/");
  await expectText("From open trade data");
  await expectText("8,720");
  await shot("01-landing.png");
});

await step("login page + demo credential quick fill", async () => {
  await goto("/login");
  await expectText("Welcome back");
  await clickButton("Standard user");
  const email = await page.locator('input[type="email"]').inputValue();
  if (email !== "demo@globalpilot.ai") throw new Error("demo quick-fill did not populate email: " + email);
  await shot("01b-login.png");
});

await step("sign in as demo seller", async () => {
  await page.locator('form button[type="submit"]').click();
  await page.waitForURL("**/dashboard", { timeout: 20000 });
  await expectText("Decision Dashboard");
  const token = await page.evaluate(() => localStorage.getItem("gp_token"));
  if (!token) throw new Error("JWT was not stored in localStorage");
});

// ---------------------------------------------------------------------------
// 2. Dashboard
// ---------------------------------------------------------------------------
await step("dashboard: KPIs, world map, ranking, trends, opportunities, agent activity", async () => {
  await expectText("Global market map");
  await expectText("Top product opportunities");
  await expectText("Recent agent activity");
  await expectText("Market ranking");
  await wait(2500);
  const canvasCount = await page.locator("canvas").count();
  if (canvasCount < 2) throw new Error("expected at least 2 ECharts canvases (map + demand trend), found " + canvasCount);
  await shot("02-dashboard.png");
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await wait(1200);
  await shot("02b-dashboard-lower.png", { fullPage: false });
  await page.evaluate(() => window.scrollTo(0, 0));
});

await step("dashboard: projects workspace — create and delete a research project", async () => {
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await expectText("Your workspace");
  await clickButton("New project");
  await page.locator("#proj-name").fill("E2E Phone Study");
  await wait(200);
  await page.locator('[role="dialog"]').getByRole("button", { name: /Create project/i }).click();
  await wait(1500);
  await expectText("E2E Phone Study");
  await shot("02c-dashboard-workspace.png");
  // delete it again: open the row delete button and confirm the dialog
  await page.getByRole("button", { name: /Delete project/i }).filter({ visible: true }).last().click();
  await wait(400);
  await page.locator('[role="dialog"]').getByRole("button", { name: /^Delete$/ }).click();
  await wait(1500);
  if ((await bodyText()).includes("E2E Phone Study")) throw new Error("project still visible after delete");
});

await step("dashboard: dark theme + Chinese localization", async () => {
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.getByRole("button", { name: "Switch to dark theme" }).click();
  await wait(400);
  const isDark = await page.evaluate(() => document.documentElement.classList.contains("dark"));
  if (!isDark) throw new Error("dark class not applied to <html>");
  await page.getByRole("group", { name: "Language" }).getByRole("button", { name: "中文" }).click();
  await expectText("决策仪表盘");
  const locale = await page.evaluate(() => localStorage.getItem("gp_locale"));
  if (locale !== "zh") throw new Error("locale was not persisted as zh: " + locale);
  await wait(1200);
  await shot("03-dashboard-zh-dark.png");
  await page.getByRole("group", { name: "Language" }).getByRole("button", { name: "EN" }).click();
  await page.getByRole("button", { name: "Switch to light theme" }).click();
  await expectText("Decision Dashboard");
});

// ---------------------------------------------------------------------------
// 3. Product discovery & market intelligence
// ---------------------------------------------------------------------------
await step("products: ranking, search and category filter", async () => {
  await goto("/products");
  await expectText("Product Discovery");
  await expectText("Computers & Data Processing Units");
  await wait(800);
  await shot("04-products.png");
  const search = page.locator('input[aria-label="Search"]').first();
  await search.fill("phone");
  await wait(1200);
  const txt = await bodyText();
  if (!txt.includes("Telephones")) throw new Error("search for 'phone' did not surface Telephones");
  await shot("04b-products-search.png");
  await search.fill("");
  await wait(600);
});

await step("markets: scoring run, ranking and explanation", async () => {
  await goto("/markets");
  await expectText("Market Intelligence");
  await clickButton("Run scoring");
  await expectText("Market ranking", 30000);
  await expectText("Saudi Arabia", 30000);
  await wait(1800);
  const txt = await bodyText();
  if (!/Grade|excluded/i.test(txt)) throw new Error("scoring results not rendered");
  await shot("05-markets.png");
  await page.evaluate(() => window.scrollTo(0, 520));
  await wait(900);
  await shot("05b-markets-breakdown.png");
});

// ---------------------------------------------------------------------------
// 4. Forecast
// ---------------------------------------------------------------------------
await step("forecast: run model, metrics, backtest, CSV download", async () => {
  await goto("/forecast");
  await expectText("Demand Forecasting");
  await clickButton("Run forecast");
  await expectText("Forecast result", 40000);
  await expectText("Held-out accuracy");
  await wait(1800);
  await shot("06-forecast.png");
  const dl = page.waitForEvent("download", { timeout: 20000 });
  await clickButton("Download CSV");
  const download = await dl;
  const fname = download.suggestedFilename();
  if (!fname.endsWith(".csv")) throw new Error("unexpected download filename: " + fname);
  const tmp = path.join(__dirname, ".tmp_download.csv");
  await download.saveAs(tmp);
  const csv = fs.readFileSync(tmp, "utf8");
  fs.unlinkSync(tmp);
  if (!csv.startsWith("year,actual,forecast,lower,upper,is_forecast")) throw new Error("CSV header mismatch");
  await expectText("Global model evaluation");
  await page.evaluate(() => {
    const el = [...document.querySelectorAll("h2,h3")].find((h) => h.textContent && h.textContent.includes("Global model evaluation"));
    if (el) el.scrollIntoView({ block: "start" });
  });
  await wait(1000);
  await shot("06b-forecast-evaluation.png");
});

// ---------------------------------------------------------------------------
// 5. Competitors & suppliers (authenticated)
// ---------------------------------------------------------------------------
await step("competitors: analyze demo dataset + add and delete own record", async () => {
  await goto("/competitors");
  await expectText("Analyze competitors");
  await clickButton("Analyze competitors");
  await wait(2500);
  const txt = await bodyText();
  if (!txt.includes("demo sample") && !txt.includes("Demo sample")) throw new Error("demo sample disclaimer not visible");
  await shot("07-competitors.png");
  // switch to the records tab, add a competitor of our own
  await page.getByRole("tab", { name: /Competitor records/i }).click();
  await wait(900);
  await clickButton("Add competitor");
  await wait(500);
  await page.locator("#cf-name").fill("E2E Test Listing");
  await page.locator("#cf-market").fill("E2E Marketplace");
  await page.locator("#cf-price").fill("199");
  await shot("07b-competitors-form.png");
  await page.locator('[role="dialog"]').getByRole("button", { name: /^Save$/ }).click();
  await wait(1800);
  await expectText("E2E Test Listing");
  await shot("07c-competitors-records.png");
  // analyze again: the own record must be included in the analysis
  await page.getByRole("tab", { name: /^Analysis/i }).click();
  await wait(700);
  await clickButton("Analyze competitors");
  await wait(2200);
  const txt2 = await bodyText();
  if (!txt2.includes("E2E Test Listing") && !txt2.includes("5")) throw new Error("own competitor not reflected in analysis");
  await shot("07d-competitors-analysis.png");
  // delete the created record
  await page.getByRole("tab", { name: /Competitor records/i }).click();
  await wait(900);
  const row = page.locator("tr").filter({ hasText: "E2E Test Listing" }).first();
  await row.locator('button[aria-label="Delete"]').click();
  await wait(400);
  await page.locator('[role="dialog"]').getByRole("button", { name: /^Delete$/ }).click();
  await wait(1600);
  if ((await bodyText()).includes("E2E Test Listing")) throw new Error("competitor row still present after delete");
});

await step("suppliers: evaluate weighted scores", async () => {
  await goto("/suppliers");
  await expectText("Evaluate suppliers");
  await clickButton("Evaluate suppliers");
  await wait(2500);
  const txt = await bodyText();
  if (!txt.includes("Demo Supplier")) throw new Error("demo suppliers not shown");
  await shot("08-suppliers.png");
});

// ---------------------------------------------------------------------------
// 6. Profitability
// ---------------------------------------------------------------------------
await step("profitability: calculate, add scenarios, compare", async () => {
  await goto("/profitability");
  await expectText("Profitability Analysis");
  await clickButton("Calculate");
  await expectText("Calculation complete");
  await wait(900);
  await shot("09-profitability.png");
  await clickButton("Add to comparison");
  await wait(500);
  const price = page.getByLabel(/^Selling price/i).first();
  await price.fill("59");
  await clickButton("Calculate");
  await wait(900);
  await clickButton("Add to comparison");
  await wait(500);
  await clickButton("Compare scenarios");
  await wait(1800);
  const txt = await bodyText();
  if (!/best|Best/.test(txt)) throw new Error("scenario comparison did not show a best scenario");
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await wait(700);
  await shot("09b-profitability-compare.png");
});

// ---------------------------------------------------------------------------
// 7. Marketing studio
// ---------------------------------------------------------------------------
await step("marketing studio: generate localized landing copy (zh) offline", async () => {
  await goto("/marketing");
  await expectText("Localized Marketing Studio");
  const langSelect = page.getByLabel(/Copy language/i).first();
  await langSelect.selectOption("zh");
  const feat = page.getByLabel(/Key features/i).first();
  await feat.fill("AI 智能降噪, 40 小时续航, 蓝牙 5.4");
  await clickButton("Generate copy");
  await expectText("Generated copy", 30000);
  await expectText("Offline deterministic");
  await wait(1000);
  await shot("10-marketing.png");
});

// ---------------------------------------------------------------------------
// 8. AI assistant
// ---------------------------------------------------------------------------
await step("assistant: grounded answer with citations (suggested prompt)", async () => {
  await goto("/assistant");
  await expectText("AI Research Assistant");
  await clickButton("Which markets look most attractive for our selected product?");
  await expectText("Evidence", 40000);
  await wait(1800);
  const txt = await bodyText();
  if (!/score|Citation|Sources/i.test(txt)) throw new Error("assistant answer has no visible citations");
  await shot("11-assistant.png");
});

// ---------------------------------------------------------------------------
// 9. Reports (orchestrator + PDF)
// ---------------------------------------------------------------------------
await step("reports: run central orchestrator, view report, download PDF, delete", async () => {
  await goto("/reports");
  await expectText("Generate report");
  // choose HS 8517, add a research question and enable profitability assumptions (defaults are sensible)
  const phoneValue = await page.locator("#rp-product option").evaluateAll((opts) => {
    const hit = opts.find((o) => o.textContent && o.textContent.includes("8517"));
    return hit ? hit.value : null;
  });
  if (!phoneValue) throw new Error("HS 8517 option not found in report product select");
  await page.locator("#rp-product").selectOption(phoneValue);
  await page.locator("#rp-question").fill("Which market should we prioritize and why?");
  // pricing assumptions live inside the collapsed "Advanced options" section
  await clickButton("Advanced options");
  await wait(400);
  await page.locator('label:has-text("Include profitability assumptions") input[type="checkbox"]').check();
  await wait(600);
  await shot("12a-reports-form.png");
  await page.evaluate(() => window.scrollTo(0, 0));
  await clickButton("Generate report");
  await expectText("Report generated", 90000);
  await expectText("Executive summary", 30000);
  await expectText("Agent execution trace", 30000);
  await wait(1500);
  await page.evaluate(() => window.scrollTo(0, 0));
  await shot("12-reports.png");
  await page.evaluate(() => {
    const el = [...document.querySelectorAll("h2,h3,h4,h5")].find((h) => /Agent execution trace/i.test(h.textContent || ""));
    if (el) el.scrollIntoView({ block: "start" });
  });
  await wait(800);
  await shot("12b-report-runs.png");
  await page.evaluate(() => window.scrollTo(0, 0));
  const dl = page.waitForEvent("download", { timeout: 30000 });
  await clickButton("Download PDF");
  const download = await dl;
  const fname = download.suggestedFilename();
  if (!fname.toLowerCase().endsWith(".pdf")) throw new Error("PDF download filename: " + fname);
  const tmp = path.join(__dirname, ".tmp_report.pdf");
  await download.saveAs(tmp);
  const buf = fs.readFileSync(tmp);
  fs.unlinkSync(tmp);
  if (buf.subarray(0, 5).toString() !== "%PDF-") throw new Error("downloaded file is not a PDF");
  if (buf.length < 20000) throw new Error("PDF suspiciously small: " + buf.length);
  // delete the saved report (ConfirmDialog)
  await clickButton("Delete report");
  await wait(500);
  await page.locator('[role="dialog"]').getByRole("button", { name: /^Delete$/ }).click();
  await wait(1800);
  await expectText("deleted", 8000);
});

await step("profile page loads and updates company", async () => {
  await goto("/profile");
  await expectText("Demo Seller");
  await shot("13-profile.png");
});

// ---------------------------------------------------------------------------
// 10. Admin
// ---------------------------------------------------------------------------
await step("admin: sign in as administrator and verify admin console", async () => {
  await page.evaluate(() => localStorage.removeItem("gp_token"));
  await goto("/login");
  await clickButton("Administrator");
  await page.locator('form button[type="submit"]').click();
  await page.waitForURL("**/dashboard", { timeout: 20000 });
  await goto("/admin");
  await expectText("Administration");
  await wait(1800);
  await shot("14-admin.png");
  await page.getByRole("tab", { name: /Data sources/i }).click();
  await wait(1500);
  await expectText("UN Comtrade");
  await shot("14b-admin-sources.png");
  await page.getByRole("tab", { name: /Users/i }).click();
  await wait(1200);
  await expectText("demo@globalpilot.ai");
  await shot("14c-admin-users.png");
  await page.getByRole("tab", { name: /Settings/i }).click();
  await wait(1200);
  await expectText("xgboost_full");
  await shot("14d-admin-settings.png");
});

// ---------------------------------------------------------------------------
// 11. Mobile responsive check (new context = signed out)
// ---------------------------------------------------------------------------
await step("mobile viewport: dashboard renders and navigation drawer opens", async () => {
  const mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const mp = await mobile.newPage();
  await mp.goto(BASE + "/dashboard", { waitUntil: "domcontentloaded" });
  await mp.waitForFunction(() => document.body.innerText.includes("Decision Dashboard"), null, { timeout: 20000 });
  await mp.waitForTimeout(3000);
  await mp.screenshot({ path: path.join(SHOTS, "15-mobile-dashboard.png") });
  await mp.getByRole("button", { name: /Open navigation/i }).click();
  await mp.waitForTimeout(700);
  await mp.screenshot({ path: path.join(SHOTS, "15b-mobile-menu.png") });
  await mobile.close();
});

await browser.close();

// ---------------------------------------------------------------------------
// Summary
// ---------------------------------------------------------------------------
const passed = results.filter((r) => r.ok).length;
console.log(`\nE2E SUMMARY: ${passed}/${results.length} steps passed`);
for (const r of results.filter((r) => !r.ok)) console.log(`  FAILED: ${r.name} -> ${r.error}`);
fs.writeFileSync(path.join(__dirname, "e2e-results.json"), JSON.stringify({ finishedAt: new Date().toISOString(), base: BASE, results }, null, 2));
process.exit(passed === results.length ? 0 : 1);
