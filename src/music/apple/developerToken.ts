/**
 * Whether Apple's developer token (a JWT) is past its `exp` time. This only
 * makes for a clearer message: Apple is the one that verifies the token, so one
 * that can't be read here counts as not expired.
 */
export function hasExpired(developerToken: string, now = Date.now()): boolean {
  try {
    const claims = developerToken.split('.')[1] ?? '';
    const json = atob(claims.replaceAll('-', '+').replaceAll('_', '/'));
    return JSON.parse(json).exp * 1000 <= now;
  } catch {
    return false;
  }
}
