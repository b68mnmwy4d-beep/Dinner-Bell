export type Minutes = number;

export type RecipeSource = 'manual' | 'pasted' | 'web' | 'ai'; // "web": imported from a link; "ai": suggested by Claude

export interface Ingredient {
  /** Normalized lowercase noun, e.g. "chicken thighs". Used to match sales later. */
  name: string;
  quantity?: number;
  unit?: string;
  /** e.g. "diced" */
  note?: string;
  /** Salt, oil, etc. Left off the grocery list by default. */
  pantryStaple?: boolean;
}

export interface Recipe {
  id: string;
  title: string;
  description?: string;
  /** Hands-on time. */
  prepTime: Minutes;
  /** Total time = prep + cook. */
  cookTime: Minutes;
  servings: number;
  ingredients: Ingredient[];
  steps: string[];
  tags: string[];
  /** Used for variety in the planner. */
  mainProtein?: string;
  sourceUrl?: string;
  source: RecipeSource;
  favorite: boolean;
  rating?: 1 | 2 | 3 | 4 | 5;
  notes?: string;
  /** True for the starter recipes added on first launch. */
  sample?: boolean;
  createdAt: string;
  updatedAt: string;
}

export type AvailableTime = Minutes | 'skip' | 'leftovers' | 'eating out';

export interface Night {
  date: string; // YYYY-MM-DD
  availableTime: AvailableTime;
  recipeId?: string;
  /** Locked nights aren't changed by "Regenerate". */
  locked: boolean;
  /** Marked after the fact; feeds "last made". undefined = not answered yet. */
  cooked?: boolean;
  /** Why the planner left this night empty. */
  emptyReason?: string;
}

export interface WeekPlan {
  weekStart: string; // YYYY-MM-DD
  nights: Night[];
  updatedAt: string;
}

export interface CookLog {
  recipeId: string;
  date: string; // YYYY-MM-DD
}

export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6;

export interface Settings {
  /** Sunday, Monday or Thursday (Thursday lines up with the Lunds & Byerlys ad week). */
  weekStartsOn: 0 | 1 | 4;
  defaultTimes: Record<Weekday, AvailableTime>;
  avoidRepeatWeeks: number;
  householdSize: number;
  updatedAt: string;
}

export type Aisle = 'produce' | 'meat' | 'dairy' | 'pantry' | 'frozen' | 'other';

export interface CustomGroceryItem {
  id: string;
  text: string;
  aisle: Aisle;
}

/** Per-week grocery list state: what's checked and what we added by hand. */
export interface GroceryState {
  weekStart: string;
  checked: string[]; // item keys
  custom: CustomGroceryItem[];
  updatedAt: string;
}

export interface ExportFile {
  app: 'dinner-bell';
  version: 1;
  exportedAt: string;
  recipes: Recipe[];
  plans: WeekPlan[];
  cookLog: CookLog[];
  settings?: Settings;
  grocery: GroceryState[];
}
