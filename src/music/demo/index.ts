import { createFakeMusicService } from '../fake.ts';
import type { MusicService } from '../service.ts';

/** Placeholder: an empty catalogue, until task #mx7 adds the iTunes search. */
export function createDemoMusicService(): MusicService {
  return createFakeMusicService({ mode: 'demo' });
}
