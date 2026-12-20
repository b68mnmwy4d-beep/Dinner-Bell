import { describe, expect, it } from 'vitest';
import { parseDuration, parsePastedRecipe } from '../src/lib/pasteParser';

describe('parseDuration', () => {
  it('reads hours and minutes', () => {
    expect(parseDuration('1 hr 15 mins')).toBe(75);
    expect(parseDuration('45 minutes')).toBe(45);
    expect(parseDuration('2 hours')).toBe(120);
    expect(parseDuration('soon')).toBeUndefined();
  });
});

describe('parsePastedRecipe', () => {
  it('parses a website-style recipe with headings', () => {
    const text = `Lemon Garlic Chicken
A bright, easy dinner.
Prep Time: 10 minutes
Cook Time: 25 minutes
Servings: 4

Ingredients
▢ 2 lb chicken thighs
▢ 3 cloves garlic, minced
▢ 1 lemon

Instructions
1. Heat the oven to 425°F.
2. Toss the chicken with garlic and lemon.
3. Roast 25 minutes.

Notes
Leftovers keep 3 days.
https://example.com/lemon-chicken`;
    const r = parsePastedRecipe(text);
    expect(r.title).toBe('Lemon Garlic Chicken');
    expect(r.description).toBe('A bright, easy dinner.');
    expect(r.prepTime).toBe(10);
    expect(r.cookTime).toBe(25);
    expect(r.servings).toBe(4);
    expect(r.ingredients.map((i) => i.name)).toEqual(['chicken thighs', 'garlic', 'lemon']);
    expect(r.steps).toEqual(['Heat the oven to 425°F.', 'Toss the chicken with garlic and lemon.', 'Roast 25 minutes.']);
    expect(r.sourceUrl).toBe('https://example.com/lemon-chicken');
  });

  it('accepts "Directions:" and bulleted ingredients', () => {
    const r = parsePastedRecipe(`Taco Night\nIngredients:\n- 1 lb ground beef\n* 8 tortillas\nDirections:\n- Brown the beef.\n- Fill the tortillas.`);
    expect(r.ingredients).toHaveLength(2);
    expect(r.steps).toEqual(['Brown the beef.', 'Fill the tortillas.']);
  });

  it('guesses sections in a text message with no headings', () => {
    const r = parsePastedRecipe(`Grandma's pasta\n1 lb spaghetti\n2 cups marinara\n1 cup parmesan\nBoil the pasta in salted water until al dente, then drain and toss it with the warm marinara sauce.\nTop with parmesan.`);
    expect(r.title).toBe("Grandma's pasta");
    expect(r.ingredients.map((i) => i.name)).toEqual(['spaghetti', 'marinara', 'parmesan']);
    expect(r.steps).toHaveLength(2);
  });

  it('splits a total time when prep and cook are missing', () => {
    const r = parsePastedRecipe(`Soup\nTotal time: 40 min\nIngredients\n1 onion\nSteps\nCook.`);
    expect((r.prepTime ?? 0) + (r.cookTime ?? 0)).toBe(40);
  });

  it('falls back to a title when the text is empty', () => {
    expect(parsePastedRecipe('').title).toBe('Pasted recipe');
  });
});
