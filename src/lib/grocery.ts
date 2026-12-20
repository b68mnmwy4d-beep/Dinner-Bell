import type { Aisle, Ingredient, Recipe } from '../types';
import { aisleFor, AISLES, AISLE_LABEL } from './aisles';
import { canonicalUnit, formatAmount } from './ingredientParser';

export interface GroceryAmount {
  quantity?: number;
  unit?: string;
}

export interface GroceryItem {
  /** Stable key for checked state: the normalized name. */
  key: string;
  name: string;
  /** One entry per distinct unit. Same-unit amounts are added together. */
  amounts: GroceryAmount[];
  aisle: Aisle;
  pantryStaple: boolean;
  /** Recipe titles that use it. */
  recipes: string[];
}

/** Scale factor so a recipe feeds the household. */
export function scaleFor(recipe: Recipe, householdSize: number): number {
  if (!recipe.servings || recipe.servings <= 0 || !householdSize) return 1;
  return householdSize / recipe.servings;
}

const keyName = (name: string) => name.trim().toLowerCase().replace(/\s+/g, ' ');

/**
 * Build the list from the week's recipes: scale each to the household, combine
 * duplicates by name and unit ("2 lb + 1.5 lb -> 3.5 lb"), and keep differing units side by side.
 */
export function buildGroceryList(recipes: Recipe[], householdSize: number): GroceryItem[] {
  const items = new Map<string, GroceryItem>();
  for (const r of recipes) {
    const scale = scaleFor(r, householdSize);
    for (const ing of r.ingredients) addIngredient(items, ing, scale, r.title);
  }
  return [...items.values()].sort(
    (a, b) => AISLES.indexOf(a.aisle) - AISLES.indexOf(b.aisle) || a.name.localeCompare(b.name),
  );
}

function addIngredient(items: Map<string, GroceryItem>, ing: Ingredient, scale: number, title: string) {
  const key = keyName(ing.name);
  if (!key) return;
  let item = items.get(key);
  if (!item) {
    item = { key, name: key, amounts: [], aisle: aisleFor(key), pantryStaple: !!ing.pantryStaple, recipes: [] };
    items.set(key, item);
  }
  // Something is a staple only if every recipe calls it one.
  item.pantryStaple = item.pantryStaple && !!ing.pantryStaple;
  if (!item.recipes.includes(title)) item.recipes.push(title);

  const unit = canonicalUnit(ing.unit) ?? ing.unit?.trim().toLowerCase() ?? undefined;
  const qty = ing.quantity !== undefined ? ing.quantity * scale : undefined;
  const existing = item.amounts.find((a) => (a.unit ?? '') === (unit ?? ''));
  if (existing) {
    if (qty !== undefined) existing.quantity = round((existing.quantity ?? 0) + qty);
  } else {
    item.amounts.push({ quantity: qty !== undefined ? round(qty) : undefined, unit: unit || undefined });
  }
}

function round(n: number) {
  return Math.round(n * 100) / 100;
}

export function formatAmounts(amounts: GroceryAmount[]): string {
  return amounts
    .map((a) => formatAmount(a.quantity, a.unit))
    .filter(Boolean)
    .join(' + ');
}

export function itemLine(item: GroceryItem): string {
  const amt = formatAmounts(item.amounts);
  return amt ? `${item.name}: ${amt}` : item.name;
}

/** Plain text grouped by aisle, ready to paste into a message. */
export function groceryText(
  items: GroceryItem[],
  custom: { id: string; text: string; aisle: Aisle }[],
  opts: { checked?: Set<string>; includeChecked?: boolean } = {},
): string {
  const out: string[] = [];
  for (const aisle of AISLES) {
    const lines = [
      ...items
        .filter((i) => i.aisle === aisle && (opts.includeChecked || !opts.checked?.has(i.key)))
        .map(itemLine),
      ...custom
        .filter((c) => c.aisle === aisle && (opts.includeChecked || !opts.checked?.has(customKey(c.id))))
        .map((c) => c.text),
    ];
    if (!lines.length) continue;
    out.push(`${AISLE_LABEL[aisle]}:`);
    for (const l of lines) out.push(`- ${l}`);
    out.push('');
  }
  return out.join('\n').trim();
}

export const customKey = (id: string) => `custom:${id}`;
