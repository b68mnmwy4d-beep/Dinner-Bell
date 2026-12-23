// Store sales. We copy a store's ad from its website and paste it in; this reads the deals
// out of the text and matches them to the grocery list. The app never visits the stores
// itself, because the terms of all three forbid automated reading of their sites.
import type { Recipe } from '../types';
import { aisleFor } from './aisles';
import { addDays, toISODate, weekday } from './dates';
import { canonicalUnit } from './ingredientParser';

export type Store = 'costco' | 'lunds-byerlys' | 'target';

export interface SaleItem {
  /** As the ad words it, e.g. "Good & Gather Chicken Thighs". */
  name: string;
  /** As the ad words it: "$2.99/lb", "$4 off", "2 for $5". */
  deal: string;
}

export interface StoreAd {
  store: Store;
  items: SaleItem[];
  /** Last day of the sale, YYYY-MM-DD. */
  validTo: string;
}

export interface SaleMatch extends SaleItem {
  store: Store;
}

export const STORES: { id: Store; name: string; adUrl: string }[] = [
  { id: 'target', name: 'Target', adUrl: 'https://www.target.com/weeklyad' },
  { id: 'lunds-byerlys', name: 'Lunds & Byerlys', adUrl: 'https://www.lundsandbyerlys.com/sm/planning/rsid/1003/Shoppable-Weekly-Ad' },
  { id: 'costco', name: 'Costco', adUrl: 'https://www.costco.com/o/-/warehouse-savings' },
];
export const storeName = (id: Store) => STORES.find((s) => s.id === id)!.name;

// ---------- Reading a pasted ad ----------

const PER = String.raw`(?:\s*(?:\/|per\s)?\s*(?:lbs?|oz|ea|each|pk|pkg|ct)\b\.?)?`;
const DEAL = new RegExp(
  [
    String.raw`(?:\b(?:was|reg(?:ular)?(?:\s+price)?|now|save(?:\s+up\s+to)?)[.:]?\s*)?(?:\b\d+\s*(?:\/|for\b)\s*)?\$\s?\d[\d,]*(?:\.\d{1,2})?(?:\s?[-–]\s?\$\d+(?:\.\d{1,2})?)?${PER}(?:\s*off\b)?`,
    String.raw`\b\d{1,2}\s?¢${PER}(?:\s*off\b)?`,
    String.raw`\b(?:save\s+)?\d{1,2}%\s*off\b`,
    String.raw`\bbuy\s+(?:one|\d+),?\s+get\s+(?:one|\d+)(?:\s+(?:free|\d{1,2}%\s*off))?`,
    String.raw`\bbogo\b(?:\s+free)?`,
  ].join('|'),
  'gi',
);
/** A line that only finishes the price above it. */
const DEAL_TAIL = /^(?:off|\/?\s*(?:lb|oz|ea|each)\.?|avg\.?\s*\/?\s*ea\.?|with (?:target )?circle)$/i;
/** Page furniture, sizes and small print: neither a product nor a price. */
const NOISE =
  /^(?:add(?:\s+to\s+(?:cart|list))?|save(?:\s+to\s+list)?|shop(?:\s+(?:now|all))?|view.*|see .*|limit\b.*|sponsored|sign in|menu|search|filters?|sort.*|valid\b.*|expires?\b.*|sale|on sale|new|deals?|(?:warehouse|online|in-store)[\s-]*only|while supplies.*|excludes .*|(?:sale )?ends\b.*|select (?:stores|locations).*|(?:avg|approx|about)\b.*|each|or|and)$/i;
const SIZE_ONLY = /^[\d.,\s/x-]*\s*(?:fl\.?\s*oz|oz|lbs?|ct|count|pk|pack|pkg|ml|l|g|kg|gal|ea|each)\b\.?[\s\d.,/-]*(?:ct|pk|pack|oz)?\.?$/i;

/** Words of small print. A line with nothing else, like "12 oz., select varieties", isn't a product. */
const SMALL_PRINT = new Set(
  ('oz fl lb lbs ct count pack pkg liter each avg size select selected varieties variety limit per day days offer offers coupon with our app in on up to save and or ' +
    'when you buy sale mfg digital bonus featured monday tuesday wednesday thursday friday saturday sunday valid good through while supplies last off within').split(' '),
);
const saysMore = (s: string) => (s.toLowerCase().match(/[a-zà-ÿ]+/g) ?? []).some((w) => w.length > 2 && !SMALL_PRINT.has(w));

type Line = { kind: 'name' | 'deal' | 'both'; name: string; deal: string } | { kind: 'blank' } | { kind: 'noise' };

