import type { Ingredient } from '../types';

/** Canonical unit -> spellings we accept (lowercase, without trailing period). */
const UNIT_ALIASES: Record<string, string[]> = {
  tsp: ['tsp', 'tsps', 't', 'teaspoon', 'teaspoons'],
  tbsp: ['tbsp', 'tbsps', 'tbs', 'tbl', 'tablespoon', 'tablespoons', 'T'],
  cup: ['cup', 'cups', 'c'],
  'fl oz': ['fl oz', 'fluid ounce', 'fluid ounces'],
  oz: ['oz', 'ounce', 'ounces'],
  lb: ['lb', 'lbs', 'pound', 'pounds'],
  g: ['g', 'gram', 'grams'],
  kg: ['kg', 'kilogram', 'kilograms'],
  ml: ['ml', 'milliliter', 'milliliters', 'millilitre', 'millilitres'],
  l: ['l', 'liter', 'liters', 'litre', 'litres'],
  pint: ['pint', 'pints', 'pt'],
  quart: ['quart', 'quarts', 'qt'],
  gallon: ['gallon', 'gallons', 'gal'],
  pinch: ['pinch', 'pinches'],
  dash: ['dash', 'dashes'],
  clove: ['clove', 'cloves'],
  can: ['can', 'cans'],
  jar: ['jar', 'jars'],
  package: ['package', 'packages', 'pkg', 'pkgs', 'packet', 'packets'],
  bag: ['bag', 'bags'],
  box: ['box', 'boxes'],
  bunch: ['bunch', 'bunches'],
  head: ['head', 'heads'],
  slice: ['slice', 'slices'],
  stick: ['stick', 'sticks'],
  sprig: ['sprig', 'sprigs'],
  stalk: ['stalk', 'stalks'],
  piece: ['piece', 'pieces'],
  handful: ['handful', 'handfuls'],
  ear: ['ear', 'ears'],
};

const UNIT_LOOKUP = new Map<string, string>();
// Case-sensitive "T" means tablespoon and "t" teaspoon; everything else is case-insensitive.
for (const [canon, spellings] of Object.entries(UNIT_ALIASES)) {
  for (const s of spellings) {
    if (s === 'T' || s === 't') continue;
    UNIT_LOOKUP.set(s.toLowerCase(), canon);
  }
}

/** Return the canonical unit for a spelling, or undefined if it isn't a unit. */
export function canonicalUnit(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  const s = raw.trim().replace(/\.$/, '');
  if (s === 'T') return 'tbsp';
  if (s === 't') return 'tsp';
  return UNIT_LOOKUP.get(s.toLowerCase());
}

const UNICODE_FRACTIONS: Record<string, number> = {
  '½': 0.5, '⅓': 1 / 3, '⅔': 2 / 3, '¼': 0.25, '¾': 0.75, '⅕': 0.2, '⅖': 0.4, '⅗': 0.6,
  '⅘': 0.8, '⅙': 1 / 6, '⅚': 5 / 6, '⅛': 0.125, '⅜': 0.375, '⅝': 0.625, '⅞': 0.875,
};

const NUM = String.raw`(?:\d+\s+\d+\/\d+|\d+\/\d+|\d+(?:\.\d+)?(?:\s*[½⅓⅔¼¾⅕⅖⅗⅘⅙⅚⅛⅜⅝⅞])?|[½⅓⅔¼¾⅕⅖⅗⅘⅙⅚⅛⅜⅝⅞])`;
const QTY_RE = new RegExp(String.raw`^(${NUM})(?:\s*(?:-|–|to)\s*(${NUM}))?\s*`);

export function parseNumber(s: string): number | undefined {
  s = s.trim();
  let total = 0;
  let matched = false;
  for (const ch of Object.keys(UNICODE_FRACTIONS)) {
    if (s.includes(ch)) {
      total += UNICODE_FRACTIONS[ch];
      s = s.replace(ch, '').trim();
      matched = true;
    }
  }
  if (s) {
    const mixed = s.match(/^(\d+)\s+(\d+)\/(\d+)$/);
    const frac = s.match(/^(\d+)\/(\d+)$/);
    if (mixed) total += Number(mixed[1]) + Number(mixed[2]) / Number(mixed[3]);
    else if (frac) total += Number(frac[1]) / Number(frac[2]);
    else if (/^\d+(\.\d+)?$/.test(s)) total += Number(s);
    else return undefined;
    matched = true;
  }
  return matched && Number.isFinite(total) ? total : undefined;
}

