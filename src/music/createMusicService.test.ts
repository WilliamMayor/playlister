import { expect, it } from 'vitest';
import { createMusicService } from './createMusicService.ts';

it.each([undefined, ''])(
  'lets nobody in without a token: %j',
  async (token) => {
    const service = createMusicService(token);
    expect(service.getSignInState()).toBe('signed-out');
    await expect(service.signIn()).rejects.toMatchObject({
      failure: { kind: 'token-expired' },
    });
  },
);
