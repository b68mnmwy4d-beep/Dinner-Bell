// Step 3 (not built yet): weekly sale items. The cloud function runs Thursday
// mornings. Costco's savings run monthly, not weekly.
import type { Ingredient, Recipe } from '../types';
import { API_BASE } from './config';

export type Store = 'costco' | 'lunds-byerlys' | 'target';

export interface SaleItem {
  store: Store;
  /** Normalized like Ingredient.name so the two can be matched. */
  name: string;
  price: number;
  unit?: string;
  validFrom: string;
  validTo: string;
}

export async function getSales(): Promise<SaleItem[]> {
  if (!API_BASE) return [];
  const res = await fetch(`${API_BASE}/api/sales`);
  if (!res.ok) throw new Error(`Sales failed (${res.status})`);
  return (await res.json()) as SaleItem[];
}

/** Simple matcher for later: an ingredient is on sale if a sale item's name contains it or vice versa. */
export function ingredientOnSale(ing: Ingredient, sales: SaleItem[], date: string): SaleItem | undefined {
  return sales.find(
    (s) => s.validFrom <= date && date <= s.validTo && (s.name.includes(ing.name) || ing.name.includes(s.name)),
  );
}

/** How many of a recipe's (non-staple) ingredients are on sale. The planner can use this as a weight boost. */
export function saleScore(r: Recipe, sales: SaleItem[], date: string): number {
  return r.ingredients.filter((i) => !i.pantryStaple && ingredientOnSale(i, sales, date)).length;
}
