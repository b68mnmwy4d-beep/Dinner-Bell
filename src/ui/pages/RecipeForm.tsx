import { useEffect, useMemo, useState } from 'preact/hooks';
import * as db from '../../db';
import { newId } from '../../lib/id';
import { formatAmount, formatIngredient, parseIngredient } from '../../lib/ingredientParser';
import type { Ingredient, Recipe } from '../../types';
import { Icon } from '../components/Icon';
import { back, go, useLive } from '../hooks';
import { takeDraft } from '../draft';

const PROTEINS = ['chicken', 'beef', 'pork', 'turkey', 'fish', 'shrimp', 'eggs', 'beans', 'lentils', 'tofu', 'vegetarian'];
const COMMON_TAGS = ['chicken', 'beef', 'pork', 'vegetarian', 'kid-friendly', 'quick', 'slow cooker', 'grill', 'sheet pan', 'pasta', 'soup', 'freezer-friendly'];

interface FormState {
  title: string;
  description: string;
  prepTime: string;
  cookTime: string;
  servings: string;
  mainProtein: string;
  tags: string;
  ingredientsText: string;
  stepsText: string;
  notes: string;
  sourceUrl: string;
}

function toForm(r: Partial<Recipe>): FormState {
  return {
    title: r.title ?? '',
    description: r.description ?? '',
    prepTime: r.prepTime !== undefined ? String(r.prepTime) : '',
    cookTime: r.cookTime !== undefined ? String(r.cookTime) : '',
    servings: String(r.servings ?? 4),
    mainProtein: r.mainProtein ?? '',
    tags: (r.tags ?? []).join(', '),
    ingredientsText: (r.ingredients ?? []).map(formatIngredient).join('\n'),
    stepsText: (r.steps ?? []).join('\n'),
    notes: r.notes ?? '',
    sourceUrl: r.sourceUrl ?? '',
  };
}

