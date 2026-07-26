import { mkdir } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";
import { chromium } from "playwright";

const sourceDir = path.dirname(fileURLToPath(import.meta.url));
const outputDir = path.resolve(sourceDir, "..", "screenshots");
const pageUrl = pathToFileURL(path.join(sourceDir, "listing-screenshot.html"));

await mkdir(outputDir, { recursive: true });

const browser = await chromium.launch({
  headless: true,
  ...(process.env.BROWSER_EXECUTABLE
    ? { executablePath: process.env.BROWSER_EXECUTABLE }
    : {})
});
const page = await browser.newPage({
  viewport: { width: 1280, height: 800 },
  deviceScaleFactor: 1,
  colorScheme: "light"
});

for (const locale of ["en", "ja"]) {
  const url = new URL(pageUrl);
  url.searchParams.set("lang", locale);
  await page.goto(url.href, { waitUntil: "networkidle" });
  await page.screenshot({
    path: path.join(outputDir, `tab-set-keeper-${locale}-01.png`),
    fullPage: false
  });
}

const promoPage = await browser.newPage({
  viewport: { width: 440, height: 280 },
  deviceScaleFactor: 1,
  colorScheme: "light"
});
await promoPage.goto(
  pathToFileURL(path.join(sourceDir, "promo-tile.html")).href,
  { waitUntil: "networkidle" }
);
await promoPage.screenshot({
  path: path.join(outputDir, "..", "promo-tile-440x280.png"),
  fullPage: false
});

await browser.close();
