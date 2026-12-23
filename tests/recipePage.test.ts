import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanPageUrl, importRecipe } from '../src/api/importPage';
import { parseRecipePage, readTime } from '../src/lib/recipePage';
import worker, { type Env } from '../worker/index';
import { publicUrl } from '../worker/page';

const URL_ = 'https://food.example/chicken-tacos';
const page = (data: unknown, attrs = 'type="application/ld+json"') =>
  `<html><head><title>x</title><script ${attrs}>${typeof data === 'string' ? data : JSON.stringify(data)}</script></head></html>`;
const recipe = (extra = {}) => ({
  '@context': 'https://schema.org', '@type': 'Recipe', name: 'Chicken Tacos', recipeYield: ['4', '4 servings'],
  prepTime: 'PT10M', cookTime: 'PT20M', totalTime: 'PT30M',
  recipeIngredient: ['1 ½ pounds chicken thighs, diced', '8 corn tortillas', '1 teaspoon salt'],
  recipeInstructions: [{ '@type': 'HowToStep', text: 'Cook the chicken.' }, { '@type': 'HowToStep', text: 'Fill the tortillas.' }],
  ...extra,
});
const parse = (extra = {}) => parseRecipePage(page(recipe(extra)), URL_)!;

afterEach(() => vi.unstubAllGlobals());

describe('parseRecipePage', () => {
  it('reads a recipe into the fields the app uses', () => {
    expect(parse()).toMatchObject({
      title: 'Chicken Tacos', prepTime: 10, cookTime: 20, servings: 4, mainProtein: 'chicken', source: 'web', sourceUrl: URL_,
      steps: ['Cook the chicken.', 'Fill the tortillas.'],
    });
    expect(parse().ingredients![0]).toMatchObject({ quantity: 1.5, unit: 'lb', name: 'chicken thighs', note: 'diced' });
  });
  it('finds it inside @graph, lists and mainEntity, with several types', () => {
    const r = recipe({ '@type': ['Recipe', 'NewsArticle'] });
    for (const data of [{ '@graph': [{ '@type': 'WebPage' }, r] }, [r], { '@type': 'WebPage', mainEntity: r }]) {
      expect(parseRecipePage(page(data), URL_)?.title).toBe('Chicken Tacos');
    }
  });
  it('picks the full recipe over related links', () => {
    const list = { '@type': 'ItemList', itemListElement: [{ '@type': 'Recipe', name: 'Other', url: 'x' }] };
    expect(parseRecipePage(page(list) + page(recipe()), URL_)?.title).toBe('Chicken Tacos');
    expect(parseRecipePage(page(list), URL_)).toBeNull();
  });
  it('reads sections, plain text and HTML steps', () => {
    const step = (text: string) => ({ '@type': 'HowToStep', text });
    expect(parse({ recipeInstructions: [{ '@type': 'HowToSection', name: 'Sauce', itemListElement: [step('Mix.'), step('Chill.')] }, step('Serve.')] }).steps).toEqual(['Mix.', 'Chill.', 'Serve.']);
    expect(parse({ recipeInstructions: '1. Mix.\n2. Bake at 350°F.' }).steps).toEqual(['Mix.', 'Bake at 350°F.']);
    expect(parse({ recipeInstructions: '<ol><li>Mix <b>well</b>.</li><li>Bake.</li></ol>' }).steps).toEqual(['Mix well.', 'Bake.']);
  });
  it('cleans up entities, even when escaped twice', () => {
    const r = parse({ name: 'Mac &amp; Cheese', recipeIngredient: ['1 cup confectioners&amp;#39; sugar', '&frac12;&nbsp;cup milk'] });
    expect(r.title).toBe('Mac & Cheese');
    expect(r.ingredients![0].name).toBe("confectioners' sugar");
    expect(r.ingredients![1]).toMatchObject({ quantity: 0.5, unit: 'cup', name: 'milk' });
  });
  it('drops prices and untangles notes inside notes', () => {
    const [a, b, c] = parse({ recipeIngredient: ['2 chicken breasts (boneless, skinless $6.21*)', '2 garlic cloves (minced, (1 Tbsp $0.12))', '1 onion ($0.99)'] }).ingredients!;
    expect(a).toMatchObject({ name: 'chicken breasts', note: 'boneless, skinless' });
    expect(b).toMatchObject({ name: 'garlic cloves', note: 'minced, 1 Tbsp' });
    expect(c).toEqual({ name: 'onion', quantity: 1 });
  });
  it('survives line breaks inside values, comment wrappers and broken blocks', () => {
    const messy = JSON.stringify(recipe({ description: 'one two' })).replace('one two', 'one\ntwo');
    expect(parseRecipePage(page('{oops') + page(`<!-- ${messy} -->`, "class='y' type='application/ld+json'"), URL_)?.description).toBe('one two');
  });
  it('counts waiting toward the time, so the planner is not fooled', () => {
    const r = parse({ totalTime: 'PT4H30M' });
    expect([r.prepTime, r.cookTime]).toEqual([10, 260]);
    expect(r.notes).toContain('240 min');
  });
  it('fills in times when some are missing', () => {
    expect(parse({ prepTime: null, cookTime: undefined })).toMatchObject({ prepTime: 15, cookTime: 15 });
    expect(parse({ cookTime: 'PT0M' })).toMatchObject({ prepTime: 10, cookTime: 20 });
    expect(parse({ prepTime: null, cookTime: null, totalTime: null }).prepTime).toBeUndefined();
  });
  it('does not read a count of cookies as servings, or broth as the protein', () => {
    expect(parse({ recipeYield: '24 cookies' }).servings).toBeUndefined();
    expect(parse({ name: 'Rice', recipeIngredient: ['2 cups chicken broth', '1 cup rice'] }).mainProtein).toBeUndefined();
  });
  it('returns null for a page without a recipe', () => {
    expect(parseRecipePage('<html>hi</html>', URL_)).toBeNull();
  });
});

