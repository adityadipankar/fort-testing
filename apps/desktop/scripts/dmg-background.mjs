// Renders build/dmg-background.svg to the installer window's background:
// build/background.png (1x) and build/background@2x.png (Retina). electron-builder
// picks up both. Run with Playwright available: node scripts/dmg-background.mjs
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const build = join(dirname(fileURLToPath(import.meta.url)), "..", "build");
const svg = readFileSync(join(build, "dmg-background.svg"), "utf8");

const browser = await chromium.launch();
for (const [scale, name] of [[1, "background.png"], [2, "background@2x.png"]]) {
  const page = await browser.newPage({ viewport: { width: 540, height: 380 }, deviceScaleFactor: scale });
  await page.setContent(`<html><body style="margin:0">${svg}</body></html>`);
  await page.screenshot({ path: join(build, name), clip: { x: 0, y: 0, width: 540, height: 380 } });
  await page.close();
}
await browser.close();