export function RecipeForm({ id, fromPaste }: { id?: string; fromPaste?: boolean }) {
  const existing = useLive(async () => (id ? (await db.getRecipe(id)) ?? null : null), [id]);
  const [base, setBase] = useState<Partial<Recipe> | null>(null);
  const [f, setF] = useState<FormState | null>(null);
  const [staples, setStaples] = useState<Record<string, boolean>>({});
  const [error, setError] = useState('');

  useEffect(() => {
    if (existing === undefined || f) return;
    const start: Partial<Recipe> = (fromPaste && takeDraft()) || existing || { source: 'manual', servings: 4 };
    setBase(start);
    setF(toForm(start));
    const s: Record<string, boolean> = {};
    for (const i of start.ingredients ?? []) s[i.name] = !!i.pantryStaple;
    setStaples(s);
  }, [existing]);

  const parsed: Ingredient[] = useMemo(() => {
    if (!f) return [];
    return f.ingredientsText
      .split('\n')
      .map(parseIngredient)
      .filter((i): i is Ingredient => !!i)
      .map((i) => ({ ...i, pantryStaple: staples[i.name] ?? i.pantryStaple ?? false }));
  }, [f?.ingredientsText, staples]);

  if (!f || !base) return <div class="page" />;
  const set = (k: keyof FormState) => (e: Event) => setF({ ...f, [k]: (e.target as HTMLInputElement).value });
  const tagList = f.tags.split(',').map((t) => t.trim().toLowerCase()).filter(Boolean);
  const toggleTag = (t: string) => {
    const next = tagList.includes(t) ? tagList.filter((x) => x !== t) : [...tagList, t];
    setF({ ...f, tags: next.join(', ') });
  };

  const save = async () => {
    if (!f.title.trim()) return setError('Give the recipe a title.');
    const prep = Number(f.prepTime || 0);
    const cook = Number(f.cookTime || 0);
    if (!Number.isFinite(prep) || !Number.isFinite(cook) || prep < 0 || cook < 0) return setError('Times must be minutes, like 15.');
    if (prep + cook === 0) return setError('Add a prep or cook time so the planner knows which nights it fits.');
    const now = new Date().toISOString();
    const recipe: Recipe = {
      id: base.id ?? newId(),
      title: f.title.trim(),
      description: f.description.trim() || undefined,
      prepTime: Math.round(prep),
      cookTime: Math.round(cook),
      servings: Math.max(1, Math.round(Number(f.servings) || 4)),
      ingredients: parsed,
      steps: f.stepsText.split('\n').map((s) => s.replace(/^\s*(?:\d+[.)]|[-*•])\s*/, '').trim()).filter(Boolean),
      tags: [...new Set(tagList)],
      mainProtein: f.mainProtein.trim().toLowerCase() || undefined,
      sourceUrl: f.sourceUrl.trim() || undefined,
      source: base.source ?? 'manual',
      favorite: base.favorite ?? false,
      rating: base.rating,
      notes: f.notes.trim() || undefined,
      sample: base.sample,
      createdAt: base.createdAt ?? now,
      updatedAt: now,
    };
    await db.saveRecipe(recipe);
    go(`/recipe/${recipe.id}`);
  };

  return (
    <div class="page form">
      <header class="page-head plain">
        <button class="icon-btn" aria-label="Cancel" onClick={() => back('/recipes')}><Icon name="left" /></button>
        <h1 class="grow">{id ? 'Edit recipe' : fromPaste ? 'Check pasted recipe' : 'New recipe'}</h1>
      </header>
      {fromPaste && <p class="hint">Here's what we found. Fix anything that looks off, then save.</p>}

      <label class="field">
        <span>Title</span>
        <input value={f.title} onInput={set('title')} placeholder="e.g. Sheet-pan chicken" />
      </label>
      <label class="field">
        <span>Short description</span>
        <input value={f.description} onInput={set('description')} />
      </label>
      <div class="field-row">
        <label class="field">
          <span>Prep (min)</span>
          <input inputMode="numeric" value={f.prepTime} onInput={set('prepTime')} />
        </label>
        <label class="field">
          <span>Cook (min)</span>
          <input inputMode="numeric" value={f.cookTime} onInput={set('cookTime')} />
        </label>
        <label class="field">
          <span>Serves</span>
          <input inputMode="numeric" value={f.servings} onInput={set('servings')} />
        </label>
      </div>
      <p class="muted small">Total: {Number(f.prepTime || 0) + Number(f.cookTime || 0)} min</p>

      <label class="field">
        <span>Main protein</span>
        <input list="proteins" value={f.mainProtein} onInput={set('mainProtein')} placeholder="chicken, beef, beans…" />
        <datalist id="proteins">{PROTEINS.map((p) => <option value={p} />)}</datalist>
      </label>

      <div class="field">
        <span>Tags</span>
        <input value={f.tags} onInput={set('tags')} placeholder="comma separated" />
        <div class="filters">
          {COMMON_TAGS.map((t) => (
            <button type="button" class={`chip ${tagList.includes(t) ? 'on' : ''}`} aria-pressed={tagList.includes(t)} onClick={() => toggleTag(t)}>{t}</button>
          ))}
        </div>
      </div>

      <label class="field">
        <span>Ingredients, one per line</span>
        <textarea rows={8} value={f.ingredientsText} onInput={set('ingredientsText')} placeholder={'2 lb chicken thighs, diced\n1 onion\nsalt and pepper to taste'} />
      </label>
      {parsed.length > 0 && (
        <div class="parsed">
          <div class="muted small">How we read it. Edit the lines above to fix. Tap "pantry" for things you always have.</div>
          <table>
            <thead><tr><th>Amount</th><th>Ingredient</th><th>Note</th><th>Pantry</th></tr></thead>
            <tbody>
              {parsed.map((i) => (
                <tr>
                  <td>{formatAmount(i.quantity, i.unit) || '—'}</td>
                  <td><strong>{i.name}</strong></td>
                  <td class="muted">{i.note}</td>
                  <td>
                    <input
                      type="checkbox"
                      aria-label={`${i.name} is a pantry staple`}
                      checked={!!i.pantryStaple}
                      onChange={(e) => setStaples({ ...staples, [i.name]: (e.target as HTMLInputElement).checked })}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <label class="field">
        <span>Steps, one per line</span>
        <textarea rows={8} value={f.stepsText} onInput={set('stepsText')} />
      </label>
      <label class="field">
        <span>Notes</span>
        <textarea rows={3} value={f.notes} onInput={set('notes')} />
      </label>
      <label class="field">
        <span>Source link</span>
        <input type="url" inputMode="url" value={f.sourceUrl} onInput={set('sourceUrl')} placeholder="https://" />
      </label>

      {error && <p class="error" role="alert">{error}</p>}
      <div class="sticky-actions">
        <button class="btn big" onClick={() => back('/recipes')}>Cancel</button>
        <button class="btn primary big" onClick={save}>Save recipe</button>
      </div>
    </div>
  );
}
