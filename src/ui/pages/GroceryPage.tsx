import { useState } from 'preact/hooks';
import * as db from '../../db';
import { AISLE_LABEL, AISLES, aisleFor } from '../../lib/aisles';
import { addDays, monthDay, today, weekStartFor } from '../../lib/dates';
import { buildGroceryList, customKey, formatAmounts, groceryText } from '../../lib/grocery';
import { newId } from '../../lib/id';
import { currentAds, salesFor, storeName, type SaleMatch } from '../../lib/sales';
import type { Aisle, Recipe } from '../../types';
import { Icon } from '../components/Icon';
import { go, useLive } from '../hooks';

export function GroceryPage({ week }: { week?: string }) {
  const data = useLive(async () => {
    const settings = await db.getSettings();
    const weekStart = weekStartFor(week ?? today(), settings.weekStartsOn);
    const [plan, recipes, state, ads] = await Promise.all([db.getPlan(weekStart), db.listRecipes(), db.getGrocery(weekStart), db.listAds()]);
    return { settings, weekStart, plan, recipes, state, ads };
  }, [week]);
  const [showPantry, setShowPantry] = useState(false);
  const [newItem, setNewItem] = useState('');
  const [copied, setCopied] = useState('');

  if (!data) return <div class="page" />;
  const { settings, weekStart, plan, recipes, state, ads } = data;
  const byId = new Map(recipes.map((r) => [r.id, r]));
  const planned: Recipe[] = (plan?.nights ?? [])
    .map((n) => (n.recipeId ? byId.get(n.recipeId) : undefined))
    .filter((r): r is Recipe => !!r);
  const all = buildGroceryList(planned, settings.householdSize);
  const staples = all.filter((i) => i.pantryStaple);
  const items = showPantry ? all : all.filter((i) => !i.pantryStaple);
  const checked = new Set(state.checked);

  const toggle = (key: string) => {
    const next = new Set(checked);
    next.has(key) ? next.delete(key) : next.add(key);
    db.saveGrocery({ ...state, checked: [...next] });
  };
  const add = (e: Event) => {
    e.preventDefault();
    const text = newItem.trim();
    if (!text) return;
    const aisle: Aisle = aisleFor(text);
    db.saveGrocery({ ...state, custom: [...state.custom, { id: newId(), text, aisle }] });
    setNewItem('');
  };
  const removeCustom = (id: string) =>
    db.saveGrocery({ ...state, custom: state.custom.filter((c) => c.id !== id), checked: state.checked.filter((k) => k !== customKey(id)) });

  const copy = async () => {
    const text = groceryText(items, state.custom, { checked });
    try {
      await navigator.clipboard.writeText(text);
      setCopied('Copied. Paste it into a message.');
    } catch {
      // Older browsers: fall back to a selectable textarea.
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      setCopied(ok ? 'Copied. Paste it into a message.' : "Couldn't copy on this browser.");
    }
    setTimeout(() => setCopied(''), 3000);
  };

  const sales = new Map<string, SaleMatch[]>([
    ...items.map((i) => [i.key, salesFor(i.name, ads, today())] as const),
    ...state.custom.map((c) => [customKey(c.id), salesFor(c.text, ads, today())] as const),
  ]);
  const onSale = [...sales.values()].filter((s) => s.length).length;

  const total = items.length + state.custom.length;
  const left = items.filter((i) => !checked.has(i.key)).length + state.custom.filter((c) => !checked.has(customKey(c.id))).length;

  return (
    <div class="page">
      <header class="page-head">
        <button class="icon-btn" aria-label="Previous week" onClick={() => go(`/grocery?w=${addDays(weekStart, -7)}`)}><Icon name="left" /></button>
        <div class="week-title">
          <h1>Grocery List</h1>
          <div class="muted">{monthDay(weekStart)} – {monthDay(addDays(weekStart, 6))}</div>
        </div>
        <button class="icon-btn" aria-label="Next week" onClick={() => go(`/grocery?w=${addDays(weekStart, 7)}`)}><Icon name="right" /></button>
      </header>

      <p class="muted small center">
        {planned.length
          ? `${planned.length} recipe${planned.length > 1 ? 's' : ''}, scaled for ${settings.householdSize} · ${left} of ${total} left`
          : 'No recipes planned this week yet.'}
      </p>

      <form class="add-item" onSubmit={add}>
        <input value={newItem} onInput={(e) => setNewItem((e.target as HTMLInputElement).value)} placeholder="Add an item (paper towels, milk…)" aria-label="Add an item" />
        <button class="btn primary" type="submit" aria-label="Add"><Icon name="plus" /></button>
      </form>

      <a class="btn wide ads-link" href="#/ads">
        <Icon name="tag" /> {!currentAds(ads, today()).length ? 'See what\'s on sale' : `Store sales: ${onSale || 'none'} on your list`}
      </a>

      {AISLES.map((aisle) => {
        const rows = items.filter((i) => i.aisle === aisle);
        const custom = state.custom.filter((c) => c.aisle === aisle);
        if (!rows.length && !custom.length) return null;
        return (
          <section class="aisle">
            <h2>{AISLE_LABEL[aisle]}</h2>
            <ul class="grocery">
              {rows.map((i) => (
                <li>
                  <label class={checked.has(i.key) ? 'done' : ''}>
                    <input type="checkbox" checked={checked.has(i.key)} onChange={() => toggle(i.key)} />
                    <span class="grow">
                      <span class="name">{i.name}</span>
                      {formatAmounts(i.amounts) && <span class="amt"> {formatAmounts(i.amounts)}</span>}
                      <span class="muted small block">{i.recipes.join(', ')}</span>
                      <Deals sales={sales.get(i.key)} />
                    </span>
                  </label>
                </li>
              ))}
              {custom.map((c) => (
                <li>
                  <label class={checked.has(customKey(c.id)) ? 'done' : ''}>
                    <input type="checkbox" checked={checked.has(customKey(c.id))} onChange={() => toggle(customKey(c.id))} />
                    <span class="grow"><span class="name">{c.text}</span><Deals sales={sales.get(customKey(c.id))} /></span>
                  </label>
                  <button class="icon-btn small" aria-label={`Remove ${c.text}`} onClick={() => removeCustom(c.id)}><Icon name="clear" size={18} /></button>
                </li>
              ))}
            </ul>
          </section>
        );
      })}

      {staples.length > 0 && (
        <label class="toggle-row">
          <input type="checkbox" checked={showPantry} onChange={() => setShowPantry(!showPantry)} />
          <span>Show pantry staples ({staples.length})</span>
        </label>
      )}

      <div class="sticky-actions">
        {state.checked.length > 0 && (
          <button class="btn big" onClick={() => db.saveGrocery({ ...state, checked: [] })}>Uncheck all</button>
        )}
        <button class="btn primary big" disabled={!total} onClick={copy}><Icon name="copy" /> Copy as text</button>
      </div>
      {copied && <div class="toast" role="status">{copied}</div>}
    </div>
  );
}

/** The sale item's own name is shown too, so a near miss is easy to spot. */
function Deals({ sales = [] }: { sales?: SaleMatch[] }) {
  return (
    <>
      {sales.map((s) => (
        <span class="sale small block">{storeName(s.store)}: {s.deal} <span class="muted">{s.name}</span></span>
      ))}
    </>
  );
}