function readLine(raw: string): Line {
  if (!raw.trim()) return { kind: 'blank' };
  const s = raw
    .replace(/\s+/g, ' ')
    // The average price of one piece only repeats the price per pound.
    .replace(/\(?\$[\d.]+ avg\b[^)]*\)?/i, '')
    .replace(/^\s*[-*•·]+\s*/, '')
    .trim();
  if (!s) return { kind: 'noise' };
  const deals = s.match(DEAL);
  const name = s
    .replace(DEAL, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[\s,;:|/()–-]+|[\s,;:|/(–*†‡”"-]+$/g, '')
    .replace(/([a-z]{3})\.$/, '$1')
    .replace(/^(?:(?:sale|select)\s+)+/i, '')
    .trim();
  const isName = saysMore(name) && name.length <= 120 && !NOISE.test(name) && !SIZE_ONLY.test(name) && !findDates(name, '2000-01-01').length;
  const deal = deals ? deals.map((d) => d.trim().replace(/\s+/g, ' ')).join(' ') : '';
  if (deal) return { kind: isName ? 'both' : 'deal', name, deal };
  if (DEAL_TAIL.test(s)) return { kind: 'deal', name: '', deal: s };
  return isName ? { kind: 'name', name, deal: '' } : { kind: 'noise' };
}

/** Does this text hold a price or an offer? */
export const isPrice = (s: string) => ['deal', 'both'].includes(readLine(s).kind);
/** Does it name something, apart from any price in it? */
export const isProductName = (s: string) => ['name', 'both'].includes(readLine(s).kind);
/** The product's name without prices, labels and footnote marks. */
export const nameOf = (s: string) => {
  const l = readLine(s);
  return 'name' in l ? l.name : '';
};
/** Only the price or offer. */
export const dealOf = (s: string) => {
  const l = readLine(s);
  return 'deal' in l ? l.deal : '';
};

/** In this ad, is a product's price below its name ("after") or above it ("before")? */
export type PricePlace = 'after' | 'before';

export function parseAd(text: string, place?: PricePlace): { items: SaleItem[]; place: PricePlace } {
  const lines = text.split(/\r?\n/).map(readLine);
  const at = place ?? guessPlace(lines);
  // Walking upward turns "price first" ads into "name first" ones.
  const walk = at === 'after' ? lines : [...lines].reverse();

  const items = new Map<string, SaleItem>();
  const add = (name: string, deal: string) => {
    const key = name.toLowerCase();
    if (!items.has(key)) items.set(key, { name, deal: deal.slice(0, 60).trim() });
  };
  const join = (parts: string[]) => (at === 'after' ? parts : [...parts].reverse()).join(' ');

  let names: string[] = [];
  let deals: string[] = [];
  let gap = false;
  const flush = () => {
    if (names.length && deals.length) add(join(names), join(deals));
    if (deals.length) names = [];
    deals = [];
  };
  for (const l of walk) {
    if (l.kind === 'blank') gap = true;
    if (l.kind === 'blank' || l.kind === 'noise') continue;
    if (l.kind === 'deal') {
      deals.push(l.deal);
      gap = false;
      continue;
    }
    flush();
    if (l.kind === 'both') {
      add(l.name, l.deal);
      names = [];
    } else {
      // A long name can wrap onto a second line. Anything further away is a heading.
      names = gap ? [l.name] : [...names, l.name].slice(-2);
    }
    gap = false;
  }
  flush();
  return { items: at === 'after' ? [...items.values()] : [...items.values()].reverse(), place: at };
}

function guessPlace(lines: Line[]): PricePlace {
  let score = 0;
  let block: string[] = [];
  const close = () => {
    const first = block[0];
    const last = block[block.length - 1];
    if (first === 'name' && last === 'deal') score++;
    if (first === 'deal' && last === 'name') score--;
    block = [];
  };
  for (const l of lines) {
    if (l.kind === 'blank') close();
    else if (l.kind === 'name' || l.kind === 'deal') block.push(l.kind);
  }
  close();
  return score < 0 ? 'before' : 'after';
}

// ---------- Sale dates ----------

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/** Every date in the text. A date without a year is the one nearest to `from`. */
function findDates(text: string, from: string): string[] {
  const out: string[] = [];
  const push = (m: number, d: number, y?: string) => {
    if (m < 1 || m > 12 || d < 1 || d > 31) return;
    if (y) return void out.push(toISODate(new Date(Number(y.length === 2 ? `20${y}` : y), m - 1, d)));
    const year = Number(from.slice(0, 4));
    const near = [year - 1, year, year + 1]
      .map((yy) => new Date(yy, m - 1, d))
      .sort((a, b) => Math.abs(+a - Date.parse(from)) - Math.abs(+b - Date.parse(from)))[0];
    out.push(toISODate(near));
  };
  const re = /\b(\d{1,2})\/(\d{1,2})(?:\/(\d{4}|\d{2}))?\b|\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?(?:\s*[-–]\s*(\d{1,2})(?!\d|\/))?(?:,?\s+(20\d{2}))?/gi;
  for (const m of text.matchAll(re)) {
    if (m[1]) push(Number(m[1]), Number(m[2]), m[3]);
    else push(MONTHS.indexOf(m[4].toLowerCase()) + 1, Number(m[6] ?? m[5]), m[7]);
  }
  return out;
}

/** The end of the sale, if a line of the ad gives a date range or says "through". */
export function findSaleEnd(text: string, today: string): string | null {
  const limit = addDays(today, 60);
  for (const line of text.split(/\r?\n/)) {
    if (line.length > 200 || !/valid|through|thru|ends?\b|until|expires?|[\d a-z][-–][\d a-z]/i.test(line)) continue;
    const dates = findDates(line, today);
    const end = dates[dates.length - 1];
    const worded = /valid|through|thru|ends?\b|until|expires?/i.test(line);
    const range = dates.length > 1 || /[a-z]\.?\s+\d{1,2}\s*[-–]\s*\d{1,2}/i.test(line);
    if (end && (worded || range) && end >= today && end <= limit) return end;
  }
  return null;
}

/** Best guess when the ad doesn't say: Target ends Saturday, Lunds & Byerlys Wednesday. Costco varies, so two weeks. */
export function usualSaleEnd(store: Store, today: string): string {
  if (store === 'costco') return addDays(today, 14);
  return addDays(today, ((store === 'target' ? 6 : 3) - weekday(today) + 7) % 7);
}

// ---------- Matching ----------

/** Words that don't change what the food is. */
const PLAIN = new Set([
  'a', 'and', 'or', 'of', 'the', 'with', 'fresh', 'large', 'small', 'medium', 'extra', 'boneless', 'skinless', 'organic', 'lean', 'low', 'sodium',
  'reduced', 'unsalted', 'salted', 'ripe', 'whole', 'family', 'value', 'size',
]);
/** Words that turn an ingredient into another product, e.g. "potato" -> "potato chips". */
const MADE_INTO = new Set([
  'chip', 'cracker', 'cookie', 'candy', 'soda', 'drink', 'juice', 'tea', 'snack', 'bar', 'bite', 'sauce', 'soup', 'broth', 'stock', 'dressing',
  'bread', 'breaded', 'bun', 'roll', 'cake', 'pie', 'muffin', 'powder', 'nugget', 'ring', 'strip', 'patty', 'pizza', 'casserole', 'ravioli', 'meatball',
  'seasoning', 'flavored', 'dip', 'spread', 'jam', 'jelly', 'salad', 'kit', 'frozen', 'fries', 'hash', 'stuffed', 'jerky', 'dog', 'cat', 'food',
  'shampoo', 'soap', 'lotion', 'candle', 'ice', 'gum', 'popcorn', 'cereal', 'burrito', 'hummus', 'noodle', 'oil', 'vinegar', 'paste', 'butter', 'baking', 'plant', 'pot', 'toy',
]);

function singular(w: string): string {
  if (w.length > 4 && w.endsWith('ies')) return `${w.slice(0, -3)}y`;
  if (/(?:oes|shes|ches|xes)$/.test(w)) return w.slice(0, -2);
  return w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w;
}

function words(s: string): string[] {
  s = s.toLowerCase().replace(/mayonnaise/g, 'mayo');
  if (/\b(?:paper|tissue|foil)\b/.test(s)) s = s.replace(/\brolls?\b/g, ''); // not the kind you eat
  return (s.replace(/['’]/g, '').match(/[a-zà-ÿ]+/g) ?? [])
    .filter((w) => !PLAIN.has(w) && !canonicalUnit(w) && w !== 'ct' && w !== 'pk')
    .map(singular);
}

/** Is this sale item the same food as something on the list? Leans towards missing one over a wrong match. */
export function isSameFood(listName: string, saleName: string): boolean {
  if (oneFood(listName, saleName)) return true;
  // Ads group products: "Daisy Sour Cream and Dips". One word alone is too vague to look for in a part.
  return words(listName).length > 1 && saleName.split(/\s+(?:and|or|&)\s+|,\s*/i).some((part) => oneFood(listName, part));
}

function oneFood(listName: string, saleName: string): boolean {
  const want = words(listName);
  const sale = words(saleName);
  if (!want.length || !sale.length) return false;
  if (sale.some((w) => MADE_INTO.has(w) && !want.includes(w))) return false;
  if (want.length > 1 && ` ${sale.join(' ')} `.includes(` ${want.join(' ')} `)) return true;
  const a = aisleFor(listName);
  const b = aisleFor(saleName);
  if (a !== b && a !== 'other' && b !== 'other') return false;
  // "chicken thighs" is in "Good & Gather Chicken Thighs"; "yellow onion" is one of the "Onions".
  return want.every((w) => sale.includes(w)) || (sale.includes(want[want.length - 1]) && sale.every((w) => want.includes(w)));
}

export const currentAds = (ads: StoreAd[], date: string) => ads.filter((a) => a.validTo >= date);

/** At most one deal per store: the one whose name has the fewest extra words. */
export function salesFor(listName: string, ads: StoreAd[], date: string): SaleMatch[] {
  return currentAds(ads, date).flatMap((ad) => {
    const best = ad.items
      .filter((i) => isSameFood(listName, i.name))
      .sort((x, y) => words(x.name).length - words(y.name).length)[0];
    return best ? [{ ...best, store: ad.store }] : [];
  });
}

/** How many of a recipe's (non-staple) ingredients are on sale. The planner can use this as a weight boost. */
export function saleScore(r: Recipe, ads: StoreAd[], date: string): number {
  return r.ingredients.filter((i) => !i.pantryStaple && salesFor(i.name, ads, date).length).length;
}
