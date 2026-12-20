import type { Ingredient } from '../types';
import { parseIngredient } from './ingredientParser';

export interface PastedRecipe {
  title: string;
  description?: string;
  ingredients: Ingredient[];
  /** The raw ingredient lines, so the form can show and edit them. */
  ingredientLines: string[];
  steps: string[];
  prepTime?: number;
  cookTime?: number;
  servings?: number;
  sourceUrl?: string;
}

const ING_HEAD = /^(?:#+\s*)?(ingredients?|what you(?:'|’)ll need|you(?:'|’)ll need|shopping list)\s*:?\s*$/i;
const STEP_HEAD = /^(?:#+\s*)?(directions?|instructions?|method|steps|preparation|how to make it|to make)\s*:?\s*$/i;
const OTHER_HEAD = /^(?:#+\s*)?(notes?|nutrition(?: facts)?|tips?|equipment|storage|serving suggestions?)\s*:?\s*$/i;
const BULLET = /^\s*(?:[-*•·▢□☐◦‣]|\d+[.)]|step\s*\d+\s*[:.)-]?)\s*/i;
const STARTS_WITH_QTY = /^\s*(?:[-*•·▢□☐◦‣]\s*)?(?:\d|[½⅓⅔¼¾⅛⅜⅝⅞])/;

/** "1 hr 15 min", "45 minutes", "1 hour" -> minutes */
export function parseDuration(s: string): number | undefined {
  let total = 0;
  let found = false;
  const h = s.match(/(\d+(?:\.\d+)?)\s*(?:h|hr|hrs|hour|hours)\b/i);
  const m = s.match(/(\d+)\s*(?:m|min|mins|minute|minutes)\b/i);
  if (h) { total += Number(h[1]) * 60; found = true; }
  if (m) { total += Number(m[1]); found = true; }
  return found ? Math.round(total) : undefined;
}

function stripBullet(line: string) {
  return line.replace(BULLET, '').trim();
}

/**
 * Parse recipe text copied from a website or a text message using simple rules:
 * headings like "Ingredients" and "Directions", numbered or bulleted lines, and
 * "Prep time" / "Serves" lines.
 */
export function parsePastedRecipe(text: string): PastedRecipe {
  const lines = text.split(/\r?\n/).map((l) => l.replace(/\u00a0/g, ' ').trim());
  const out: PastedRecipe = { title: '', ingredients: [], ingredientLines: [], steps: [] };
  const intro: string[] = [];
  let mode: 'intro' | 'ingredients' | 'steps' | 'other' = 'intro';
  let sawHeadings = false;
  let total: number | undefined;

  for (const line of lines) {
    if (!line) continue;

    const url = line.match(/https?:\/\/\S+/);
    if (url && !out.sourceUrl) {
      out.sourceUrl = url[0];
      if (line === url[0]) continue;
    }

    // Metadata lines, anywhere in the text.
    const meta = line.match(/^(prep(?:aration)?|cook(?:ing)?|total|active|hands-on)\s*time\s*:?\s*(.+)$/i);
    if (meta) {
      const mins = parseDuration(meta[2]);
      const kind = meta[1].toLowerCase();
      if (mins !== undefined) {
        if (kind.startsWith('prep') || kind === 'active' || kind === 'hands-on') out.prepTime = mins;
        else if (kind.startsWith('cook')) out.cookTime = mins;
        else total = mins;
      }
      continue;
    }
    const serves = line.match(/^(?:serves|servings|yield|yields|makes)\s*:?\s*(\d+)/i);
    if (serves) {
      out.servings = Number(serves[1]);
      continue;
    }

    if (ING_HEAD.test(line)) { mode = 'ingredients'; sawHeadings = true; continue; }
    if (STEP_HEAD.test(line)) { mode = 'steps'; sawHeadings = true; continue; }
    if (OTHER_HEAD.test(line)) { mode = 'other'; continue; }

    if (!out.title && mode === 'intro') {
      out.title = line.replace(/^#+\s*/, '');
      continue;
    }

    if (mode === 'ingredients') {
      out.ingredientLines.push(line.replace(/^[-*•·▢□☐◦‣]\s*/, ''));
    } else if (mode === 'steps') {
      const step = stripBullet(line);
      if (step) out.steps.push(step);
    } else if (mode === 'intro') {
      intro.push(line);
    }
  }

  // No headings: guess. Short lines that start with a number or bullet are
  // ingredients; numbered sentences and longer lines are steps.
  if (!sawHeadings) {
    for (const line of intro) {
      const isNumberedStep = /^\s*(?:\d+[.)]|step\s*\d+)/i.test(line);
      const looksLikeIngredient =
        !isNumberedStep && line.length <= 80 && (STARTS_WITH_QTY.test(line) || /^[-*•·▢□☐◦‣]/.test(line));
      if (looksLikeIngredient) out.ingredientLines.push(line.replace(/^[-*•·▢□☐◦‣]\s*/, ''));
      else if (isNumberedStep || line.length > 80 || out.ingredientLines.length) out.steps.push(stripBullet(line));
      else out.description = [out.description, line].filter(Boolean).join(' ');
    }
  } else if (intro.length) {
    out.description = intro.join(' ');
  }

  if (total !== undefined) {
    if (out.prepTime === undefined && out.cookTime === undefined) {
      out.prepTime = Math.min(15, total);
      out.cookTime = total - out.prepTime;
    } else if (out.cookTime === undefined) out.cookTime = Math.max(0, total - (out.prepTime ?? 0));
    else if (out.prepTime === undefined) out.prepTime = Math.max(0, total - out.cookTime);
  }

  out.ingredients = out.ingredientLines.map(parseIngredient).filter((i): i is Ingredient => i !== null);
  if (!out.title) out.title = 'Pasted recipe';
  return out;
}