describe('readTime', () => {
  it('reads ISO and plain times', () => {
    expect(readTime('PT1H30M')).toBe(90);
    expect(readTime('P0DT0H45M')).toBe(45);
    expect(readTime('P1D')).toBe(1440);
    expect(readTime('45 minutes')).toBe(45);
    expect(readTime('')).toBeUndefined();
  });
});

describe('cleanPageUrl', () => {
  it('finds and tidies the link', () => {
    expect(cleanPageUrl('Try this! https://food.example/tacos?utm_source=x&id=2#comments')).toBe('https://food.example/tacos?id=2');
    expect(cleanPageUrl('food.example/tacos')).toBe('https://food.example/tacos');
    expect(cleanPageUrl('tacos')).toBeNull();
  });
});

describe('page service', () => {
  const CODE = 'tater tot hotdish 42';
  const env: Env = { HOUSEHOLD_CODE: CODE }; // no Claude key
  const ask = (url: unknown, code = CODE) =>
    worker.fetch(new Request('https://api.test/api/recipes/page', { method: 'POST', headers: { Authorization: `Bearer ${code}` }, body: JSON.stringify({ url }) }), env);
  const html = (body: string, type = 'text/html; charset=utf-8') => new Response(body, { headers: { 'Content-Type': type } });

  it('works without a Claude key, and says so', async () => {
    const res = await worker.fetch(new Request('https://api.test/api/check', { headers: { Authorization: `Bearer ${CODE}` } }), env);
    expect(await res.json()).toEqual({ ok: true, suggest: false });
  });
  it('fetches nothing without the household code', async () => {
    const site = vi.fn();
    vi.stubGlobal('fetch', site);
    expect((await ask(URL_, 'wrong')).status).toBe(401);
    expect(site).not.toHaveBeenCalled();
  });
  it('returns the page as plain text', async () => {
    vi.stubGlobal('fetch', async () => html('<p>hi</p>'));
    const res = await ask(URL_);
    expect(res.headers.get('Content-Type')).toBe('text/plain; charset=utf-8');
    expect(await res.text()).toBe('<p>hi</p>');
  });
  it('allows only public web addresses', () => {
    for (const bad of ['ftp://a.example/', 'http://localhost/', 'http://127.0.0.1/', 'http://0x7f.1/', 'http://[::1]/', 'https://a.example:8443/', 'https://u:p@a.example/', 'http://printer.local/', 5]) {
      expect(publicUrl(bad), String(bad)).toBeNull();
    }
    expect(publicUrl(URL_)?.href).toBe(URL_);
  });
  it('follows redirects, but not to a private address', async () => {
    const to = (Location: string) => new Response(null, { status: 301, headers: { Location } });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(to('/new')).mockResolvedValueOnce(html('moved')));
    expect(await (await ask(URL_)).text()).toBe('moved');
    vi.stubGlobal('fetch', async () => to('http://127.0.0.1/'));
    expect((await ask(URL_)).status).toBe(422);
  });
  it('explains sites that refuse, missing pages and files', async () => {
    const error = async (res: Response) => {
      vi.stubGlobal('fetch', async () => res);
      return ((await (await ask(URL_)).json()) as { error: string }).error;
    };
    expect(await error(new Response('', { status: 403 }))).toContain("doesn't let apps");
    expect(await error(new Response('', { status: 404 }))).toContain("doesn't exist");
    expect(await error(html('%PDF', 'application/pdf'))).toContain("isn't a web page");
    expect(await error(html('x'.repeat(5_000_001)))).toContain('too large');
  });
  it('imports end to end', async () => {
    const conn = { url: 'https://api.test', code: CODE };
    const site = vi.fn(async () => html(page(recipe())));
    vi.stubGlobal('fetch', async (u: unknown, init?: RequestInit) =>
      String(u).startsWith(conn.url) ? worker.fetch(new Request(String(u), init), env) : site());
    expect(await importRecipe(URL_, conn)).toMatchObject({ title: 'Chicken Tacos', servings: 4 });
    site.mockImplementation(async () => html('nothing here'));
    await expect(importRecipe(URL_, conn)).rejects.toThrow("Couldn't find a recipe");
  });
});