/** Words that describe preparation or size; moved from the name into the note. */
const DESCRIPTORS = new Set([
  'large', 'small', 'medium', 'big', 'fresh', 'freshly', 'chopped', 'diced', 'minced', 'sliced', 'thinly',
  'finely', 'roughly', 'coarsely', 'grated', 'shredded', 'crushed', 'peeled', 'cubed', 'halved', 'quartered',
  'softened', 'melted', 'divided', 'packed', 'heaping', 'trimmed', 'rinsed', 'drained', 'beaten', 'cooked',
  'uncooked', 'crumbled', 'optional', 'room-temperature', 'boneless', 'skinless', 'bone-in', 'skin-on',
]);

const PACKAGED = new Set(['can', 'jar', 'package', 'bag', 'box']);

const PANTRY_STAPLES = [
  'salt', 'kosher salt', 'sea salt', 'pepper', 'black pepper', 'salt and pepper', 'ground black pepper',
  'freshly ground black pepper', 'kosher salt and black pepper', 'kosher salt and freshly ground black pepper',
  'salt and freshly ground black pepper', 'salt and black pepper', 'olive oil', 'extra virgin olive oil', 'extra-virgin olive oil', 'vegetable oil', 'canola oil', 'oil', 'cooking spray', 'water',
  'sugar', 'brown sugar', 'flour', 'all-purpose flour', 'baking soda', 'baking powder', 'garlic powder',
  'onion powder', 'paprika', 'smoked paprika', 'cumin', 'ground cumin', 'chili powder', 'dried oregano',
  'oregano', 'red pepper flakes', 'cinnamon', 'vanilla extract', 'soy sauce', 'vinegar', 'white vinegar',
  'cornstarch', 'ice', 'butter', 'honey', 'ketchup', 'mustard', 'italian seasoning', 'dried thyme',
];
const STAPLE_SET = new Set(PANTRY_STAPLES);

export function isPantryStaple(name: string): boolean {
  return STAPLE_SET.has(name.toLowerCase().trim());
}

export function normalizeName(name: string): string {
  return name
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/^[\s,.;:-]+|[\s,.;:-]+$/g, '')
    .trim();
}

/**
 * Parse one ingredient line, e.g. "2 lb chicken thighs, diced"
 * -> { quantity: 2, unit: "lb", name: "chicken thighs", note: "diced" }.
 */
export function parseIngredient(line: string): Ingredient | null {
  let s = line
    .trim()
    .replace(/^[-*•·▢□☐◦‣]+\s*/, '') // bullets and recipe-site checkboxes
    .replace(/\s+/g, ' ');
  if (!s) return null;

  const notes: string[] = [];
  let quantity: number | undefined;
  let unit: string | undefined;

  const q = s.match(QTY_RE);
  if (q) {
    quantity = parseNumber(q[1]);
    if (q[2]) notes.push(`${q[1].trim()}–${q[2].trim()}`);
    s = s.slice(q[0].length);
  }

  // Parenthetical right after the quantity, e.g. "1 (15 oz) can black beans"
  const paren = s.match(/^\(([^)]*)\)\s*/);
  if (paren) {
    notes.push(paren[1].trim());
    s = s.slice(paren[0].length);
  }

  // A size joined to its unit, e.g. "1 28-ounce can crushed tomatoes"
  const size = s.match(/^(\d+(?:\.\d+)?)-(ounce|oz|pound|lb|gram|g)\.?\s+/i);
  if (quantity !== undefined && size) {
    notes.push(`${size[1]} ${size[2]}`);
    s = s.slice(size[0].length);
  }
  // A second measure after a slash, e.g. "200g/7oz flour": keep the first.
  s = s.replace(/^([a-z]+)\/[\d.½¼¾]+\s*[a-z]+\s+/i, (all, first: string) => (canonicalUnit(first) ? `${first} ` : all));

  // Unit: try two-word units first ("fl oz"), then one word.
  const words = s.split(' ');
  if (words.length > 1 || quantity !== undefined) {
    const two = words.slice(0, 2).join(' ');
    if (words.length > 2 && canonicalUnit(two)) {
      unit = canonicalUnit(two);
      words.splice(0, 2);
    } else if (words.length > 1 && canonicalUnit(words[0])) {
      unit = canonicalUnit(words[0]);
      words.splice(0, 1);
    }
  }
  // "15 oz can black beans" is one can, not 15 oz of "can black beans".
  const pack = words.length > 1 ? canonicalUnit(words[0]) : undefined;
  if (quantity !== undefined && (unit === 'oz' || unit === 'g') && pack && PACKAGED.has(pack)) {
    notes.push(`${q![1].trim()} ${unit}`);
    quantity = 1;
    unit = pack;
    words.splice(0, 1);
  }
  s = words.join(' ');

  // Parenthetical after the unit, e.g. "1 can (15 oz) black beans"
  const paren2 = s.match(/^\(([^)]*)\)\s*/);
  if (paren2) {
    notes.push(paren2[1].trim());
    s = s.slice(paren2[0].length);
  }
  s = s.replace(/^of\s+/i, '');

  // Any other parentheticals go into the note.
  s = s.replace(/\(([^)]*)\)/g, (_m, inner: string) => {
    notes.push(inner.trim());
    return '';
  });

  // "boneless, skinless chicken thighs": commas between describing words don't start a note.
  for (let c = s.indexOf(','); c > 0; c = s.indexOf(',')) {
    const before = s.slice(0, c).trim().toLowerCase().split(' ');
    if (!s.slice(c + 1).trim() || !before.every((w) => DESCRIPTORS.has(w))) break;
    s = `${s.slice(0, c)} ${s.slice(c + 1).trim()}`;
  }

  // Everything after the first comma is a note.
  let rest = '';
  const comma = s.indexOf(',');
  if (comma >= 0) {
    rest = s.slice(comma + 1).trim();
    s = s.slice(0, comma);
  }

  // "to taste", "for serving" etc. at the end of the name.
  const tail = s.match(/\s+(to taste|for serving|for garnish|as needed|optional)$/i);
  if (tail) {
    notes.push(tail[1].toLowerCase());
    s = s.slice(0, tail.index);
  }

  // Move leading descriptors ("large", "fresh", "finely chopped") into the note.
  const nameWords = s.trim().split(' ').filter(Boolean);
  const lead: string[] = [];
  // Packaged goods keep them: "1 can diced tomatoes" is a product, not a prep step.
  const packaged = unit !== undefined && PACKAGED.has(unit);
  while (!packaged && nameWords.length > 1 && DESCRIPTORS.has(nameWords[0].toLowerCase().replace(/,$/, ''))) {
    lead.push(nameWords.shift()!.toLowerCase().replace(/,$/, ''));
  }
  if (lead.length) notes.unshift(lead.join(' '));
  if (rest) notes.push(rest);

  const name = normalizeName(nameWords.join(' '));
  if (!name) return null;

  const ing: Ingredient = { name };
  if (quantity !== undefined) ing.quantity = round(quantity);
  if (unit) ing.unit = unit;
  const note = notes.filter(Boolean).join('; ');
  if (note) ing.note = note;
  if (isPantryStaple(name)) ing.pantryStaple = true;
  return ing;
}

