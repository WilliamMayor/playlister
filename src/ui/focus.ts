/** For when the control she used has gone, or the screen has changed. */
export function focusHeading(): void {
  document.querySelector<HTMLElement>('main h1')?.focus({
    preventScroll: true,
  });
}
