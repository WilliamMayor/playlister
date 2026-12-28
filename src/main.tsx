import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/bricolage-grotesque/wght.css';
import '@fontsource-variable/figtree/wght.css';
import './styles/tokens.css';
import './styles/components.css';
import { App } from './App.tsx';
import { FramedScreen } from './screens/FramedScreen.tsx';
import { createVisit } from './visit.ts';

// Another site could put things over a framed page to trick her into pressing
// its buttons. GitHub Pages can't send the header that forbids framing.
const isFramed = window.self !== window.top;

const root = document.getElementById('root');
if (!root) throw new Error('index.html has no #root element.');

createRoot(root).render(
  <StrictMode>
    {isFramed ? (
      <FramedScreen />
    ) : (
      <App visit={createVisit(import.meta.env.VITE_APPLE_MUSIC_TOKEN)} />
    )}
  </StrictMode>,
);
