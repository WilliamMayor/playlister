/**
 * An iPhone or iPad, where music from a web page may stop once it is locked.
 * An iPad can say it is a Mac, but no Mac has a touch screen.
 */
export function isAppleMobile({
  userAgent,
  maxTouchPoints,
}: Pick<Navigator, 'userAgent' | 'maxTouchPoints'>): boolean {
  if (/iPhone|iPad|iPod/.test(userAgent)) return true;
  return userAgent.includes('Macintosh') && maxTouchPoints > 1;
}
