import { describe, expect, it } from 'vitest';
import { buildGroceryList, formatAmounts, groceryText, itemLine, scaleFor } from '../src/lib/grocery';
import { aisleFor } from '../src/lib/aisles';
import { parseIngredients } from '../src/lib/ingredientParser';
import { recipe } from './fixtures';

const r1 = recipe('Sheet-pan chicken', 45, {
  servings: 4,
  ingredients: parseIngredients('2 lb chicken thighs\n1 yellow onion\n2 tbsp olive oil\n1 tsp salt'),
});
const r2 = recipe('Chicken curry', 40, {
  servings: 4,
  ingredients: parseIngredients('1.5 lb chicken thighs, diced\n1 onion\n8 oz chicken thighs\n1 can coconut milk'),
});

describe('buildGroceryList', () => {
  it('combines the same ingredient by name and unit across recipes', () => {
    const list = buildGroceryList([r1, r2], 4);
    const thighs = list.find((i) => i.name === 'chicken thighs')!;
    // 2 lb + 1.5 lb -> 3.5 lb; oz can't be added to lb so it's listed too
    expect(thighs.amounts).toEqual([{ quantity: 3.5, unit: 'lb' }, { quantity: 8, unit: 'oz' }]);
    expect(itemLine(thighs)).toBe('chicken thighs: 3 1/2 lb + 8 oz');
    expect(thighs.recipes).toEqual(['Sheet-pan chicken', 'Chicken curry']);
  });

  it('keeps different names separate', () => {
    const list = buildGroceryList([r1, r2], 4);
    expect(list.find((i) => i.name === 'yellow onion')?.amounts).toEqual([{ quantity: 1, unit: undefined }]);
    expect(list.find((i) => i.name === 'onion')?.amounts).toEqual([{ quantity: 1, unit: undefined }]);
  });

  it('scales to household size', () => {
    expect(scaleFor(r1, 2)).toBe(0.5);
    const list = buildGroceryList([r1], 6);
    expect(list.find((i) => i.name === 'chicken thighs')!.amounts[0].quantity).toBe(3);
  });

  it('marks pantry staples', () => {
    const list = buildGroceryList([r1], 4);
    expect(list.find((i) => i.name === 'salt')!.pantryStaple).toBe(true);
    expect(list.find((i) => i.name === 'olive oil')!.pantryStaple).toBe(true);
    expect(list.find((i) => i.name === 'chicken thighs')!.pantryStaple).toBe(false);
  });

  it('treats unit spellings as the same unit', () => {
    const a = recipe('a', 10, { ingredients: [{ name: 'rice', quantity: 1, unit: 'cups' }] });
    const b = recipe('b', 10, { ingredients: [{ name: 'Rice', quantity: 2, unit: 'cup' }] });
    expect(buildGroceryList([a, b], 4)[0].amounts).toEqual([{ quantity: 3, unit: 'cup' }]);
  });

  it('handles ingredients without a quantity', () => {
    const a = recipe('a', 10, { ingredients: [{ name: 'cilantro' }] });
    const b = recipe('b', 10, { ingredients: [{ name: 'cilantro' }] });
    const [item] = buildGroceryList([a, b], 4);
    expect(formatAmounts(item.amounts)).toBe('');
    expect(itemLine(item)).toBe('cilantro');
  });

  it('groups by aisle', () => {
    expect(aisleFor('chicken thighs')).toBe('meat');
    expect(aisleFor('yellow onion')).toBe('produce');
    expect(aisleFor('red bell pepper')).toBe('produce');
    expect(aisleFor('black pepper')).toBe('pantry');
    expect(aisleFor('cheddar cheese')).toBe('dairy');
    expect(aisleFor('frozen peas')).toBe('frozen');
    expect(aisleFor('chicken broth')).toBe('pantry');
    expect(aisleFor('dish soap')).toBe('other');
  });
});

describe('groceryText', () => {
  it('produces paste-ready text grouped by aisle, skipping checked items', () => {
    const list = buildGroceryList([r1], 4).filter((i) => !i.pantryStaple);
    const text = groceryText(list, [{ id: 'x', text: 'paper towels', aisle: 'other' }], { checked: new Set(['yellow onion']) });
    expect(text).toBe('Meat & seafood:\n- chicken thighs: 2 lb\n\nOther:\n- paper towels');
  });
});
