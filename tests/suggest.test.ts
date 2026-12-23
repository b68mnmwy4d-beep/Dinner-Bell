import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanServiceUrl } from '../src/api/config';
import { checkConnection } from '../src/api/client';
import { suggestRecipes } from '../src/api/suggest';
import worker, { keepAlive, type Env } from '../worker/index';
import { buildPrompt, SuggestBody, toRecipes, type ModelRecipe } from '../worker/suggest';

const CODE = 'tater tot hotdish 42';
const ORIGIN = 'https://b68mnmwy4d-beep.github.io';
const env: Env = { ANTHROPIC_API_KEY: 'test-key', HOUSEHOLD_CODE: CODE, ALLOWED_ORIGINS: ORIGIN };

const input = (extra = {}) => SuggestBody.parse({ maxTotalTime: 30, ...extra });

const model = (extra: Partial<ModelRecipe> = {}): ModelRecipe => ({
  title: 'Skillet Gnocchi', description: 'Crisp gnocchi.', prepMinutes: 10, cookMinutes: 15, servings: 4,
  mainProtein: 'Vegetarian', tags: ['Quick', 'quick', 'pasta'],
  ingredients: ['1 package (16 oz) gnocchi', '2 tbsp olive oil', '1 1/2 lb cherry tomatoes, halved'],
  steps: ['Crisp the gnocchi.', ' ', 'Add tomatoes.'], ...extra,
});

const claudeReply = (recipes: ModelRecipe[], extra = {}) =>
  Response.json({
    id: 'msg_1', type: 'message', role: 'assistant', model: 'claude-opus-5-6', stop_reason: 'end_turn', stop_sequence: null,
    content: [{ type: 'text', text: JSON.stringify({ recipes }), citations: null }],
    usage: { input_tokens: 1, output_tokens: 1 }, ...extra,
  });

const post = (body: unknown, code = CODE) =>
  new Request('https://api.test/api/recipes/suggest', {
    method: 'POST', headers: { Authorization: `Bearer ${code}`, Origin: ORIGIN }, body: JSON.stringify(body),
  });

afterEach(() => vi.unstubAllGlobals());

describe('toRecipes', () => {
  it('parses ingredients the same way the app does', () => {
    const [r] = toRecipes([model()], input());
    expect(r).toMatchObject({ title: 'Skillet Gnocchi', prepTime: 10, cookTime: 15, source: 'ai', favorite: false, mainProtein: 'vegetarian' });
    expect(r.tags).toEqual(['quick', 'pasta']);
    expect(r.steps).toEqual(['Crisp the gnocchi.', 'Add tomatoes.']);
    expect(r.ingredients[1]).toMatchObject({ name: 'olive oil', quantity: 2, unit: 'tbsp', pantryStaple: true });
    expect(r.ingredients[2]).toMatchObject({ name: 'cherry tomatoes', quantity: 1.5, unit: 'lb', note: 'halved' });
  });
  it('drops recipes over the time limit, and keeps them when there is none', () => {
    expect(toRecipes([model({ cookMinutes: 21 })], input())).toHaveLength(0);
    expect(toRecipes([model({ cookMinutes: 360 })], input({ maxTotalTime: null }))).toHaveLength(1);
  });
  it('drops titles we already have, repeats and avoided tags or proteins', () => {
    expect(toRecipes([model()], input({ existingTitles: ['skillet gnocchi!'] }))).toHaveLength(0);
    expect(toRecipes([model(), model()], input())).toHaveLength(1);
    expect(toRecipes([model()], input({ avoidTags: ['pasta'] }))).toHaveLength(0);
    expect(toRecipes([model({ mainProtein: 'Beef' })], input({ avoidTags: ['beef'] }))).toHaveLength(0);
  });
  it('drops recipes with no time, ingredients or steps', () => {
    const bad = [model({ prepMinutes: 0, cookMinutes: 0 }), model({ ingredients: [] }), model({ steps: [''] })];
    expect(toRecipes(bad, input())).toHaveLength(0);
  });
});

describe('buildPrompt', () => {
  it('includes the limit, tags and titles', () => {
    const p = buildPrompt(input({ includeTags: ['grill'], avoidTags: ['fish'], existingTitles: ['Tacos'], servings: 2 }));
    expect(p).toContain('at most 30');
    expect(p).toContain('serve 2');
    expect(p).toContain('grill');
    expect(p).toContain('fish');
    expect(p).toContain('- Tacos');
  });
});

