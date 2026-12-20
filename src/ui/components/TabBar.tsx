import { Icon } from './Icon';

const TABS = [
  { path: '/week', label: 'This Week', icon: 'week', match: ['/week'] },
  { path: '/recipes', label: 'Recipes', icon: 'recipes', match: ['/recipes', '/recipe', '/cook'] },
  { path: '/grocery', label: 'Grocery List', icon: 'grocery', match: ['/grocery'] },
  { path: '/settings', label: 'Settings', icon: 'settings', match: ['/settings'] },
];

export function TabBar({ route }: { route: string }) {
  return (
    <nav class="tabbar" aria-label="Main">
      {TABS.map((t) => {
        const active = t.match.some((m) => route === m || route.startsWith(m + '/') || route.startsWith(m + '?'));
        return (
          <a href={`#${t.path}`} class={active ? 'tab active' : 'tab'} aria-current={active ? 'page' : undefined}>
            <Icon name={t.icon} />
            <span>{t.label}</span>
          </a>
        );
      })}
    </nav>
  );
}
