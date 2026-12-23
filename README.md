# Dinner Bell

An installable, offline-first PWA for keeping household recipes and planning weeknight dinners around how much time there is each night. Everything lives in IndexedDB on the phone, with no login. Importing a recipe from a web link uses a small, free cloud service. An optional paid extra, "Find new recipes", asks Claude for ideas through the same service.

## Run it

```sh
npm install
npm run dev        # local dev server
npm test           # unit tests (parser, planner, grocery, import/export)
npm run build      # type-check + production build into dist/
npm run preview    # serve dist/ on http://localhost:4173
```

To install on a phone, host `dist/` on any static HTTPS host (GitHub Pages, Netlify, Cloudflare Pages). The build uses relative paths, so it works from a sub-folder like `https://you.github.io/dinner-bell/`. Open it once in Safari (Share → Add to Home Screen) or Chrome (Install app); after that it works in airplane mode.

## Set up importing from a link

Browsers don't let an app read other websites, so a small service fetches the recipe page. It runs on Cloudflare's free plan and needs no Claude key. Everything else in the app works without it.

1. **Cloud service.** In the [Cloudflare dashboard](https://dash.cloudflare.com), open Workers & Pages, choose Create application, pick GitHub, and select this repository. Name the project `dinner-bell`, leave the build command empty, keep the deploy command `npx wrangler deploy`, then choose Save and Deploy.
2. **Household code.** In the new Worker, open Settings, then Variables and Secrets. Add `HOUSEHOLD_CODE` with the type Secret: a phrase you make up, at least 12 characters. Choose Deploy.
3. **Each phone.** In the app, open Settings, then "Recipe service". Enter the Worker's address (it ends in `workers.dev`) and the household code, and tap Connect.

After that, the service redeploys itself whenever `main` changes. Never put the code in this repository, because it is public. The service refuses any call without the household code and allows about 10 calls a minute from one address.

**How an import works.** The service downloads the page and hands it to the app unchanged. The app reads the recipe data that sites publish for search engines (schema.org `Recipe` in JSON-LD) and opens it in the edit form; nothing is saved until you tap Save. Some sites refuse automated visits or leave that data out. For those, copy the recipe's text and use "Paste a recipe".

### Optional: recipe suggestions from Claude

"Find new recipes" is billed by use, and its button stays hidden until the service has a Claude key.

1. At [platform.claude.com](https://platform.claude.com), add a little credit, create an API key, and set a monthly spend limit. That limit is the firm cap on cost.
2. In the Worker's Variables and Secrets, add it as `ANTHROPIC_API_KEY` with the type Secret, and choose Deploy.
3. On each phone, disconnect and connect again in Settings.

It uses `claude-opus-5-6`, set in `worker/suggest.ts`; Anthropic keeps requests to that model for 30 days. Requests contain the time limit, tags, household size and the titles of saved recipes. If a safety filter declines a request by mistake, another Claude model answers it.

To run the service locally, put the secrets in a `.dev.vars` file (ignored by git), run `npm run worker`, and connect the app to `http://localhost:8787`.

## Store sales

On the Grocery List, "See what's on sale" opens a page for Target, Lunds & Byerlys and Costco. Load the ad as a PDF or a picture, or copy its text and paste it in. The app reads out the deals, and marks matching items on the list until the sale ends. It needs no service, key or account.

Files are read on the phone and never uploaded. PDFs with real text are read with pdf.js. Pages that are only a picture go through Tesseract text recognition, which is slower and misses more. Both load the first time they're needed (about 2 MB for PDFs, 7 MB more for pictures) and work offline after that. `src/lib/adLayout.ts` decides which price belongs to which product, by position on the page.

The app doesn't fetch the ads itself, because the terms of use of all three stores forbid automated reading of their sites.

## Layout

```
src/
  types.ts              data model (Recipe, Ingredient, WeekPlan, Night, CookLog, Settings, GroceryState)
  db.ts                 the only module that touches storage (IndexedDB via idb); add sync here later
  lib/
    ingredientParser.ts "2 lb chicken thighs, diced" -> {quantity, unit, name, note}; pantry staples
    pasteParser.ts      recipe text from a website or a message -> title, times, ingredients, steps
    recipePage.ts       recipe data in a web page -> title, times, ingredients, steps
    planner.ts          Generate / Swap / Regenerate rules, cook stats
    grocery.ts          scale to household, combine by name + unit, plain-text export
    sales.ts            pasted store ad -> deals, matched to the grocery list
    adFile.ts           store ad as a PDF or picture -> text, one deal per line
    adLayout.ts         words with positions on an ad page -> which price goes with which product
    aisles.ts           simple aisle categories
    importExport.ts     JSON export file and merge (by id, newest updatedAt wins)
    sampleRecipes.ts    16 starter recipes, marked sample: true
    dates.ts, defaults.ts, id.ts
  api/                  client for the cloud service
  ui/                   Preact screens: This Week, Recipes (list, detail, form, paste, import, find, cooking), Grocery, Settings
worker/                 the cloud service: index.ts (access checks, routes), page.ts (fetches a recipe page), suggest.ts (asks Claude)
wrangler.jsonc          Cloudflare settings for the service
tests/                  Vitest unit tests
scripts/smoke.mjs       headless-Chrome click-through of the built app at phone size
scripts/make-icons.py   draws the app icons into public/
```

## Planner rules

For each unlocked night that has a time and no recipe, tightest nights first (fewest recipes fit), then by date:

1. **Time (hard):** prep + cook must be at most the night's time. "90+" has no limit.
2. **No repeats:** skip recipes already this week, and recipes cooked (or planned and not marked "not cooked") in the last `avoidRepeatWeeks` weeks. If nothing else fits, recent recipes are allowed back.
3. **Variety:** a protein already on 2 other nights is dropped unless nothing else fits; the same protein as the night before or after has its weight cut to a fifth.
4. **Preference:** weight = 1 + 2 if favorite + 0.5 per star, picked at random by weight.
5. **Nothing fits:** the night stays empty with a reason ("No saved recipes under 15 min").

Swap moves to the next-ranked candidate for that night. Regenerate clears and refills only unlocked nights. In the current week, nights before today are never changed. Past weeks are read-only except for the Cooked checkbox; the app asks once about past planned nights that weren't marked.

## Future hooks

- **Sales in the planner:** pass `boost: (r) => 1 + 0.25 * saleScore(r, ads, date)` (from `src/lib/sales.ts`) in the planner context to prefer recipes with items on sale.
- **Sync:** all reads and writes go through `src/db.ts`, which also emits change events the UI listens to.
