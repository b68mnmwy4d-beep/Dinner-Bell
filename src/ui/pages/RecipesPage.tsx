import { useMemo, useState } from 'preact/hooks';
import * as db from '../../db';
import { totalTime } from '../../lib/planner';
import { Icon } from '../components/Icon';
import { Sheet } from '../components/Sheet';
import { go, useLive } from '../hooks';

const MAX_TIMES = [15, 30, 45, 60];

export function RecipesPage() {
  const recipes = useLive(() => db.listRecipes());
  const conn = useLive(() => db.getConnection());
  const [q, setQ] = useState('');
  const [maxTime, setMaxTime] = useState<number | null>(null);
  const [tag, setTag] = useState('');
  const [favOnly, setFavOnly] = useState(false);
  const [addOpen, setAddOpen] = useState(false);

  const tags = useMemo(() => [...new Set((recipes ?? []).flatMap((r) => r.tags))].sort(), [recipes]);
  const list = useMemo(() => {
    const term = q.trim().toLowerCase();
    return (recipes ?? []).filter((r) => {
      if (maxTime && totalTime(r) > maxTime) return false;
      if (tag && !r.tags.includes(tag)) return false;
      if (favOnly && !r.favorite) return false;
      if (!term) return true;
      return (
        r.title.toLowerCase().includes(term) ||
        r.tags.some((t) => t.toLowerCase().includes(term)) ||
        r.ingredients.some((i) => i.name.includes(term)) ||
        (r.mainProtein ?? '').toLowerCase().includes(term)
      );
    });
  }, [recipes, q, maxTime, tag, favOnly]);

  if (!recipes) return <div class="page" />;

  return (
    <div class="page">
      <header class="page-head plain">
        <h1>Recipes</h1>
        <span class="muted">{recipes.length} saved</span>
      </header>

      <a class="btn big wide find-link" href="#/recipe/import"><Icon name="link" /> Import from a link</a>
      {conn?.canSuggest && <a class="btn big wide find-link" href="#/find"><Icon name="sparkle" /> Find new recipes</a>}

      <label class="search">
        <Icon name="search" size={20} />
        <input
          type="search"
          placeholder="Search title, tag or ingredient"
          value={q}
          onInput={(e) => setQ((e.target as HTMLInputElement).value)}
          aria-label="Search recipes"
        />
      </label>

      <div class="filters" role="group" aria-label="Filters">
        <button class={`chip ${favOnly ? 'on' : ''}`} aria-pressed={favOnly} onClick={() => setFavOnly(!favOnly)}>★ Favorites</button>
        {MAX_TIMES.map((t) => (
          <button class={`chip ${maxTime === t ? 'on' : ''}`} aria-pressed={maxTime === t} onClick={() => setMaxTime(maxTime === t ? null : t)}>
            ≤ {t} min
          </button>
        ))}
        {tags.length > 0 && (
          <select class={`chip select ${tag ? 'on' : ''}`} value={tag} onChange={(e) => setTag((e.target as HTMLSelectElement).value)} aria-label="Tag">
            <option value="">Any tag</option>
            {tags.map((t) => <option value={t}>{t}</option>)}
          </select>
        )}
      </div>

      {list.length === 0 ? (
        <div class="empty">
          {recipes.length ? <p>No recipes match.</p> : <p>No recipes yet. Tap <strong>+ Recipe</strong> to add one.</p>}
        </div>
      ) : (
        <ul class="recipe-list">
          {list.map((r) => (
            <li>
              <a class="card recipe-row" href={`#/recipe/${r.id}`}>
                <div class="grow">
                  <div class="title">{r.title}</div>
                  <div class="muted small">
                    {totalTime(r)} min{r.mainProtein ? ` · ${r.mainProtein}` : ''}
                    {(() => { const t = r.tags.filter((x) => x !== r.mainProtein).slice(0, 3); return t.length ? ` · ${t.join(', ')}` : ''; })()}
                  </div>
                </div>
                {r.sample && <span class="badge">Sample</span>}
                {r.favorite && <span class="fav" aria-label="Favorite">★</span>}
              </a>
            </li>
          ))}
        </ul>
      )}

      <button class="fab" onClick={() => setAddOpen(true)}>
        <Icon name="plus" /> Recipe
      </button>

      {addOpen && (
        <Sheet title="Add a recipe" onClose={() => setAddOpen(false)}>
          <div class="stack">
            <button class="btn big" onClick={() => go('/recipe/new')}><Icon name="edit" /> Type it in</button>
            <button class="btn big" onClick={() => go('/recipe/import')}><Icon name="link" /> Import from a link</button>
            <button class="btn big" onClick={() => go('/recipe/paste')}><Icon name="paste" /> Paste a recipe</button>
          </div>
        </Sheet>
      )}
    </div>
  );
}
