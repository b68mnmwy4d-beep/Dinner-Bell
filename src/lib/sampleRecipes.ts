import type { Recipe } from '../types';
import { parseIngredients } from './ingredientParser';

interface Sample {
  id: string;
  title: string;
  description: string;
  prep: number;
  cook: number;
  servings: number;
  protein?: string;
  tags: string[];
  favorite?: boolean;
  rating?: 1 | 2 | 3 | 4 | 5;
  ingredients: string;
  steps: string[];
}

const SAMPLES: Sample[] = [
  {
    id: 'sample-sheet-pan-chicken', title: 'Sheet-Pan Chicken Thighs & Potatoes', prep: 10, cook: 35, servings: 4,
    protein: 'chicken', tags: ['chicken', 'sheet pan', 'kid-friendly'], favorite: true, rating: 5,
    description: 'Crispy thighs and potatoes on one pan.',
    ingredients: `2 lb chicken thighs\n1 1/2 lb baby potatoes, halved\n1 red onion, cut in wedges\n3 tbsp olive oil\n1 tsp smoked paprika\n1 tsp garlic powder\nsalt and pepper to taste\n1 lemon`,
    steps: ['Heat oven to 425°F.', 'Toss potatoes and onion with half the oil, salt and pepper on a sheet pan.', 'Rub chicken with remaining oil, paprika, garlic powder, salt and pepper; nestle on the pan.', 'Roast 35 minutes until chicken reaches 175°F. Squeeze lemon over before serving.'],
  },
  {
    id: 'sample-beef-tacos', title: 'Weeknight Beef Tacos', prep: 10, cook: 15, servings: 4,
    protein: 'beef', tags: ['beef', 'mexican', 'kid-friendly'], favorite: true, rating: 4,
    description: 'Fast ground beef tacos with all the toppings.',
    ingredients: `1 lb ground beef\n1 packet taco seasoning\n8 small tortillas\n1 cup shredded cheddar cheese\n2 cups shredded lettuce\n2 tomatoes, diced\n1/2 cup sour cream\n1 cup salsa`,
    steps: ['Brown the beef in a skillet over medium-high heat, 6–8 minutes; drain.', 'Stir in taco seasoning and 2/3 cup water; simmer 5 minutes.', 'Warm tortillas and set out toppings.'],
  },
  {
    id: 'sample-pesto-pasta', title: 'Pesto Pasta with Peas', prep: 5, cook: 12, servings: 4,
    protein: 'vegetarian', tags: ['vegetarian', 'pasta', 'kid-friendly'], rating: 4,
    description: 'Pantry pasta night.',
    ingredients: `1 lb penne\n1 jar pesto\n2 cups frozen peas\n1/2 cup grated parmesan\nsalt to taste`,
    steps: ['Boil pasta in salted water; add peas for the last 2 minutes.', 'Drain, saving 1/2 cup pasta water.', 'Toss with pesto, parmesan and enough pasta water to coat.'],
  },
  {
    id: 'sample-salmon-rice', title: 'Teriyaki Salmon Rice Bowls', prep: 10, cook: 20, servings: 4,
    protein: 'fish', tags: ['fish', 'asian', 'healthy'], rating: 4,
    description: 'Baked salmon over rice with quick cucumbers.',
    ingredients: `1 1/2 lb salmon fillets\n1/2 cup teriyaki sauce\n2 cups jasmine rice\n1 cucumber, thinly sliced\n2 green onions, sliced\n1 tbsp sesame seeds\n1 avocado`,
    steps: ['Cook rice.', 'Heat oven to 400°F. Brush salmon with half the teriyaki and bake 12–15 minutes.', 'Flake salmon over rice with cucumber, avocado and green onions. Drizzle with remaining sauce and sesame seeds.'],
  },
  {
    id: 'sample-black-bean-quesadillas', title: 'Black Bean Quesadillas', prep: 5, cook: 10, servings: 4,
    protein: 'beans', tags: ['vegetarian', 'mexican', 'kid-friendly', 'quick'], rating: 3,
    description: '15-minute dinner.',
    ingredients: `1 can (15 oz) black beans, drained and rinsed\n8 small tortillas\n2 cups shredded cheddar cheese\n1 cup frozen corn\n1 tsp cumin\n1 cup salsa\n1/2 cup sour cream`,
    steps: ['Mash beans lightly with cumin; stir in corn.', 'Fill tortillas with beans and cheese; fold.', 'Cook in a skillet 2–3 minutes per side until crisp. Serve with salsa and sour cream.'],
  },
  {
    id: 'sample-slow-cooker-chili', title: 'Slow Cooker Chili', prep: 20, cook: 360, servings: 6,
    protein: 'beef', tags: ['beef', 'slow cooker', 'freezer-friendly'], favorite: true, rating: 5,
    description: 'Start it in the morning. Great for leftovers.',
    ingredients: `2 lb ground beef\n1 yellow onion, diced\n3 cloves garlic, minced\n2 cans (15 oz) kidney beans, drained\n1 can (28 oz) crushed tomatoes\n3 tbsp chili powder\n1 tsp cumin\n1 cup shredded cheddar cheese`,
    steps: ['Brown beef with onion and garlic; drain.', 'Add everything except cheese to the slow cooker.', 'Cook on low 6 hours. Top with cheese.'],
  },
  {
    id: 'sample-grilled-pork-chops', title: 'Grilled Pork Chops & Corn', prep: 10, cook: 20, servings: 4,
    protein: 'pork', tags: ['pork', 'grill', 'summer'], rating: 4,
    description: 'Simple grill night.',
    ingredients: `4 bone-in pork chops\n4 ears corn\n2 tbsp olive oil\n2 tbsp butter\n1 tsp garlic powder\nsalt and pepper to taste`,
    steps: ['Heat grill to medium-high.', 'Season chops with oil, garlic powder, salt and pepper.', 'Grill chops 5–6 minutes per side and corn 10–12 minutes, turning. Butter the corn.'],
  },
  {
    id: 'sample-chicken-stir-fry', title: 'Chicken & Broccoli Stir-Fry', prep: 15, cook: 15, servings: 4,
    protein: 'chicken', tags: ['chicken', 'asian'], rating: 4,
    description: 'Better than takeout.',
    ingredients: `1 1/2 lb chicken breasts, cut in strips\n4 cups broccoli florets\n3 cloves garlic, minced\n1 tbsp fresh ginger, grated\n1/4 cup soy sauce\n2 tbsp honey\n1 tbsp cornstarch\n2 tbsp vegetable oil\n2 cups jasmine rice`,
    steps: ['Cook rice.', 'Whisk soy sauce, honey, cornstarch and 1/4 cup water.', 'Stir-fry chicken in oil until cooked; remove.', 'Stir-fry broccoli, garlic and ginger 3 minutes. Return chicken, add sauce and cook until glossy.'],
  },
  {
    id: 'sample-egg-fried-rice', title: 'Egg Fried Rice', prep: 5, cook: 10, servings: 4,
    protein: 'eggs', tags: ['vegetarian', 'quick', 'asian'], rating: 3,
    description: 'Best with day-old rice.',
    ingredients: `4 cups cooked rice\n4 eggs\n2 cups frozen peas and carrots\n3 green onions, sliced\n3 tbsp soy sauce\n2 tbsp vegetable oil`,
    steps: ['Scramble eggs in oil; remove.', 'Fry rice and vegetables over high heat 5 minutes.', 'Add eggs, soy sauce and green onions; toss.'],
  },
  {
    id: 'sample-turkey-burgers', title: 'Turkey Burgers', prep: 10, cook: 15, servings: 4,
    protein: 'turkey', tags: ['turkey', 'grill', 'kid-friendly'], rating: 3,
    description: 'Juicy turkey burgers on the grill or stove.',
    ingredients: `1 1/4 lb ground turkey\n1/4 cup breadcrumbs\n1 egg\n1 tsp garlic powder\n4 burger buns\n4 slices cheddar cheese\n1 tomato, sliced\nlettuce leaves`,
    steps: ['Mix turkey, breadcrumbs, egg, garlic powder, salt and pepper; form 4 patties.', 'Cook 6–7 minutes per side to 165°F.', 'Top with cheese and serve on buns.'],
  },
  {
    id: 'sample-shrimp-scampi', title: 'Shrimp Scampi', prep: 10, cook: 15, servings: 4,
    protein: 'shrimp', tags: ['seafood', 'pasta'], favorite: true, rating: 5,
    description: 'Garlicky lemon butter shrimp over spaghetti.',
    ingredients: `1 lb spaghetti\n1 1/2 lb shrimp, peeled\n4 tbsp butter\n4 cloves garlic, minced\n1 lemon\n1/4 cup fresh parsley, chopped\n1/2 tsp red pepper flakes`,
    steps: ['Boil spaghetti.', 'Melt butter, add garlic and pepper flakes 1 minute.', 'Add shrimp and cook 3–4 minutes until pink.', 'Toss with pasta, lemon juice and parsley.'],
  },
  {
    id: 'sample-sausage-pasta-bake', title: 'Sausage & Pepper Pasta Bake', prep: 15, cook: 30, servings: 6,
    protein: 'pork', tags: ['pork', 'pasta', 'freezer-friendly'], rating: 4,
    description: 'A cheesy bake that reheats well.',
    ingredients: `1 lb penne\n1 lb italian sausage\n2 bell peppers, sliced\n1 yellow onion, sliced\n1 jar (24 oz) marinara sauce\n2 cups shredded mozzarella cheese`,
    steps: ['Heat oven to 400°F and boil pasta.', 'Brown sausage with peppers and onion.', 'Mix with pasta and marinara in a baking dish; top with mozzarella.', 'Bake 20 minutes until bubbly.'],
  },
  {
    id: 'sample-lentil-soup', title: 'Red Lentil Soup', prep: 10, cook: 30, servings: 6,
    protein: 'lentils', tags: ['vegetarian', 'soup', 'freezer-friendly', 'healthy'], rating: 4,
    description: 'Cozy and cheap.',
    ingredients: `1 1/2 cups red lentils\n1 yellow onion, diced\n2 carrots, diced\n3 cloves garlic, minced\n1 can (14 oz) diced tomatoes\n6 cups vegetable broth\n1 tsp cumin\n1 lemon`,
    steps: ['Soften onion and carrot in oil, 5 minutes; add garlic and cumin.', 'Add lentils, tomatoes and broth; simmer 25 minutes.', 'Blend partly and finish with lemon juice.'],
  },
  {
    id: 'sample-bbq-chicken-sandwiches', title: 'Slow Cooker BBQ Chicken Sandwiches', prep: 10, cook: 240, servings: 6,
    protein: 'chicken', tags: ['chicken', 'slow cooker', 'kid-friendly'], rating: 4,
    description: 'Pulled chicken with coleslaw on buns.',
    ingredients: `2 lb chicken breasts\n1 1/2 cups bbq sauce\n6 burger buns\n1 bag coleslaw mix\n1/3 cup mayo\n1 tbsp vinegar`,
    steps: ['Put chicken and bbq sauce in the slow cooker; cook on low 4 hours.', 'Shred and stir.', 'Toss coleslaw mix with mayo and vinegar. Serve chicken on buns with slaw.'],
  },
  {
    id: 'sample-steak-salad', title: 'Steak Salad', prep: 15, cook: 10, servings: 4,
    protein: 'beef', tags: ['beef', 'grill', 'healthy'], rating: 4,
    description: 'Seared steak over greens.',
    ingredients: `1 1/2 lb sirloin steak\n1 bag romaine lettuce\n1 pint cherry tomatoes, halved\n1/2 red onion, thinly sliced\n1/2 cup crumbled feta cheese\n1/3 cup balsamic vinaigrette`,
    steps: ['Season steak and sear or grill 4–5 minutes per side; rest 5 minutes.', 'Slice thinly against the grain.', 'Toss greens, tomatoes and onion with dressing; top with steak and feta.'],
  },
  {
    id: 'sample-breakfast-for-dinner', title: 'Breakfast for Dinner', prep: 5, cook: 15, servings: 4,
    protein: 'eggs', tags: ['vegetarian', 'quick', 'kid-friendly'], rating: 3,
    description: 'Scrambled eggs, toast and fruit.',
    ingredients: `8 eggs\n2 tbsp butter\n1/4 cup milk\n8 slices bread\n2 cups berries`,
    steps: ['Whisk eggs with milk and a pinch of salt.', 'Scramble gently in butter over medium-low heat.', 'Serve with toast and fruit.'],
  },
];

export function sampleRecipes(now = new Date().toISOString()): Recipe[] {
  return SAMPLES.map((s) => ({
    id: s.id,
    title: s.title,
    description: s.description,
    prepTime: s.prep,
    cookTime: s.cook,
    servings: s.servings,
    ingredients: parseIngredients(s.ingredients),
    steps: s.steps,
    tags: s.tags,
    mainProtein: s.protein,
    source: 'manual',
    favorite: !!s.favorite,
    rating: s.rating,
    sample: true,
    createdAt: now,
    updatedAt: now,
  }));
}
