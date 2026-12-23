import { useState } from 'preact/hooks';
import * as db from '../../db';
import { monthDay } from '../../lib/dates';
import { formatAmount } from '../../lib/ingredientParser';
import { cookStats, totalTime } from '../../lib/planner';
import { Icon } from '../components/Icon';
import { Confirm } from '../components/Sheet';
import { Stars } from '../components/Stars';
import { back, go, useLive } from '../hooks';

export function RecipeDetail({ id }: { id: string }) {
  const data = useLive(async () => ({ r: await db.getRecipe(id), log: await db.listCookLog() }), [id]);
  const [confirmDelete, setConfirmDelete] = useState(false);
  if (!data) return <div class="page" />;
  const { r, log } = data;
  if (!r) {
    return (
      <div class="page">
        <p>That recipe isn't here anymore.</p>
        <a class="btn" href="#/recipes">Back to recipes</a>
      </div>
    );
  }
  const stats = cookStats(r.id, log);

  return (
    <div class="page">
      <header class="page-head plain">
        <button class="icon-btn" aria-label="Back" onClick={() => back('/recipes')}><Icon name="left" /></button>
        <div class="grow" />
        <button
          class={`icon-btn fav-toggle ${r.favorite ? 'on' : ''}`}
          aria-pressed={r.favorite}
          aria-label={r.favorite ? 'Remove from favorites' : 'Add to favorites'}
          onClick={() => db.saveRecipe({ ...r, favorite: !r.favorite })}
        >
          <Icon name="star" filled={r.favorite} />
        </button>
      </header>

      <h1 class="recipe-title">{r.title}</h1>
      {r.sample && <span class="badge">Sample recipe</span>}
      {r.source === 'ai' && <span class="badge">Suggested by Claude</span>}
      {r.description && <p class="muted">{r.description}</p>}

      <div class="facts">
        <div><span class="muted small">Prep</span><strong>{r.prepTime} min</strong></div>
        <div><span class="muted small">Cook</span><strong>{r.cookTime} min</strong></div>
        <div><span class="muted small">Total</span><strong>{totalTime(r)} min</strong></div>
        <div><span class="muted small">Serves</span><strong>{r.servings}</strong></div>
      </div>

      <div class="row between wrap">
        <Stars value={r.rating} onChange={(rating) => db.saveRecipe({ ...r, rating })} />
        <span class="muted small">
          {stats.timesMade
            ? `Made ${stats.timesMade} time${stats.timesMade > 1 ? 's' : ''} · last ${monthDay(stats.lastMade!)}`
            : 'Not made yet'}
        </span>
      </div>

      {(r.tags.length > 0 || r.mainProtein) && (
        <div class="tags">
          {r.mainProtein && <span class="tag protein">{r.mainProtein}</span>}
          {r.tags.filter((t) => t !== r.mainProtein).map((t) => <span class="tag">{t}</span>)}
        </div>
      )}

      <button class="btn primary big" onClick={() => go(`/cook/${r.id}`)}><Icon name="play" /> Start cooking</button>

      <section>
        <h2>Ingredients</h2>
        <ul class="ingredients">
          {r.ingredients.map((i) => (
            <li>
              <span class="amt">{formatAmount(i.quantity, i.unit)}</span>
              <span>{i.name}{i.note ? <span class="muted">, {i.note}</span> : null}</span>
              {i.pantryStaple && <span class="badge subtle">pantry</span>}
            </li>
          ))}
        </ul>
      </section>

      <section>
        <h2>Steps</h2>
        <ol class="steps">{r.steps.map((s) => <li>{s}</li>)}</ol>
      </section>

      {r.notes && (
        <section>
          <h2>Notes</h2>
          <p class="pre">{r.notes}</p>
        </section>
      )}
      {r.sourceUrl && /^https?:\/\//.test(r.sourceUrl) && (
        <p class="small"><a href={r.sourceUrl} target="_blank" rel="noopener noreferrer">Original recipe</a></p>
      )}

      <div class="row gap">
        <button class="btn" onClick={() => go(`/recipe/${r.id}/edit`)}><Icon name="edit" /> Edit</button>
        <button class="btn danger-outline" onClick={() => setConfirmDelete(true)}><Icon name="trash" /> Delete</button>
      </div>

      {confirmDelete && (
        <Confirm
          title="Delete recipe?"
          message={`"${r.title}" will be removed from your recipe box. Planned nights that use it will show as empty.`}
          confirmLabel="Delete"
          danger
          onCancel={() => setConfirmDelete(false)}
          onConfirm={async () => {
            await db.deleteRecipe(r.id);
            go('/recipes');
          }}
        />
      )}
    </div>
  );
}
