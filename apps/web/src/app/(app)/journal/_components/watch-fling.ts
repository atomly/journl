/** Well within the 150 ms after which the list takes a fling to be over. */
const BEAT_MS = 50;
/** A page that stood still for a second has stopped, whatever the browser says. */
const STILL_BEATS = 20;

/**
 * Follow a finger and the momentum it leaves behind, until the page stops.
 *
 * iOS drops any scroll position that a script sets during a fling. A pause in
 * the scroll events does not mean the fling is over: the page can be busy, or
 * the fling can be too slow to report.
 *
 * @param options.onMoving - Runs every 50 ms until then. A timer also runs while
 *   the page is slow to draw, and runs before later ones after it was busy.
 * @returns A function that stops watching.
 */
export function watchFling(
  scroller: HTMLElement,
  {
    onChange,
    onMoving,
  }: { onChange: (moving: boolean) => void; onMoving: () => void },
) {
  // Browsers without this event stop a fling when a script scrolls, so the
  // position is never lost there.
  if (!("onscrollend" in window)) return () => {};
  let timer: ReturnType<typeof setInterval> | undefined;
  let position = 0;
  let still = 0;
  let touched = false;
  const start = () => {
    still = 0;
    if (timer !== undefined) return;
    timer = setInterval(() => {
      still = scroller.scrollTop === position ? still + 1 : 0;
      position = scroller.scrollTop;
      if (still < STILL_BEATS) onMoving();
      else stop();
    }, BEAT_MS);
    onChange(true);
  };
  const stop = () => {
    if (timer === undefined) return;
    clearInterval(timer);
    timer = undefined;
    onChange(false);
  };
  const listeners = {
    // A finger that lands on a moving page sends no touch events on iOS.
    scroll: () => {
      if (touched) start();
    },
    scrollend: stop,
    touchstart: () => {
      touched = true;
      start();
    },
  };
  const options = { capture: true, passive: true };
  for (const [type, listener] of Object.entries(listeners))
    scroller.addEventListener(type, listener, options);
  return () => {
    clearInterval(timer);
    for (const [type, listener] of Object.entries(listeners))
      scroller.removeEventListener(type, listener, options);
  };
}
