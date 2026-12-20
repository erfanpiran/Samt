// Renders build/icon.svg to build/icon.png (512x512) with Playwright's Chromium.
// Usage: SAL_CHROMIUM_PATH=<chrome> node scripts/render-icon.mjs   (path optional when Playwright browsers are installed)
import { chromium } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const svg = readFileSync(fileURLToPath(new URL('../build/icon.svg', import.meta.url)), 'utf8');
const executablePath = process.env.SAL_CHROMIUM_PATH;
const browser = await chromium.launch(executablePath ? { executablePath } : {});
const page = await browser.newPage({ viewport: { width: 512, height: 512 } });
await page.setContent(`<html><body style="margin:0;background:transparent">${svg}</body></html>`);
await page.screenshot({ path: fileURLToPath(new URL('../build/icon.png', import.meta.url)), omitBackground: true });
await browser.close();
console.info('wrote build/icon.png');
