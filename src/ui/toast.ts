/**
 * Tiny non-blocking toast for DOM UI layers. One toast at a time; it removes
 * itself after a few seconds and never steals pointer events from the game.
 */
const FONT_STACK =
  'Rubik, Inter, system-ui, -apple-system, Segoe UI, Roboto, Helvetica, Arial, sans-serif';

let currentToast: HTMLDivElement | null = null;
let currentTimer: number | null = null;

export function showToast(container: HTMLElement, message: string): void {
  if (typeof document === 'undefined') {
    return;
  }
  if (currentToast !== null) {
    currentToast.remove();
    currentToast = null;
  }
  if (currentTimer !== null) {
    window.clearTimeout(currentTimer);
    currentTimer = null;
  }
  const toast = document.createElement('div');
  toast.setAttribute('data-ui-control', 'true');
  toast.setAttribute('role', 'status');
  toast.textContent = message;
  toast.style.cssText = [
    'position:absolute',
    'left:50%',
    'bottom:96px',
    'transform:translateX(-50%)',
    'z-index:70',
    'max-width:min(520px,90vw)',
    'padding:10px 18px',
    'border-radius:10px',
    'border:1px solid #ffd54f88',
    'background:rgba(8,12,20,0.96)',
    'color:#ffe082',
    'font-family:' + FONT_STACK,
    'font-size:13px',
    'font-weight:800',
    'letter-spacing:0.4px',
    'text-align:center',
    'pointer-events:none',
    'box-shadow:0 10px 30px rgba(0,0,0,0.55)',
  ].join(';');
  container.appendChild(toast);
  currentToast = toast;
  currentTimer = window.setTimeout(() => {
    toast.remove();
    if (currentToast === toast) {
      currentToast = null;
    }
    currentTimer = null;
  }, 2600);
}
