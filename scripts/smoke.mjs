// Click through the built app in headless Chrome at phone size. Usage: node scripts/smoke.mjs [outDir]
import { chromium } from 'playwright-core';

const out = process.argv[2] ?? '/tmp/shots';
const URL = 'http://localhost:4173/';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
const shot = (n) => page.screenshot({ path: `${out}/${n}.png` });

await page.goto(URL);
await page.waitForSelector('.nights');
await page.waitForTimeout(500);
await shot('01-week-empty');
await page.click('text=Generate week');
await page.waitForTimeout(300);
await shot('02-week-generated');
const titles1 = await page.$$eval('.night-recipe .title', (els) => els.map((e) => e.textContent));
console.log('generated', titles1.length, titles1);

// Lock night 2, regenerate, check it stays
const lockBtns = await page.$$('.night-actions .act:nth-child(3)');
await lockBtns[1].click();
const locked = (await page.$$eval('.night-recipe .title', (els) => els.map((e) => e.textContent)))[1];
await page.click('text=Regenerate');
await page.waitForTimeout(200);
const titles2 = await page.$$eval('.night-recipe .title', (els) => els.map((e) => e.textContent));
console.log('locked kept:', titles2[1] === locked, '| changed:', titles2.some((t, i) => t !== titles1[i]));

// Swap night 4
const before = titles2[3];
await (await page.$$('.night-actions .act:nth-child(1)'))[3].click();
await page.waitForTimeout(200);
console.log('swap changed:', (await page.$$eval('.night-recipe .title', (els) => els.map((e) => e.textContent)))[3] !== before);

// Change time on first night
await (await page.$$('.chip.time'))[0].click();
await shot('03-time-sheet');
await page.click('.choice-grid >> text=15 min');
await page.waitForTimeout(200);
// Choose sheet
await (await page.$$('.night-actions .act:nth-child(2)'))[0].click();
await page.waitForTimeout(200);
await shot('04-choose-sheet');
await page.click('.pick-list .pick >> nth=0');

// Recipes
await page.click('.tabbar >> text=Recipes');
await page.waitForSelector('.recipe-list');
await shot('05-recipes');
await page.fill('input[type=search]', 'thighs');
console.log('search thighs ->', await page.$$eval('.recipe-row .title', (e) => e.map((x) => x.textContent)));
await page.fill('input[type=search]', '');
await page.click('.recipe-row >> nth=0');
await page.waitForSelector('.recipe-title');
await shot('06-detail');
await page.click('text=Start cooking');
await page.waitForSelector('.cook-step');
await page.click('.cook-ingredients label >> nth=0');
await page.click('text=Next');
await shot('07-cooking');
await page.goBack();
await page.waitForSelector('.recipe-title');

// Paste flow
await page.click('.tabbar >> text=Recipes');
await page.click('.fab');
await page.click('text=Paste a recipe');
await page.fill('.paste-box', `Honey Garlic Salmon\nPrep Time: 5 mins\nCook Time: 15 mins\nServes 4\n\nIngredients\n- 1 1/2 lb salmon fillets\n- 3 tbsp honey\n- 2 cloves garlic, minced\n- Salt and pepper to taste\n\nInstructions\n1. Heat oven to 400°F.\n2. Mix honey and garlic and brush on salmon.\n3. Bake 12–15 minutes.`);
await page.click('text=Read recipe');
await page.waitForSelector('.parsed');
await shot('08-paste-review');
await page.click('text=Save recipe');
await page.waitForSelector('.recipe-title');
console.log('saved pasted:', await page.textContent('.recipe-title'));
await shot('09-pasted-detail');

// Manual form
await page.click('.tabbar >> text=Recipes');
await page.click('.fab');
await page.click('text=Type it in');
await page.fill('.field:has-text("Title") input', 'Quick Quesadillas');
await page.fill('.field:has-text("Prep (min)") input', '5');
await page.fill('.field:has-text("Cook (min)") input', '10');
await page.fill('.field:has-text("Ingredients") textarea', '8 tortillas\n2 cups shredded cheese\n1 can (15 oz) black beans, drained');
await page.fill('.field:has-text("Steps") textarea', 'Fill tortillas.\nCook until crisp.');
await shot('10-form');
await page.click('text=Save recipe');
await page.waitForSelector('.recipe-title');

// Grocery
await page.click('.tabbar >> text=Grocery List');
await page.waitForSelector('.add-item');
await page.fill('.add-item input', 'paper towels');
await page.click('.add-item button');
await page.click('.grocery label >> nth=0');
await page.waitForTimeout(200);
await shot('11-grocery');

// Settings + export/import round trip
await page.click('.tabbar >> text=Settings');
await page.waitForSelector('text=Your data');
await shot('12-settings');
const [download] = await Promise.all([page.waitForEvent('download'), page.click('text=Export data')]);
const path = `${out}/export.json`;
await download.saveAs(path);
console.log('exported to', path);
await page.click('text=Clear all data');
await page.click('text=Delete everything');
await page.click('.tabbar >> text=Recipes');
await page.waitForSelector('.empty');
console.log('after clear:', await page.textContent('.empty'));
await page.click('.tabbar >> text=Settings');
await page.setInputFiles('input[type=file]', path);
await page.waitForSelector('.hint[role=status]');
console.log('import:', await page.textContent('.hint[role=status]'));
await page.click('.tabbar >> text=Recipes');
await page.waitForSelector('.recipe-list');
console.log('recipes after import:', (await page.$$('.recipe-row')).length);
await page.click('.tabbar >> text=This Week');
await page.waitForSelector('.nights');
console.log('plan after import:', (await page.$$('.night-recipe')).length, 'nights planned');

// Offline: wait for SW, go offline, reload
await page.evaluate(() => navigator.serviceWorker.ready);
await page.reload();
await page.waitForSelector('.nights');
await ctx.setOffline(true);
await page.reload();
await page.waitForSelector('.nights', { timeout: 5000 });
console.log('offline reload OK; nights:', (await page.$$('.night')).length);
await ctx.setOffline(false);

// Dark mode
await page.emulateMedia({ colorScheme: 'dark' });
await shot('13-week-dark');
await page.click('.tabbar >> text=Recipes');
await page.click('.recipe-row >> nth=0');
await shot('14-detail-dark');

// Tap target check
const small = await page.evaluate(() =>
  [...document.querySelectorAll('button, a, input[type=checkbox], select')]
    .map((el) => ({ el, r: el.getBoundingClientRect() }))
    .filter(({ r }) => r.width > 0 && (r.height < 40 || r.width < 40))
    .map(({ el, r }) => `${el.tagName}.${el.className} ${Math.round(r.width)}x${Math.round(r.height)} "${(el.textContent || '').trim().slice(0, 20)}"`),
);
console.log('small targets on detail:', small);
console.log('errors:', errors);
await browser.close();