export function parseIngredients(text: string): Ingredient[] {
  return text
    .split(/\r?\n/)
    .map(parseIngredient)
    .filter((i): i is Ingredient => i !== null);
}

function round(n: number) {
  return Math.round(n * 1000) / 1000;
}

const NICE_FRACTIONS: [number, string][] = [
  [0.125, '1/8'], [0.25, '1/4'], [1 / 3, '1/3'], [0.375, '3/8'], [0.5, '1/2'],
  [0.625, '5/8'], [2 / 3, '2/3'], [0.75, '3/4'], [0.875, '7/8'],
];

/** 1.5 -> "1 1/2", 0.333 -> "1/3", 2.2 -> "2.2" */
export function formatQuantity(n: number): string {
  const whole = Math.floor(n + 1e-9);
  const frac = n - whole;
  if (frac < 0.02) return String(whole);
  if (frac > 0.98) return String(whole + 1);
  for (const [v, label] of NICE_FRACTIONS) {
    if (Math.abs(frac - v) < 0.02) return whole ? `${whole} ${label}` : label;
  }
  return String(Math.round(n * 100) / 100);
}

const PLURAL: Record<string, string> = {
  cup: 'cups', can: 'cans', clove: 'cloves', slice: 'slices', stick: 'sticks', sprig: 'sprigs', stalk: 'stalks',
  piece: 'pieces', ear: 'ears', bag: 'bags', box: 'boxes', jar: 'jars', package: 'packages', bunch: 'bunches',
  head: 'heads', pint: 'pints', quart: 'quarts', gallon: 'gallons', pinch: 'pinches', dash: 'dashes', handful: 'handfuls',
};

/** "2 cup" reads as "2 cups"; abbreviations like lb and tbsp stay as they are. */
export function displayUnit(unit: string, quantity?: number): string {
  return quantity !== undefined && quantity > 1 ? PLURAL[unit] ?? unit : unit;
}

export function formatAmount(quantity?: number, unit?: string): string {
  const parts: string[] = [];
  if (quantity !== undefined) parts.push(formatQuantity(quantity));
  if (unit) parts.push(displayUnit(unit, quantity));
  return parts.join(' ');
}

/** Back to one editable line, e.g. "2 lb chicken thighs, diced". */
export function formatIngredient(i: Ingredient): string {
  const amt = formatAmount(i.quantity, i.unit);
  return [amt, i.name].filter(Boolean).join(' ') + (i.note ? `, ${i.note}` : '');
}
