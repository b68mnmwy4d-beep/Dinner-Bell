import * as db from '../../db';
import { formatAmount } from '../../lib/ingredientParser';
import { totalTime } from '../../lib/planner';
import type { Recipe } from '../../types';
import { Icon } from '../components/Icon';
import { splitTags, TagPicker } from '../components/TagPicker';
import { find, setFinder, useFinder } from '../finder';
import { back, useLive } from '../hooks';

const TIMES: { label: string; value: number | null }[] = [
  { label: '15', value: 15 },
  { label: '30', value: 30 },
  { label: '45', value: 45 },
  { label: '60', value: 60 },
  { label: 'Any', value: null },
];

export function FindPage() {
  const data = useLive(async () => ({
    recipes: await db.listRecipes(),
    settings: await db.getSettings(),
    conn: await db.getConnection(),
  }));
  const { time, include, avoid, busy, results, error } = useFinder();

  if (!data) return <div class="page" />;
  const { recipes, settings, conn } = data;
  const savedIds = new Set(recipes.map((r) => r.id));

  const search = () => {
    if (!conn) return;
    void find(
      {
        maxTotalTime: time,
        includeTags: splitTags(include),
        avoidTags: splitTags(avoid),
        // Leave out ideas on screen too, so "Find more" brings new ones.
        existingTitles: [...new Set([...recipes, ...results].map((r) => r.title))],
        servings: settings.householdSize,
      },
      conn,
    );
  };

  return (
    <div class="page">
      <header class="page-head plain">
        <button class="icon-btn" aria-label="Back" onClick={() => back('/recipes')}><Icon name="left" /></button>
        <h1 class="grow">Find new recipes</h1>
      </header>

      {!conn ? (
        <div class="card stack">
          <p>Claude can suggest dinners that fit your time and tastes. This phone isn't connected to the recipe service yet.</p>
          <a class="btn primary big" href="#/settings">Connect in Settings</a>
        </div>
      ) : (
        <>
          <div class="field">
            <span>Minutes we have</span>
            <div class="filters" role="group" aria-label="Minutes we have">
              {TIMES.map((t) => (
                <button class={`chip ${time === t.value ? 'on' : ''}`} aria-pressed={time === t.value} onClick={() => setFinder({ time: t.value })}>{t.label}</button>
              ))}
            </div>
          </div>
          <TagPicker label="We'd like" value={include} onChange={(v) => setFinder({ include: v })} placeholder="anything, or type your own" />
          <TagPicker label="Avoid" value={avoid} onChange={(v) => setFinder({ avoid: v })} placeholder="mushrooms, spicy…" tags={['beef', 'pork', 'fish', 'shrimp', 'spicy', 'mushrooms', 'nuts', 'dairy']} />

          <button class="btn primary big wide" disabled={busy} onClick={search}>
            <Icon name="sparkle" /> {busy ? 'Finding recipes…' : results.length ? 'Find more' : 'Find recipes'}
          </button>
          {busy && <p class="hint" role="status">Claude is writing recipes. This can take a minute, so keep the app open.</p>}
          {error && <p class="error" role="alert">{error}</p>}

          {results.length > 0 && (
            <>
              <p class="muted small">
                Written by Claude and not test-cooked. Read them through before you save, and check ingredients yourself for allergies.
              </p>
              <ul class="recipe-list">
                {results.map((r) => <Suggestion key={r.id} r={r} saved={savedIds.has(r.id)} />)}
              </ul>
            </>
          )}
        </>
      )}
    </div>
  );
}

function Suggestion({ r, saved }: { r: Recipe; saved: boolean }) {
  const tags = r.tags.filter((t) => t !== r.mainProtein);
  return (
    <li class="card suggestion">
      <h2>{r.title}</h2>
      <div class="muted small">
        {totalTime(r)} min ({r.prepTime} prep, {r.cookTime} cook) · serves {r.servings}{r.mainProtein ? ` · ${r.mainProtein}` : ''}
      </div>
      {r.description && <p>{r.description}</p>}
      {tags.length > 0 && <div class="tags">{tags.map((t) => <span class="tag">{t}</span>)}</div>}
      <details>
        <summary>Ingredients and steps</summary>
        <ul class="ingredients">
          {r.ingredients.map((i) => (
            <li>
              <span class="amt">{formatAmount(i.quantity, i.unit)}</span>
              <span>{i.name}{i.note ? <span class="muted">, {i.note}</span> : null}</span>
            </li>
          ))}
        </ul>
        <ol class="steps">{r.steps.map((s) => <li>{s}</li>)}</ol>
      </details>
      {saved ? (
        <a class="btn big wide" href={`#/recipe/${r.id}`}><Icon name="check" /> Saved. Open recipe</a>
      ) : (
        <button class="btn primary big wide" onClick={() => db.saveRecipe(r)}><Icon name="plus" /> Save to our recipes</button>
      )}
    </li>
  );
}
