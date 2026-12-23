// Read a recipe out of a web page. Recipe sites describe each recipe in a hidden block of
// data for search engines (schema.org "Recipe" as JSON-LD), so no AI or per-site rules are needed.
import type { Ingredient, Recipe } from '../types';
import { isPantryStaple, parseIngredient } from './ingredientParser';
import { parseDuration } from './pasteParser';

type Json = Record<string, unknown>;

const isObject = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);
const asList = (v: unknown): unknown[] => (Array.isArray(v) ? v : v === undefined || v === null ? [] : [v]);

/** Recipe fields for the edit form, or null if the page has no recipe data. */
export function parseRecipePage(html: string, pageUrl: string): Partial<Recipe> | null {
  const found = readJsonLd(html).flatMap((block) => findRecipes(block));
  // Some pages also list related recipes, which are only a name and a link.
  const best = found.map(toDraft).sort((a, b) => fullness(b) - fullness(a))[0];
  if (!best || !best.title || !best.ingredients?.length) return null;
  return { ...best, sourceUrl: pageUrl };
}

const fullness = (r: Partial<Recipe>) => (r.ingredients?.length ? 2 : 0) + (r.steps?.length ? 1 : 0);

function readJsonLd(html: string): unknown[] {
  const out: unknown[] = [];
  for (const m of html.matchAll(/<script\b[^>]*\bapplication\/ld(?:\+|&#0*43;|&#x0*2b;)json\b[^>]*>([\s\S]*?)<\/script\s*>/gi)) {
    const text = m[1].replace(/^\s*(?:<!--|\/\/\s*<!\[CDATA\[|<!\[CDATA\[)/, '').replace(/(?:-->|(?:\/\/\s*)?\]\]>)\s*$/, '');
    try {
      out.push(JSON.parse(text));
    } catch {
      try {
        // Line breaks and tabs typed straight into a value are the usual mistake.
        out.push(JSON.parse(text.replace(/[\u0000-\u001f]+/g, ' ')));
      } catch {
        // Not readable; another block may still hold the recipe.
      }
    }
  }
  return out;
}

const hasType = (o: Json, type: string) =>
  asList(o['@type']).some((t) => typeof t === 'string' && t.replace(/^.*[/:]/, '').toLowerCase() === type);

/** Recipes can sit at the top, in a list, or inside "@graph", "mainEntity" and the like. */
function findRecipes(v: unknown, depth = 0): Json[] {
  if (depth > 8) return [];
  if (Array.isArray(v)) return v.flatMap((x) => findRecipes(x, depth + 1));
  if (!isObject(v)) return [];
  if (hasType(v, 'recipe')) return [v];
  return Object.values(v).flatMap((x) => findRecipes(x, depth + 1));
}

function toDraft(r: Json): Partial<Recipe> {
  const lines = asList(r.recipeIngredient ?? r.ingredients).flatMap(textLines).map(tidyIngredient);
  const ingredients = lines.map(parseIngredient).filter((i): i is Ingredient => i !== null);
  const title = plain(r.name) || plain(r.headline);
  const { prepTime, cookTime, waiting } = times(r);
  return {
    title,
    description: plain(r.description) || undefined,
    prepTime,
    cookTime,
    servings: servings(r.recipeYield ?? r.yield),
    ingredients,
    steps: steps(r.recipeInstructions),
    tags: [],
    mainProtein: guessProtein(title, ingredients),
    notes: waiting ? `Cook time includes ${waiting} min of waiting, such as resting or marinating.` : undefined,
    source: 'web',
  };
}

/** Some sites add what each item cost, "(boneless, skinless $6.21*)", or put notes inside notes. */
function tidyIngredient(line: string): string {
  return line
    .replace(/[,;]?\s*\$\d+(?:\.\d+)?\**/g, '')
    .replace(/\(([^()]*)\(([^()]*)\)\s*\)/g, '($1$2)')
    .replace(/\(\s*\)/g, '')
    .trim();
}

// ---------- Text ----------

const ENTITIES: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', deg: '°', ndash: '–', mdash: '—', frasl: '/',
  lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', hellip: '…', frac12: '½', frac14: '¼', frac34: '¾', times: '×',
  eacute: 'é', egrave: 'è', ecirc: 'ê', ntilde: 'ñ', ccedil: 'ç', uuml: 'ü', ouml: 'ö', auml: 'ä', iacute: 'í', aacute: 'á', oacute: 'ó',
};

function decode(s: string): string {
  return s.replace(/&(?:#(\d+)|#x([\da-f]+)|([a-z]+\d*));/gi, (all, dec?: string, hex?: string, name?: string) => {
    if (name) return ENTITIES[name] ?? ENTITIES[name.toLowerCase()] ?? all;
    const code = dec ? Number(dec) : parseInt(hex!, 16);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
  });
}

/** Text without HTML, one entry per line. Sites often escape twice ("&amp;#39;"), so decode twice. */
function textLines(v: unknown): string[] {
  if (typeof v === 'number') return [String(v)];
  if (typeof v !== 'string') return [];
  const text = decode(decode(v))
    .replace(/<(?:br|\/?(?:p|li|ol|ul|div|h\d))\b[^>]*>/gi, '\n')
    .replace(/<\/?[a-z][^>]*>/gi, '');
  return text
    .split(/[\r\n]+/)
    .map((l) => l.replace(/[\s\u200b\ufeff]+/g, ' ').trim())
    .filter(Boolean);
}

const plain = (v: unknown): string => textLines(asList(v)[0]).join(' ');

// ---------- Steps ----------

function steps(v: unknown): string[] {
  return asList(v)
    .flatMap((s): string[] => {
      if (!isObject(s)) return textLines(s);
      const inner = s.itemListElement ?? s.steps;
      // A step's own text says it all; its parts only repeat it. A section has parts but no text.
      const own = textLines(s.text);
      if (own.length) return [own.join(' ')];
      if (inner !== undefined) return steps(inner);
      if (isObject(s.item)) return steps(s.item);
      return textLines(s.name ?? s.description);
    })
    .map((s) => s.replace(/^(?:step\s*\d+\s*[:.)-]?|\d+[.)])\s+/i, ''))
    .filter((s) => s && !/^(?:step\s*)?\d+[.):]?$/i.test(s));
}

