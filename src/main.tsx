import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/bricolage-grotesque/wght.css';
import '@fontsource-variable/figtree/wght.css';
import './styles/tokens.css';
import './styles/components.css';
import { App } from './App.tsx';
import { createMusicService, defaultMode } from './music/createMusicService.ts';
import { createStores } from './stores.ts';

const developerToken = import.meta.env.VITE_APPLE_MUSIC_TOKEN;
const service = createMusicService(defaultMode(developerToken), developerToken);
const stores = createStores(service);

const root = document.getElementById('root');
if (!root) throw new Error('index.html has no #root element.');

createRoot(root).render(
  <StrictMode>
    <App stores={stores} />
  </StrictMode>,
);
