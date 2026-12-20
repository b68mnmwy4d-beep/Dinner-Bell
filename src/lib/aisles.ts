import type { Aisle } from '../types';

export const AISLES: Aisle[] = ['produce', 'meat', 'dairy', 'pantry', 'frozen', 'other'];
export const AISLE_LABEL: Record<Aisle, string> = {
  produce: 'Produce', meat: 'Meat & seafood', dairy: 'Dairy & eggs', pantry: 'Pantry', frozen: 'Frozen', other: 'Other',
};

const KEYWORDS: [Aisle, string[]][] = [
  ['frozen', ['frozen', 'ice cream']],
  ['meat', [
    'chicken', 'beef', 'steak', 'pork', 'bacon', 'sausage', 'ham', 'turkey', 'lamb', 'salmon', 'shrimp', 'fish',
    'cod', 'tilapia', 'tuna steak', 'ground', 'brisket', 'chorizo', 'prosciutto', 'pepperoni', 'meatball', 'scallop',
  ]],
  ['dairy', [
    'milk', 'cheese', 'cheddar', 'mozzarella', 'parmesan', 'feta', 'butter', 'cream', 'yogurt', 'egg', 'sour cream',
    'half and half', 'ricotta', 'tortellini',
  ]],
  ['produce', [
    'onion', 'garlic', 'tomato', 'potato', 'carrot', 'celery', 'pepper', 'lettuce', 'spinach', 'kale', 'broccoli',
    'cauliflower', 'zucchini', 'squash', 'cucumber', 'avocado', 'lemon', 'lime', 'orange', 'apple', 'banana',
    'berries', 'mushroom', 'cilantro', 'parsley', 'basil', 'mint', 'ginger', 'scallion', 'green onion', 'shallot',
    'cabbage', 'corn on the cob', 'corn', 'green beans', 'asparagus', 'jalapeño', 'jalapeno', 'herbs', 'thyme sprigs',
    'sweet potato', 'arugula', 'salad', 'slaw', 'bok choy', 'snap peas', 'romaine',
  ]],
  ['pantry', [
    'rice', 'pasta', 'spaghetti', 'penne', 'noodle', 'flour', 'sugar', 'oil', 'vinegar', 'sauce', 'broth', 'stock',
    'beans', 'lentils', 'chickpeas', 'can', 'canned', 'tortilla', 'bread', 'bun', 'salt', 'spice', 'powder', 'cumin',
    'paprika', 'oregano', 'cinnamon', 'honey', 'syrup', 'peanut butter', 'oats', 'cereal', 'crackers', 'salsa',
    'ketchup', 'mustard', 'mayo', 'soy', 'seasoning', 'breadcrumbs', 'panko', 'quinoa', 'couscous', 'coconut milk',
    'tomato paste', 'diced tomatoes', 'pesto', 'sesame', 'vinaigrette', 'dressing', 'seeds', 'crushed tomatoes', 'olives', 'capers', 'nuts', 'almonds', 'cornstarch',
  ]],
];

// More specific phrases that would otherwise match a broader keyword.
const OVERRIDES: [string, Aisle][] = [
  ['bell pepper', 'produce'], ['black pepper', 'pantry'], ['red pepper flakes', 'pantry'], ['pepper flakes', 'pantry'],
  ['cayenne pepper', 'pantry'], ['ground black pepper', 'pantry'], ['chicken broth', 'pantry'], ['chicken stock', 'pantry'],
  ['beef broth', 'pantry'], ['beef stock', 'pantry'], ['garlic powder', 'pantry'], ['onion powder', 'pantry'],
  ['coconut milk', 'pantry'], ['peanut butter', 'pantry'], ['tomato paste', 'pantry'], ['tomato sauce', 'pantry'],
  ['diced tomatoes', 'pantry'], ['crushed tomatoes', 'pantry'], ['cream of', 'pantry'], ['ground cumin', 'pantry'],
  ['ground cinnamon', 'pantry'], ['ground ginger', 'pantry'], ['lemon juice', 'produce'], ['lime juice', 'produce'],
  ['frozen', 'frozen'], ['cornstarch', 'pantry'], ['salt and pepper', 'pantry'], ['corn tortilla', 'pantry'], ['egg noodles', 'pantry'], ['green chiles', 'pantry'],
];

export function aisleFor(name: string): Aisle {
  const n = name.toLowerCase();
  for (const [phrase, aisle] of OVERRIDES) if (n.includes(phrase)) return aisle;
  for (const [aisle, words] of KEYWORDS) if (words.some((w) => n.includes(w))) return aisle;
  return 'other';
}
