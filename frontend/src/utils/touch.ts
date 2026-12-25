/**
 * A finger moves the page and never enlarges it (owner, 25 December 2026). The page says so in its viewport line and in
 * `touch-action` (ag-composition.css, "Under a finger"); iOS starts a pinch from its own gesture events, so they are
 * stopped here. The phone's own text size and magnifier still work.
 */
export function keepPageSize(root: Document = document): void {
  const stop = (event: Event) => { if (event.cancelable) event.preventDefault() }
  for (const name of ['gesturestart', 'gesturechange']) root.addEventListener(name, stop, { passive: false })
}
