# Dinner Bell

An installable, offline-first PWA for keeping household recipes and planning weeknight dinners around how much time there is each night. Everything lives in IndexedDB on the phone, with no login. One optional extra, "Find new recipes", uses a small cloud service that asks Claude for ideas.

## Run it

```sh
npm install
npm run dev        # local dev server
npm test           # unit tests (parser, planner, grocery, import/export)
npm run build      # type-check + production build into dist/
npm run preview    # serve dist/ on http://localhost:4173
```

To install on a phone, host `dist/` on any static HTTPS host (GitHub Pages, Netlify, Cloudflare Pages). The build uses relative paths, so it works from a sub-folder like `https://you.github.io/dinner-bell/`. Open it once in Safari (Share → Add to Home Screen) or Chrome (Install app); after that it works in airplane mode.

## Set up recipe suggestions

The app works without this. To turn on "Find new recipes" you need a Cloudflare account (the free plan is enough) and a Claude API key, which is billed by use.

1. **Claude key.** At [platform.claude.com](https://platform.claude.com), add a little credit, create an API key, and set a monthly spend limit.
2. **Cloud service.** In the [Cloudflare dashboard](https://dash.cloudflare.com), open Workers & Pages, choose Create application, pick GitHub, and select this repository. Name the project `dinner-bell`, leave the build command empty, keep the deploy command `npx wrangler deploy`, then choose Save and Deploy.
3. **Two secrets.** In the new Worker, open Settings, then Variables and Secrets. Add both with the type Secret, then choose Deploy:
   - `ANTHROPIC_API_KEY`: the key from step 1.
   - `HOUSEHOLD_CODE`: a phrase you make up, at least 12 characters.
4. **Each phone.** In the app, open Settings, then "Find new recipes". Enter the Worker's address (it ends in `workers.dev`) and the household code, and tap Connect.

After that, the service redeploys itself whenever `main` changes. Never put the key or the code in this repository, because it is public.

The service refuses any call without the household code and allows about 10 calls a minute from one address. The spend limit in step 1 is the firm cap on cost. It uses `claude-opus-5-6`, set in `worker/suggest.ts`; Anthropic keeps requests to that model for 30 days. Requests contain the time limit, tags, household size and the titles of saved recipes. If a safety filter declines a request by mistake, another Claude model answers it.

To run the service locally, put the two secrets in a `.dev.vars` file (ignored by git), run `npm run worker`, and connect the app to `http://localhost:8787`.

## Layout

```
src/
  types.ts              data model (Recipe, Ingredient, WeekPlan, Night, CookLog, Settings, GroceryState)
  db.ts                 the only module that touches storage (IndexedDB via idb); add sync here later
  lib/
    ingredientParser.ts "2 lb chicken thighs, diced" -> {quantity, unit, name, note}; pantry staples
    pasteParser.ts      recipe text from a website or a message -> title, times, ingredients, steps
    planner.ts          Generate / Swap / Regenerate rules, cook stats
    grocery.ts          scale to household, combine by name + unit, plain-text export
    aisles.ts           simple aisle categories
    importExport.ts     JSON export file and merge (by id, newest updatedAt wins)
    sampleRecipes.ts    16 starter recipes, marked sample: true
    dates.ts, defaults.ts, id.ts
  api/                  client for the cloud service; sales.ts is the step 3 hook (not called yet)
  ui/                   Preact screens: This Week, Recipes (list, detail, form, paste, find, cooking), Grocery, Settings
worker/                 the cloud service: index.ts (access checks, routes), suggest.ts (asks Claude, checks the answer)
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

- **Step 3:** `src/api/sales.ts` defines `SaleItem` and a simple matcher against normalized `Ingredient.name`. Pass `boost: (r) => 1 + 0.25 * saleScore(r, sales, date)` in the planner context to prefer recipes with items on sale.
- **Sync:** all reads and writes go through `src/db.ts`, which also emits change events the UI listens to.
