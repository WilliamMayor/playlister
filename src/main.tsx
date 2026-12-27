import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';
import { createMusicService, defaultMode } from './music/createMusicService.ts';

const developerToken = import.meta.env.VITE_APPLE_MUSIC_TOKEN;
const service = createMusicService(defaultMode(developerToken), developerToken);

const root = document.getElementById('root');
if (!root) throw new Error('index.html has no #root element.');

createRoot(root).render(
  <StrictMode>
    <App service={service} />
  </StrictMode>,
);
