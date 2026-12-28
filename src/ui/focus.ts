/** For when the control she used has gone, or the screen has changed. */
export function focusHeading(): void {
  document.querySelector<HTMLElement>('main h1')?.focus({
    preventScroll: true,
  });
}

/**
 * Scrolls the focused control clear of something that has just appeared over
 * it. Otherwise the page stays put: she may have scrolled away from the focused
 * control, and :focus-visible matches a text box even if she tapped it.
 */
export function revealFocused(cover: Element): void {
  const focused = document.activeElement;
  if (!focused?.matches('main :focus-visible') || cover.contains(focused)) {
    return;
  }
  const over = cover.getBoundingClientRect();
  const control = focused.getBoundingClientRect();
  if (
    control.bottom > over.top &&
    control.top < over.bottom &&
    control.right > over.left &&
    control.left < over.right
  ) {
    focused.scrollIntoView({ block: 'nearest' });
  }
}
