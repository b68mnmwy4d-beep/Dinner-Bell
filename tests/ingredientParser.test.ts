import { describe, expect, it } from 'vitest';
import { formatIngredient, formatQuantity, parseIngredient, parseIngredients, parseNumber } from '../src/lib/ingredientParser';

describe('parseNumber', () => {
  it.each([
    ['2', 2], ['1.5', 1.5], ['1/2', 0.5], ['1 1/2', 1.5], ['½', 0.5], ['1½', 1.5], ['1 ½', 1.5], ['¾', 0.75],
  ])('%s -> %d', (s, n) => expect(parseNumber(s)).toBeCloseTo(n));
  it('rejects text', () => expect(parseNumber('abc')).toBeUndefined());
});

describe('parseIngredient', () => {
  it('parses the spec example', () => {
    expect(parseIngredient('2 lb chicken thighs, diced')).toEqual({
      quantity: 2, unit: 'lb', name: 'chicken thighs', note: 'diced',
    });
  });
  it('handles fractions and unit aliases', () => {
    expect(parseIngredient('1 1/2 Tablespoons Olive Oil')).toMatchObject({ quantity: 1.5, unit: 'tbsp', name: 'olive oil', pantryStaple: true });
    expect(parseIngredient('½ cup milk')).toMatchObject({ quantity: 0.5, unit: 'cup', name: 'milk' });
    expect(parseIngredient('3 lbs. ground beef')).toMatchObject({ quantity: 3, unit: 'lb', name: 'ground beef' });
    expect(parseIngredient('2 T butter')).toMatchObject({ unit: 'tbsp' });
    expect(parseIngredient('1 t salt')).toMatchObject({ unit: 'tsp' });
    expect(parseIngredient('8 fl oz cream')).toMatchObject({ quantity: 8, unit: 'fl oz', name: 'cream' });
  });
  it('handles counts with no unit', () => {
    expect(parseIngredient('3 eggs')).toEqual({ quantity: 3, name: 'eggs' });
  });
  it('moves size and prep words to the note', () => {
    expect(parseIngredient('1 large onion, chopped')).toEqual({ quantity: 1, name: 'onion', note: 'large; chopped' });
    expect(parseIngredient('2 cloves garlic, minced')).toEqual({ quantity: 2, unit: 'clove', name: 'garlic', note: 'minced' });
  });
  it('keeps can sizes as a note', () => {
    expect(parseIngredient('1 can (15 oz) black beans, drained and rinsed')).toEqual({
      quantity: 1, unit: 'can', name: 'black beans', note: '15 oz; drained and rinsed',
    });
    expect(parseIngredient('2 (14.5 oz) cans diced tomatoes')).toMatchObject({ quantity: 2, unit: 'can', name: 'diced tomatoes', note: '14.5 oz' });
  });
  it('handles ranges, "of", and "to taste"', () => {
    expect(parseIngredient('2-3 cups of spinach')).toMatchObject({ quantity: 2, unit: 'cup', name: 'spinach', note: '2–3' });
    expect(parseIngredient('Salt and pepper to taste')).toEqual({ name: 'salt and pepper', note: 'to taste', pantryStaple: true });
  });
  it('strips bullets and checkboxes from copied recipes', () => {
    expect(parseIngredient('▢ 1 cup rice')).toMatchObject({ quantity: 1, unit: 'cup', name: 'rice' });
    expect(parseIngredient('- 2 carrots')).toMatchObject({ quantity: 2, name: 'carrots' });
  });
  it('ignores blank lines', () => {
    expect(parseIngredient('   ')).toBeNull();
    expect(parseIngredients('1 cup rice\n\n2 eggs')).toHaveLength(2);
  });
  it('does not treat a lone word as a unit', () => {
    expect(parseIngredient('Can')).toEqual({ name: 'can' });
  });
});

describe('formatting', () => {
  it('formats quantities as kitchen fractions', () => {
    expect(formatQuantity(1.5)).toBe('1 1/2');
    expect(formatQuantity(0.333)).toBe('1/3');
    expect(formatQuantity(3)).toBe('3');
    expect(formatQuantity(2.2)).toBe('2.2');
  });
  it('round-trips a line', () => {
    const line = '1 1/2 lb chicken thighs, diced';
    expect(formatIngredient(parseIngredient(line)!)).toBe(line);
  });
});

describe('display units', () => {
  it('pluralizes count units but not abbreviations', async () => {
    const { formatAmount } = await import('../src/lib/ingredientParser');
    expect(formatAmount(2, 'cup')).toBe('2 cups');
    expect(formatAmount(1, 'cup')).toBe('1 cup');
    expect(formatAmount(3, 'clove')).toBe('3 cloves');
    expect(formatAmount(2, 'lb')).toBe('2 lb');
    expect(formatIngredient(parseIngredient('2 cups flour')!)).toBe('2 cups flour');
  });
});

describe('lines from recipe websites', () => {
  it('keeps the food as the name when describing words have commas', () => {
    expect(parseIngredient('1 ½ pounds boneless, skinless chicken breasts')).toMatchObject({ quantity: 1.5, unit: 'lb', name: 'chicken breasts', note: 'boneless skinless' });
    expect(parseIngredient('salt, to taste')).toMatchObject({ name: 'salt', note: 'to taste' });
  });
  it('reads joined sizes and double measures', () => {
    expect(parseIngredient('15 oz. can black beans')).toMatchObject({ quantity: 1, unit: 'can', name: 'black beans', note: '15 oz' });
    expect(parseIngredient('1 28-ounce can crushed tomatoes')).toMatchObject({ quantity: 1, unit: 'can', name: 'crushed tomatoes', note: '28 ounce' });
    expect(parseIngredient('200g/7oz plain flour')).toMatchObject({ quantity: 200, unit: 'g', name: 'plain flour' });
  });
});
