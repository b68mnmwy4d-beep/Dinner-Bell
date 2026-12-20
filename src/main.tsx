import { render } from 'preact';
import { registerSW } from 'virtual:pwa-register';
import { seedIfFirstLaunch } from './db';
import { App } from './ui/App';
import './styles.css';

registerSW({ immediate: true });
seedIfFirstLaunch().catch((e) => console.error('Could not add sample recipes', e));
// Ask the browser not to evict our data under storage pressure.
navigator.storage?.persist?.().catch(() => {});

render(<App />, document.getElementById('app')!);
