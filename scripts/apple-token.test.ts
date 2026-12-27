import { spawnSync } from 'node:child_process';
import { generateKeyPairSync, verify } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';

const script = fileURLToPath(new URL('./apple-token.ts', import.meta.url));

// Throwaway keys, made afresh for each run. Apple has never seen them.
const { privateKey, publicKey } = generateKeyPairSync('ec', {
  namedCurve: 'P-256',
});
const pem = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();

const settings = {
  APPLE_MUSIC_PRIVATE_KEY: pem,
  APPLE_MUSIC_KEY_ID: 'ABC123DEFG',
  APPLE_TEAM_ID: 'DEF123GHIJ',
  APPLE_MUSIC_ORIGIN: 'https://someone.github.io',
};

/** Runs the script as the workflow does, seeing only the settings given. */
function run(changes: Partial<typeof settings> = {}) {
  const { status, stdout, stderr } = spawnSync(process.execPath, [script], {
    env: { ...settings, ...changes },
    encoding: 'utf8',
  });
  return { status, stdout, stderr };
}

function decode(part: string | undefined) {
  return JSON.parse(Buffer.from(part ?? '', 'base64url').toString());
}

function payloadOf(token: string) {
  return decode(token.split('.')[1]);
}

/** Every line of a key's text, without its BEGIN and END lines. */
function secretLines(text: string) {
  return text.split(/\r?\n/).filter((line) => line && !line.includes('-----'));
}

describe('a signed token', () => {
  const before = Math.floor(Date.now() / 1000);
  const { status, stdout, stderr } = run();
  const after = Math.ceil(Date.now() / 1000);
  const token = stdout.trim();
  const [header, payload, signature] = token.split('.');

  test('is all that is printed', () => {
    expect(stderr).toBe('');
    expect(status).toBe(0);
    expect(stdout).toMatch(/^[\w-]+\.[\w-]+\.[\w-]+\n$/);
  });

  test('has a signature that matches the key', () => {
    const valid = verify(
      'sha256',
      Buffer.from(`${header}.${payload}`),
      // JWTs use the plain 64-byte signature, not OpenSSL's usual DER one.
      { key: publicKey, dsaEncoding: 'ieee-p1363' },
      Buffer.from(signature ?? '', 'base64url'),
    );
    expect(valid).toBe(true);
  });

  test('names the algorithm, key, team and site', () => {
    expect(decode(header)).toEqual({ alg: 'ES256', kid: 'ABC123DEFG' });
    expect(payloadOf(token)).toEqual({
      iss: 'DEF123GHIJ',
      iat: expect.any(Number),
      exp: expect.any(Number),
      origin: ['https://someone.github.io'],
    });
  });

  test("lasts about six months, inside Apple's limit", () => {
    const { iat, exp } = payloadOf(token);
    expect(iat).toBeGreaterThanOrEqual(before);
    expect(iat).toBeLessThanOrEqual(after);
    expect(exp - iat).toBe(180 * 24 * 60 * 60);
    expect(exp - iat).toBeLessThan(15_777_000);
  });
});

test.each([
  ['https://Someone.GitHub.io/playlister/', 'https://someone.github.io'],
  ['http://localhost:5173', 'http://localhost:5173'],
])('ties the token to the origin of %s', (address, origin) => {
  const { stdout } = run({ APPLE_MUSIC_ORIGIN: address });
  expect(payloadOf(stdout).origin).toEqual([origin]);
});

test('accepts a key with Windows line endings and spare space', () => {
  const { status } = run({
    APPLE_MUSIC_PRIVATE_KEY: `\n${pem.replaceAll('\n', '\r\n')}\n`,
  });
  expect(status).toBe(0);
});

describe('settings that are missing or wrong', () => {
  const p384 = generateKeyPairSync('ec', { namedCurve: 'P-384' })
    .privateKey.export({ type: 'pkcs8', format: 'pem' })
    .toString();
  const rsa = generateKeyPairSync('rsa', { modulusLength: 2048 })
    .privateKey.export({ type: 'pkcs8', format: 'pem' })
    .toString();
  const publicPem = publicKey
    .export({ type: 'spki', format: 'pem' })
    .toString();

  test.each<[string, Partial<typeof settings>]>([
    ['no key', { APPLE_MUSIC_PRIVATE_KEY: '' }],
    ['a key cut short', { APPLE_MUSIC_PRIVATE_KEY: pem.slice(0, 120) }],
    [
      'a key without its BEGIN and END lines',
      { APPLE_MUSIC_PRIVATE_KEY: secretLines(pem).join('\n') },
    ],
    ['a public key', { APPLE_MUSIC_PRIVATE_KEY: publicPem }],
    ['a key on another curve', { APPLE_MUSIC_PRIVATE_KEY: p384 }],
    ['an RSA key', { APPLE_MUSIC_PRIVATE_KEY: rsa }],
    ['no key ID', { APPLE_MUSIC_KEY_ID: '' }],
    ['the key pasted as the key ID', { APPLE_MUSIC_KEY_ID: pem }],
    ['no team ID', { APPLE_TEAM_ID: ' ' }],
    ['a short team ID', { APPLE_TEAM_ID: 'DEF123' }],
    ['the key pasted as the team ID', { APPLE_TEAM_ID: pem }],
    ['no origin', { APPLE_MUSIC_ORIGIN: '' }],
    ['an origin without https://', { APPLE_MUSIC_ORIGIN: 'someone.github.io' }],
    ['an insecure origin', { APPLE_MUSIC_ORIGIN: 'http://example.com' }],
    ['the key pasted as the origin', { APPLE_MUSIC_ORIGIN: pem }],
  ])('%s: stops, names the setting and keeps the key out', (_, changes) => {
    const { status, stdout, stderr } = run(changes);

    expect(status).toBe(1);
    expect(stdout).toBe('');
    for (const name of Object.keys(settings)) {
      if (name in changes) expect(stderr).toContain(name);
      else expect(stderr).not.toContain(name);
    }
    expect(stderr).toContain('docs/going-live.md');
    for (const value of [pem, ...Object.values(changes)]) {
      for (const line of secretLines(value)) {
        if (line.trim()) expect(stderr).not.toContain(line);
      }
    }
  });

  test('reports every problem at once', () => {
    const { stderr } = run({
      APPLE_MUSIC_PRIVATE_KEY: '',
      APPLE_MUSIC_KEY_ID: '',
      APPLE_TEAM_ID: '',
      APPLE_MUSIC_ORIGIN: '',
    });
    for (const name of Object.keys(settings)) expect(stderr).toContain(name);
  });
});
