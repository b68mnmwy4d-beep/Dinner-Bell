import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { z } from 'zod';
import { newId } from '../src/lib/id';
import { parseIngredient } from '../src/lib/ingredientParser';
import type { Ingredient, Recipe } from '../src/types';

const MODEL = 'claude-opus-5-6';

/** An error whose message is safe and useful to show in the app. */
export class UserError extends Error {}

const tagList = z.array(z.string().trim().min(1).max(40)).max(20).default([]);

export const SuggestBody = z.object({
  /** null means no time limit ("90+ min"). */
  maxTotalTime: z.number().int().min(5).max(1440).nullable(),
  includeTags: tagList,
  avoidTags: tagList,
  existingTitles: z.array(z.string().max(200)).max(1000).default([]),
  servings: z.number().int().min(1).max(20).default(4),
  count: z.number().int().min(1).max(5).default(3),
});
export type SuggestInput = z.infer<typeof SuggestBody>;

// Ingredients come back as plain lines and go through the app's own parser, so names,
// units and pantry staples match hand-typed recipes on the grocery list.
const ModelOutput = z.object({
  recipes: z.array(
    z.object({
      title: z.string(),
      description: z.string(),
      prepMinutes: z.number().int(),
      cookMinutes: z.number().int(),
      servings: z.number().int(),
      mainProtein: z.string(),
      tags: z.array(z.string()),
      ingredients: z.array(z.string()),
      steps: z.array(z.string()),
    }),
  ),
});
export type ModelRecipe = z.infer<typeof ModelOutput>['recipes'][number];

const SYSTEM = `You suggest dinner recipes for a household's meal-planning app. The recipes are cooked as written by home cooks, using ingredients from ordinary US supermarkets.

- Times are realistic for a home cook. prepMinutes is hands-on work before cooking, including chopping. cookMinutes is everything after that, including preheating, boiling water, marinating and resting when they add to the wait. The app adds the two to decide which nights a recipe fits.
- Each ingredient is one line: amount, unit, name, then a comma and any preparation, such as "2 lb chicken thighs, diced", "1 can (15 oz) black beans, drained" or "salt to taste". Use US units and one ingredient per line, and list everything the steps use.
- Each step is one or two plain sentences without a number in front. Include oven temperatures in °F, and safe internal temperatures for meat, poultry and fish.
- mainProtein is one lowercase word or short phrase such as chicken, beef, pork, turkey, fish, shrimp, eggs, beans, lentils, tofu or vegetarian.
- tags are 2 to 5 short lowercase labels, such as kid-friendly, quick, slow cooker, grill, sheet pan, pasta, soup or freezer-friendly. When a requested tag describes the recipe, include it exactly as written.
- description is one short sentence.
- The recipes differ from each other in main protein or cooking style, unless the request narrows them.`;

export function buildPrompt(input: SuggestInput): string {
  const lines = [
    `Suggest ${input.count} dinner recipes that serve ${input.servings}.`,
    input.maxTotalTime === null
      ? 'There is no time limit.'
      : `prepMinutes plus cookMinutes must be at most ${input.maxTotalTime} for every recipe.`,
  ];
  if (input.includeTags.length) lines.push(`Every recipe must fit all of these: ${input.includeTags.join(', ')}.`);
  if (input.avoidTags.length) {
    lines.push(`Avoid all of these, whether they name an ingredient, a cuisine or a style: ${input.avoidTags.join(', ')}.`);
  }
  if (input.existingTitles.length) {
    lines.push('', 'We already have these, so suggest something clearly different:', ...input.existingTitles.map((t) => `- ${t}`));
  }
  return lines.join('\n');
}

const key = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** Turn the model's recipes into app recipes, dropping any that break the request's rules. */
export function toRecipes(found: ModelRecipe[], input: SuggestInput, now = new Date().toISOString()): Recipe[] {
  const seen = new Set(input.existingTitles.map(key));
  const avoid = new Set(input.avoidTags.map(key));
  const out: Recipe[] = [];
  for (const m of found) {
    const title = m.title.trim();
    const ingredients = m.ingredients.map(parseIngredient).filter((i): i is Ingredient => i !== null);
    const steps = m.steps.map((s) => s.trim()).filter(Boolean);
    const tags = [...new Set(m.tags.map((t) => t.trim().toLowerCase()).filter(Boolean))];
    const mainProtein = m.mainProtein.trim().toLowerCase() || undefined;
    const total = m.prepMinutes + m.cookMinutes;

    if (!title || !ingredients.length || !steps.length) continue;
    if (m.prepMinutes < 0 || m.cookMinutes < 0 || total === 0) continue;
    if (input.maxTotalTime !== null && total > input.maxTotalTime) continue;
    if (seen.has(key(title))) continue;
    if ([...tags, mainProtein ?? ''].some((t) => avoid.has(key(t)))) continue;

    seen.add(key(title));
    out.push({
      id: newId(),
      title,
      description: m.description.trim() || undefined,
      prepTime: m.prepMinutes,
      cookTime: m.cookMinutes,
      servings: Math.max(1, m.servings),
      ingredients,
      steps,
      tags,
      mainProtein,
      source: 'ai',
      favorite: false,
      createdAt: now,
      updatedAt: now,
    });
  }
  return out;
}

export async function suggest(input: SuggestInput, client: Anthropic): Promise<Recipe[]> {
  let response;
  try {
    // Not streamed: the free Cloudflare plan allows 10 ms of CPU per request, and
    // reading one JSON reply costs far less than reading thousands of stream events.
    response = await client.beta.messages.parse({
      model: MODEL,
      max_tokens: 16000,
      system: SYSTEM,
      messages: [{ role: 'user', content: buildPrompt(input) }],
      output_config: { effort: 'low', format: betaZodOutputFormat(ModelOutput) },
      // If a safety filter declines by mistake, another Claude model answers instead.
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
    });
  } catch (e) {
    console.error('Claude request failed', e);
    throw new UserError(explain(e));
  }
  if (response.stop_reason !== 'end_turn' || !response.parsed_output) {
    console.error('Unusable reply', response.stop_reason);
    throw new UserError("Claude's answer came back incomplete. Please try again.");
  }
  const recipes = toRecipes(response.parsed_output.recipes, input);
  if (!recipes.length) throw new UserError('Nothing fit those choices. Try more time or fewer tags.');
  return recipes;
}

function explain(e: unknown): string {
  if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) {
    return "Claude didn't accept the API key. Check ANTHROPIC_API_KEY in Cloudflare.";
  }
  if (e instanceof Anthropic.RateLimitError) return 'Claude is busy or your spending limit is reached. Try again later.';
  if (e instanceof Anthropic.BadRequestError && /credit balance/i.test(e.message)) {
    return 'Your Claude account is out of credit. Add some at platform.claude.com.';
  }
  if (e instanceof Anthropic.APIConnectionError) return "Couldn't reach Claude. Please try again.";
  if (e instanceof Anthropic.APIError && e.status !== undefined) {
    return e.status >= 500 ? 'Claude is having trouble right now. Please try again.' : `Claude refused the request (${e.status}).`;
  }
  return "Claude's answer came back incomplete. Please try again.";
}
