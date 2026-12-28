import { Mark } from '../ui/Mark.tsx';

const siteUrl = import.meta.env.SITE_URL;

/** Shown in place of the whole app when another site has put it in a frame. */
export function FramedScreen() {
  return (
    <div className="app">
      <header className="top">
        <span className="brand">
          <Mark />
          Playlister
        </span>
      </header>
      <main>
        <div className="stack stack--5">
          <h1>Open Playlister on its own page</h1>
          {/* With the address, as the other site can stop the link working. */}
          <p>
            Another website is showing Playlister inside its own page. To keep
            your Apple Music safe, Playlister only works at{' '}
            {new URL(siteUrl).host}.
          </p>
          <div className="btns">
            <a className="btn btn--primary" href={siteUrl} target="_top">
              Open Playlister
            </a>
          </div>
        </div>
      </main>
    </div>
  );
}
