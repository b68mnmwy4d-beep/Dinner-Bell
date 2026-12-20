# Dinner Bell

An installable, offline-first PWA for keeping household recipes and planning weeknight dinners around how much time there is each night. Step 1 of 3: no backend, no login; everything lives in IndexedDB on the phone.

## Run it

```sh
npm install
npm run dev        # local dev server
npm test           # unit tests (parser, planner, grocery, import/export)
npm run build      # type-check + production build into dist/
npm run preview    # serve dist/ on http://localhost:4173
```

To install on a phone, host `dist/` on any static HTTPS host (GitHub Pages, Netlify, Cloudflare Pages). The build uses relative paths, so it works from a sub-folder like `https://you.github.io/dinner-bell/`. Open it once in Safari (Share → Add to Home Screen) or Chrome (Install app); after that it works in airplane mode.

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
  api/                  step 2 and 3 hooks (typed, not called yet)
  ui/                   Preact screens: This Week, Recipes (list, detail, form, paste, cooking), Grocery, Settings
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

- **Step 2:** `src/api/suggest.ts` posts to `POST /api/recipes/suggest` (time limit, tags, existing titles) and returns `Recipe`s with `source: "ai"` to review. Set `VITE_API_BASE` to the cloud function's URL. The Claude API key stays in the function.
- **Step 3:** `src/api/sales.ts` defines `SaleItem` and a simple matcher against normalized `Ingredient.name`. Pass `boost: (r) => 1 + 0.25 * saleScore(r, sales, date)` in the planner context to prefer recipes with items on sale.
- **Sync:** all reads and writes go through `src/db.ts`, which also emits change events the UI listens to.
