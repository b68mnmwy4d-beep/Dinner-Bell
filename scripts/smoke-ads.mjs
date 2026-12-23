// Click through Store sales in headless Chrome at phone size. Usage: node scripts/smoke-ads.mjs [outDir]
import { chromium } from 'playwright-core';

const out = process.argv[2] ?? '/tmp/shots';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));

await page.goto('http://localhost:4173/');
await page.click('text=Generate week');
await page.waitForSelector('.night-recipe');
await page.click('.tabbar >> text=Grocery List');
await page.fill('.add-item input', 'paper towels');
await page.click('.add-item button');
await page.waitForSelector('.grocery .name');
const names = await page.$$eval('.grocery .name', (els) => els.map((e) => e.textContent));
console.log('list:', names);

await page.click("text=See what's on sale");
await page.waitForSelector('section.card');
await page.screenshot({ path: `${out}/ads-1-stores.png` });
await page.click('text=Add deals >> nth=0');
await page.fill('.paste-box', 'nothing here');
await page.click('text=Find deals');
console.log('no prices:', await page.textContent('.error'));
const wanted = [...names.slice(0, 3), 'Bounty paper towels', 'Garden Hose'];
await page.fill('.paste-box', wanted.map((n, i) => `${n}\n$${i + 1}.99\nAdd to cart`).join('\n\n'));
await page.click('text=Find deals');
await page.waitForSelector('.deals');
await page.screenshot({ path: `${out}/ads-2-review.png` });
await page.click('text=Prices are on the wrong items');
await page.click('text=Prices are on the wrong items');
await page.click('text=Save deals');
await page.waitForSelector('.grocery .sale');
console.log('link:', (await page.textContent('.ads-link')).trim());
console.log('marked:', await page.$$eval('.grocery .sale', (els) => els.map((e) => e.textContent)));
await page.screenshot({ path: `${out}/ads-3-list.png`, fullPage: true });

await page.evaluate(() => navigator.serviceWorker.ready);
await page.reload();
await ctx.setOffline(true);
await page.reload();
await page.waitForSelector('.grocery .sale');
console.log('kept offline:', (await page.$$('.grocery .sale')).length);
console.log('errors:', errors);
await browser.close();
