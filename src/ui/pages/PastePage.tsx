import { useState } from 'preact/hooks';
import { parsePastedRecipe } from '../../lib/pasteParser';
import { Icon } from '../components/Icon';
import { setDraft } from '../draft';
import { back, go } from '../hooks';

export function PastePage() {
  const [text, setText] = useState('');
  const parse = () => {
    const p = parsePastedRecipe(text);
    setDraft({
      title: p.title,
      description: p.description,
      prepTime: p.prepTime,
      cookTime: p.cookTime,
      servings: p.servings ?? 4,
      ingredients: p.ingredients,
      steps: p.steps,
      sourceUrl: p.sourceUrl,
      tags: [],
      source: 'pasted',
    });
    go('/recipe/new?pasted=1');
  };
  return (
    <div class="page">
      <header class="page-head plain">
        <button class="icon-btn" aria-label="Back" onClick={() => back('/recipes')}><Icon name="left" /></button>
        <h1 class="grow">Paste a recipe</h1>
      </header>
      <p class="hint">
        Copy a recipe from a website or a text and paste it here. Headings like "Ingredients" and "Directions" help, but aren't required.
      </p>
      <textarea
        class="paste-box"
        value={text}
        onInput={(e) => setText((e.target as HTMLTextAreaElement).value)}
        placeholder={'Lemon Chicken\n\nIngredients\n2 lb chicken thighs\n1 lemon\n\nDirections\n1. Heat oven to 425°F…'}
        aria-label="Recipe text"
      />
      <div class="sticky-actions">
        <button class="btn primary big" disabled={!text.trim()} onClick={parse}>Read recipe</button>
      </div>
    </div>
  );
}
