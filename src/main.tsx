import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/bricolage-grotesque/wght.css';
import '@fontsource-variable/figtree/wght.css';
import './styles/tokens.css';
import './styles/components.css';
import { App } from './App.tsx';
import { createVisit } from './visit.ts';

const visit = createVisit(import.meta.env.VITE_APPLE_MUSIC_TOKEN);

const root = document.getElementById('root');
if (!root) throw new Error('index.html has no #root element.');

createRoot(root).render(
  <StrictMode>
    <App visit={visit} />
  </StrictMode>,
);
