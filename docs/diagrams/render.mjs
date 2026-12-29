#!/usr/bin/env node
/**
 * Regenerates the rendered SVG and PNG versions of every Mermaid diagram in this folder.
 *
 * Requirements:
 *   - Node.js 20+
 *   - Google Chrome or Chromium (set CHROME_PATH if it is not in a standard location)
 *   - @mermaid-js/mermaid-cli installed where Node can resolve it, e.g.:
 *       npm install --no-save @mermaid-js/mermaid-cli
 *
 * Usage:
 *   node docs/diagrams/render.mjs            # render all .mmd files
 *   node docs/diagrams/render.mjs 01 05      # render only files whose name starts with 01 or 05
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);

let cli;
try {
  cli = require.resolve("@mermaid-js/mermaid-cli/src/cli.js");
} catch {
  console.error("mermaid-cli not found. Install it first:  npm install --no-save @mermaid-js/mermaid-cli");
  process.exit(1);
}

const chromeCandidates = [
  process.env.CHROME_PATH,
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
].filter(Boolean);
const chrome = chromeCandidates.find((candidate) => fs.existsSync(candidate));
if (!chrome) {
  console.error("Chrome or Chromium was not found. Set CHROME_PATH to the browser executable.");
  process.exit(1);
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "globalpilot-mmd-"));
const puppeteerConfig = path.join(tmp, "puppeteer.json");
fs.writeFileSync(
  puppeteerConfig,
  JSON.stringify({ executablePath: chrome, headless: true, args: ["--no-sandbox", "--disable-gpu", "--hide-scrollbars"] }),
);
const mermaidConfig = path.join(here, "mermaid.config.json");

const filters = process.argv.slice(2);
const files = fs
  .readdirSync(here)
  .filter((name) => name.endsWith(".mmd"))
  .filter((name) => filters.length === 0 || filters.some((prefix) => name.startsWith(prefix)))
  .sort();

if (files.length === 0) {
  console.error("No matching .mmd files found.");
  process.exit(1);
}

let failed = 0;
for (const file of files) {
  const base = path.join(here, file.replace(/\.mmd$/, ""));
  const input = path.join(here, file);
  try {
    execFileSync(process.execPath, [cli, "-q", "-i", input, "-o", `${base}.svg`, "-c", mermaidConfig, "-p", puppeteerConfig, "-b", "white"], { stdio: "pipe" });
    execFileSync(
      process.execPath,
      [cli, "-q", "-i", input, "-o", `${base}.png`, "-c", mermaidConfig, "-p", puppeteerConfig, "-b", "white", "--size", "1800", "-s", "2"],
      { stdio: "pipe" },
    );
    console.log(`rendered  ${file} -> .svg, .png`);
  } catch (error) {
    failed += 1;
    const message = String(error.stderr || error.stdout || error.message).slice(0, 600);
    console.error(`FAILED    ${file}: ${message}`);
  }
}

fs.rmSync(tmp, { recursive: true, force: true });
process.exit(failed ? 1 : 0);