// ---------- Times and servings ----------

/** "PT1H30M", "P0DT0H45M" or "45 minutes" -> minutes. Missing, unreadable or zero -> undefined. */
export function readTime(v: unknown): number | undefined {
  const s = plain(v);
  const iso = s.match(/^P(?:(\d+(?:\.\d+)?)D)?(?:T(?:(\d+(?:\.\d+)?)H)?(?:(\d+(?:\.\d+)?)M)?(?:(\d+(?:\.\d+)?)S)?)?$/i);
  const n = iso
    ? Number(iso[1] ?? 0) * 1440 + Number(iso[2] ?? 0) * 60 + Number(iso[3] ?? 0) + Number(iso[4] ?? 0) / 60
    : parseDuration(s);
  return n ? Math.round(n) : undefined;
}

function times(r: Json): { prepTime?: number; cookTime?: number; waiting?: number } {
  const prep = readTime(r.prepTime);
  const cook = readTime(r.cookTime) ?? readTime(r.performTime);
  const total = readTime(r.totalTime);
  if (total === undefined) return { prepTime: prep, cookTime: cook };
  if (prep === undefined && cook === undefined) {
    const p = Math.min(15, total);
    return { prepTime: p, cookTime: total - p };
  }
  if (prep === undefined) return { prepTime: Math.max(0, total - cook!), cookTime: cook };
  if (cook === undefined) return { prepTime: prep, cookTime: Math.max(0, total - prep) };
  // The planner adds prep and cook to see what fits a night, so waiting has to count too.
  const waiting = total - prep - cook;
  return waiting > 0 ? { prepTime: prep, cookTime: cook + waiting, waiting } : { prepTime: prep, cookTime: cook };
}

/** 4, "4 servings" or ["6", "6 bowls"] -> a number. "24 cookies" isn't a number of people. */
function servings(v: unknown): number | undefined {
  const texts = asList(v).map(plain);
  const people = texts.find((t) => /\d/.test(t) && /serv|people|person|portion/i.test(t)) ?? texts.find((t) => /^\d+(?:\s*(?:-|–|to)\s*\d+)?$/.test(t));
  const n = Number(people?.match(/\d+/)?.[0]);
  return n >= 1 && n <= 50 ? n : undefined;
}

// ---------- Main protein ----------

const PROTEINS: [string, RegExp][] = [
  ['chicken', /\bchicken\b/],
  ['turkey', /\bturkey\b/],
  ['beef', /\b(?:beef|steaks?|brisket|sirloin)\b/],
  ['pork', /\b(?:pork|ham|sausages?|bacon|prosciutto)\b/],
  ['shrimp', /\b(?:shrimp|prawns?)\b/],
  ['fish', /\b(?:fish|salmon|cod|tilapia|tuna|halibut|trout|mahi|walleye)\b/],
  ['tofu', /\btofu\b/],
];
const NOT_PROTEIN = /\b(?:broth|stock|bouillon|seasoning|sauce|soup|gravy)\b/;

/** The planner spaces out proteins, so fill in the obvious ones. The title wins over the ingredients. */
function guessProtein(title: string, ingredients: Ingredient[]): string | undefined {
  const match = (s: string) => PROTEINS.find(([, re]) => re.test(s))?.[0];
  const fromTitle = match(title.toLowerCase());
  if (fromTitle) return fromTitle;
  const names = ingredients.filter((i) => !isPantryStaple(i.name)).map((i) => i.name).filter((n) => !NOT_PROTEIN.test(n));
  // By ingredient order, because sites list the main one early.
  return names.map(match).find(Boolean);
}
