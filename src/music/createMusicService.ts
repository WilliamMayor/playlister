import { createAppleMusicService } from './apple/index.ts';
import { createDemoMusicService } from './demo/index.ts';
import type { MusicMode, MusicService } from './service.ts';

/** Without an Apple developer token in the build, only the demo can work. */
export function defaultMode(developerToken: string | undefined): MusicMode {
  return developerToken ? 'apple' : 'demo';
}

/** The only place that knows which services exist. */
export function createMusicService(
  mode: MusicMode,
  developerToken: string | undefined,
): MusicService {
  if (mode === 'demo') return createDemoMusicService();
  if (!developerToken) {
    throw new Error('Apple Music mode needs a developer token in the build.');
  }
  return createAppleMusicService(developerToken);
}
