import { TabBar } from './components/TabBar';
import { STORES } from '../lib/sales';
import { useRoute } from './hooks';
import { AdPastePage, AdsPage } from './pages/AdsPage';
import { CookingView } from './pages/CookingView';
import { FindPage } from './pages/FindPage';
import { GroceryPage } from './pages/GroceryPage';
import { ImportPage } from './pages/ImportPage';
import { PastePage } from './pages/PastePage';
import { RecipeDetail } from './pages/RecipeDetail';
import { RecipeForm } from './pages/RecipeForm';
import { RecipesPage } from './pages/RecipesPage';
import { SettingsPage } from './pages/SettingsPage';
import { WeekPage } from './pages/WeekPage';

function page(route: string) {
  const [path, query = ''] = route.split('?');
  const params = new URLSearchParams(query);
  const parts = path.split('/').filter(Boolean);
  const w = params.get('w') ?? undefined;
  switch (parts[0]) {
    case 'week':
      return <WeekPage key={w} week={w} />;
    case 'recipes':
      return <RecipesPage />;
    case 'recipe':
      if (parts[1] === 'new') return <RecipeForm key={route} fromPaste={params.has('pasted')} />;
      if (parts[1] === 'import') return <ImportPage />;
      if (parts[1] === 'paste') return <PastePage />;
      if (parts[2] === 'edit') return <RecipeForm key={route} id={parts[1]} />;
      return <RecipeDetail id={parts[1]} />;
    case 'find':
      return <FindPage />;
    case 'cook':
      return <CookingView id={parts[1]} />;
    case 'grocery':
      return <GroceryPage week={w} />;
    case 'ads': {
      const store = STORES.find((s) => s.id === parts[1]);
      return store ? <AdPastePage key={store.id} store={store.id} /> : <AdsPage />;
    }
    case 'settings':
      return <SettingsPage />;
    default:
      return <WeekPage />;
  }
}

export function App() {
  const route = useRoute();
  const hideTabs = route.startsWith('/cook/');
  return (
    <div class={`app ${hideTabs ? 'no-tabs' : ''}`}>
      <main>{page(route)}</main>
      {!hideTabs && <TabBar route={route} />}
    </div>
  );
}
