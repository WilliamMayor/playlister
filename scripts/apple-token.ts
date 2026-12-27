/**
 * Signs the developer token that Apple's API asks for, and prints it.
 * docs/going-live.md says where each setting comes from.
 *
 * It uses only what comes with Node, so the workflow can run it without
 * installing any packages near the private key.
 */
import { createPrivateKey, type KeyObject, sign } from 'node:crypto';

// Apple refuses tokens that last more than 15,777,000 seconds, about 182.6
// days, by its own clock. This leaves two days spare.
const LIFETIME_SECONDS = 180 * 24 * 60 * 60;

// Messages never repeat a setting's value: the key may have been pasted into
// the wrong one, and logs of a public repo are public.
const problems: string[] = [];

function readPrivateKey(name: string): KeyObject | undefined {
  const text = process.env[name]?.trim();
  if (!text) {
    problems.push(`${name} is missing. It is the text of Apple's .p8 file.`);
    return undefined;
  }
  try {
    const key = createPrivateKey(text);
    if (key.asymmetricKeyDetails?.namedCurve === 'prime256v1') return key;
  } catch {
    // Fall through. Node's own error says nothing that would help here.
  }
  problems.push(
    `${name} is not a key from Apple. Copy the whole .p8 file, including its BEGIN and END lines.`,
  );
  return undefined;
}

function readId(name: string, where: string): string {
  const id = process.env[name]?.trim() ?? '';
  if (!/^[A-Z0-9]{10}$/.test(id)) {
    problems.push(
      `${name} ${id ? 'is wrong' : 'is missing'}. It is 10 capital letters and digits, shown ${where}.`,
    );
  }
  return id;
}

function readOrigin(name: string): string {
  const url = URL.parse(process.env[name]?.trim() ?? '');
  if (
    url?.protocol === 'https:' ||
    (url?.protocol === 'http:' && url.hostname === 'localhost')
  ) {
    return url.origin;
  }
  problems.push(
    `${name} is missing or wrong. It is the site's address, starting with https:// (or http://localhost on your own computer).`,
  );
  return '';
}

const privateKey = readPrivateKey('APPLE_MUSIC_PRIVATE_KEY');
const keyId = readId('APPLE_MUSIC_KEY_ID', "on the key's page");
const teamId = readId('APPLE_TEAM_ID', 'under Membership details');
const origin = readOrigin('APPLE_MUSIC_ORIGIN');

if (!privateKey || problems.length > 0) {
  console.error(
    [
      "Can't sign the Apple token:",
      ...problems.map((problem) => `- ${problem}`),
      'See docs/going-live.md.',
    ].join('\n'),
  );
  process.exit(1);
}

const encode = (value: object) =>
  Buffer.from(JSON.stringify(value)).toString('base64url');

const now = Math.floor(Date.now() / 1000);
const unsigned = [
  encode({ alg: 'ES256', kid: keyId }),
  encode({
    iss: teamId,
    iat: now,
    exp: now + LIFETIME_SECONDS,
    origin: [origin],
  }),
].join('.');
const signature = sign('sha256', Buffer.from(unsigned), {
  key: privateKey,
  dsaEncoding: 'ieee-p1363',
}).toString('base64url');

console.log(`${unsigned}.${signature}`);
