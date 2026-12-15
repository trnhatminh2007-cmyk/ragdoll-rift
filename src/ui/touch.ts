/**
 * Local 2-player needs two sets of keyboard keys, so the hub warns on
 * coarse-pointer / touch-only devices. A device with both a touchscreen and a
 * fine pointer (Windows laptops, some hybrids) still counts as desktop.
 */
export function isTouchOnlyDevice(): boolean {
  if (typeof window === 'undefined') {
    return false;
  }
  const nav = window.navigator as Navigator & { maxTouchPoints?: number };
  const hasTouch = (nav.maxTouchPoints ?? 0) > 0;
  if (!hasTouch) {
    return false;
  }
  if (typeof window.matchMedia !== 'function') {
    return true;
  }
  const coarse = window.matchMedia('(pointer: coarse)');
  const fine = window.matchMedia('(pointer: fine)');
  return coarse.matches && !fine.matches;
}