describe('worker', () => {
  it('never calls Claude without the right household code', async () => {
    const claude = vi.fn();
    vi.stubGlobal('fetch', claude);
    expect((await worker.fetch(post({ maxTotalTime: 30 }, 'wrong'), env)).status).toBe(401);
    expect((await worker.fetch(post({ maxTotalTime: 30 }, ''), { ...env, HOUSEHOLD_CODE: '' })).status).toBe(503);
    expect((await worker.fetch(post({ maxTotalTime: 30 }, 'short'), { ...env, HOUSEHOLD_CODE: 'short' })).status).toBe(503);
    expect(claude).not.toHaveBeenCalled();
  });
  it('limits how often it can be called', async () => {
    const limited = { ...env, RATE_LIMITER: { limit: async () => ({ success: false }) } };
    expect((await worker.fetch(post({ maxTotalTime: 30 }), limited)).status).toBe(429);
  });
  it('rejects bad input', async () => {
    expect((await worker.fetch(post({ maxTotalTime: 'soon' }), env)).status).toBe(400);
  });
  it('allows only our own page to read replies', async () => {
    const from = (o: string) => worker.fetch(new Request('https://api.test/api/check', { method: 'OPTIONS', headers: { Origin: o } }), env);
    expect((await from(ORIGIN)).headers.get('Access-Control-Allow-Origin')).toBe(ORIGIN);
    expect((await from('https://evil.example')).headers.get('Access-Control-Allow-Origin')).toBeNull();
  });
  it('returns recipes and keeps the key out of the reply', async () => {
    const claude = vi.fn(async (_url: unknown, _init?: RequestInit) => claudeReply([model()]));
    vi.stubGlobal('fetch', claude);
    const text = await (await worker.fetch(post({ maxTotalTime: 30 }), env)).text();
    expect(JSON.parse(text)).toMatchObject([{ title: 'Skillet Gnocchi', source: 'ai' }]);
    expect(text).not.toContain('test-key');
    const sent = JSON.parse(String(claude.mock.calls[0][1]?.body));
    expect(sent.model).toBe('claude-opus-5-6');
    expect(sent.output_config.format.type).toBe('json_schema');
  });
  it('explains a rejected key and an unusable answer', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.stubGlobal('fetch', async () => Response.json({ type: 'error', error: { type: 'authentication_error', message: 'x' } }, { status: 401 }));
    expect(await (await worker.fetch(post({ maxTotalTime: 30 }), env)).json()).toMatchObject({ error: expect.stringContaining('API key') });
    vi.stubGlobal('fetch', async () => claudeReply([], { stop_reason: 'schema_enforcement_failed', content: [] }));
    expect(await (await worker.fetch(post({ maxTotalTime: 30 }), env)).json()).toMatchObject({ error: expect.stringContaining('incomplete') });
  });
  it('sends blanks while waiting, and the result still parses', async () => {
    const slow = new Promise((r) => setTimeout(() => r([1]), 60));
    const text = await keepAlive(slow, {}, 10).text();
    expect(text).toMatch(/^ {3,}\[1\]$/);
    expect(JSON.parse(text)).toEqual([1]);
  });
});

describe('app client', () => {
  const conn = { url: 'https://api.test', code: CODE };
  it('shows an error sent in the body of a 200', async () => {
    vi.stubGlobal('fetch', async () => new Response('   {"error":"Claude is busy"}'));
    await expect(suggestRecipes({ maxTotalTime: 30, includeTags: [], avoidTags: [], existingTitles: [] }, conn)).rejects.toThrow('Claude is busy');
  });
  it('explains a dropped connection and a wrong address', async () => {
    vi.stubGlobal('fetch', async () => new Response('   '));
    await expect(checkConnection(conn)).rejects.toThrow('dropped');
    vi.stubGlobal('fetch', async () => Response.json({ hello: 1 }));
    await expect(checkConnection(conn)).rejects.toThrow("isn't the Dinner Bell service");
  });
});

describe('cleanServiceUrl', () => {
  it('tidies addresses and refuses unsafe ones', () => {
    expect(cleanServiceUrl(' dinner-bell.me.workers.dev/ ')).toBe('https://dinner-bell.me.workers.dev');
    expect(cleanServiceUrl('http://localhost:8787')).toBe('http://localhost:8787');
    expect(cleanServiceUrl('http://dinner-bell.me.workers.dev')).toBeNull();
    expect(cleanServiceUrl('hello')).toBeNull();
  });
});
