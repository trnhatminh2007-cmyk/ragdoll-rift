import { STRINGS } from '../config/strings';

/**
 * Week 7 hotfix: the arena is 30x16 (landscape). On a portrait phone it is
 * letterboxed down to a sliver, so block play and ask the player to rotate.
 * Desktop windows are left alone: the overlay only appears on touch devices.
 */
export function installRotateOverlay(): void {
  if (typeof document === 'undefined') {
    return;
  }
  if (document.getElementById('rotate-overlay') !== null) {
    return;
  }

  const overlay = document.createElement('div');
  overlay.id = 'rotate-overlay';
  overlay.setAttribute('role', 'status');
  overlay.style.position = 'fixed';
  overlay.style.inset = '0';
  overlay.style.zIndex = '2147483000';
  overlay.style.display = 'none';
  overlay.style.flexDirection = 'column';
  overlay.style.alignItems = 'center';
  overlay.style.justifyContent = 'center';
  overlay.style.gap = '12px';
  overlay.style.padding = '24px';
  overlay.style.textAlign = 'center';
  overlay.style.background = '#090d14';
  overlay.style.color = '#f2f6ff';
  overlay.style.fontFamily = "'Inter', system-ui, sans-serif";
  overlay.style.pointerEvents = 'auto';
  overlay.style.userSelect = 'none';

  const title = document.createElement('div');
  title.textContent = STRINGS.ROTATE_TITLE;
  title.style.fontSize = '22px';
  title.style.fontWeight = '700';
  title.style.lineHeight = '1.2';

  const body = document.createElement('div');
  body.textContent = STRINGS.ROTATE_BODY;
  body.style.fontSize = '15px';
  body.style.lineHeight = '1.4';
  body.style.maxWidth = '340px';
  body.style.opacity = '0.8';

  overlay.appendChild(title);
  overlay.appendChild(body);
  document.body.appendChild(overlay);

  const update = (): void => {
    const isTouch =
      navigator.maxTouchPoints > 0 ||
      (typeof window.matchMedia === 'function' &&
        window.matchMedia('(pointer: coarse)').matches);
    const isPortrait = window.innerHeight > window.innerWidth * 1.05;
    overlay.style.display = isTouch && isPortrait ? 'flex' : 'none';
  };

  window.addEventListener('resize', update);
  window.addEventListener('orientationchange', update);
  window.visualViewport?.addEventListener('resize', update);
  update();
}