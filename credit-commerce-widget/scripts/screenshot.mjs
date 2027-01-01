// Screenshots of demo/index.html with puppeteer-core and the local Chrome (no real API: mocked backend).
// Usage: node scripts/screenshot.mjs [outDir]   (env CHROME_PATH, PUPPETEER_CORE_PATH to override)
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);
const puppeteerPath = process.env.PUPPETEER_CORE_PATH ?? 'puppeteer-core';
const puppeteer = require(puppeteerPath);
const chrome = process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const outDir = resolve(process.argv[2] ?? 'screenshots');
mkdirSync(outDir, { recursive: true });

const browser = await puppeteer.launch({ executablePath: chrome, headless: true, args: ['--allow-file-access-from-files', '--disable-web-security'] });
try {
  const page = await browser.newPage();
  page.on('console', (m) => console.log('[page]', m.text()));
  page.on('pageerror', (e) => console.error('[page error]', e.message));
  await page.setViewport({ width: 1100, height: 1000, deviceScaleFactor: 1 });
  await page.goto(pathToFileURL(resolve('demo/index.html')).href, { waitUntil: 'load' });
  await page.waitForFunction(() => document.querySelector('stan-credit-offer')?.shadowRoot?.querySelector('.facts'), { timeout: 10000 });
  await page.evaluate(() => { document.querySelector('stan-credit-offer').shadowRoot.querySelector('details').open = true; });
  await page.screenshot({ path: join(outDir, 'widget.png'), fullPage: true });

  await page.evaluate(() => document.querySelector('stan-credit-offer').shadowRoot.querySelector('[data-action="pay"]').click());
  await page.waitForFunction(() => document.querySelector('stan-credit-offer')?.shadowRoot?.querySelector('.qrbox svg'), { timeout: 10000 });
  await page.screenshot({ path: join(outDir, 'widget-consent.png'), fullPage: true });

  await page.setViewport({ width: 390, height: 900, deviceScaleFactor: 1 });
  await page.waitForFunction(() => document.querySelector('stan-credit-offer')?.shadowRoot?.querySelector('.final'), { timeout: 20000 });
  await page.screenshot({ path: join(outDir, 'widget-mobile-final.png'), fullPage: true });
  console.log('Screenshots written to', outDir);
} finally {
  await browser.close();
}
