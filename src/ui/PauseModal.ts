import { STRINGS } from '../config/strings';
import { applyNineSliceDomStyle } from './uiAssetStyles';

/**
 * Week 9: in-run Pause overlay.
 *
 * The simulation is frozen by the controller (`fixedTimestep.reset()` + no
 * fixed step), and the CrazyGames SDK switches to `gameplayStop()` while this
 * modal is on screen. One primary action (RESUME, yellow with dark text) and
 * three secondary actions, per the arcade button hierarchy.
 */
export interface PauseModalCallbacks {
  onResume(): void;
  onRestart(): void;
  onSettings(): void;
  onHome(): void;
  onClose(): void;
}

const FONT_STACK =
  'Rubik, system-ui, -apple-system, Segoe UI, Roboto, Helvetica, Arial, sans-serif';

export class PauseModal {
  private readonly container: HTMLElement;
  private readonly callbacks: PauseModalCallbacks;
  private overlay: HTMLDivElement | null = null;

  private readonly onKeyDown = (e: KeyboardEvent): void => {
    if (this.overlay === null || e.repeat) {
      return;
    }
    if (e.code === 'Escape' || e.code === 'KeyP') {
      e.preventDefault();
      e.stopPropagation();
      this.callbacks.onResume();
    }
  };

  constructor(container: HTMLElement, callbacks: PauseModalCallbacks) {
    this.container = container;
    this.callbacks = callbacks;
  }

  get visible(): boolean {
    return this.overlay !== null;
  }

  show(): void {
    if (this.overlay !== null) {
      return;
    }
    const overlay = document.createElement('div');
    overlay.setAttribute('data-ui-control', 'true');
    overlay.style.cssText = [
      'position:absolute',
      'inset:0',
      'display:flex',
      'flex-direction:column',
      'align-items:center',
      'justify-content:center',
      'gap:12px',
      'padding:20px',
      'box-sizing:border-box',
      'background:rgba(8,12,20,0.82)',
      `font-family:${FONT_STACK}`,
      'color:#eceff1',
      'z-index:34',
    ].join(';');

    const panel = document.createElement('div');
    panel.style.cssText = [
      'display:flex',
      'flex-direction:column',
      'align-items:center',
      'gap:12px',
      'width:min(420px,92vw)',
      'padding:22px 20px',
      'box-sizing:border-box',
      'border-radius:14px',
      'border:2px solid #45526b',
      'background:#121824',
      'box-shadow:0 18px 40px rgba(0,0,0,0.55)',
    ].join(';');
    applyNineSliceDomStyle(panel, 'panel_frame', 18);

    const title = document.createElement('div');
    title.textContent = STRINGS.PAUSE_TITLE;
    title.style.cssText =
      'font-size:clamp(26px,6vw,36px);font-weight:800;letter-spacing:2px;color:#ffd54f;text-shadow:0 3px 0 #0b0f17';
    panel.appendChild(title);

    panel.appendChild(
      this.buildButton(STRINGS.PAUSE_RESUME, 'primary', () => {
        this.callbacks.onResume();
      }),
    );

    const row = document.createElement('div');
    row.style.cssText = 'display:flex;gap:10px;flex-wrap:wrap;justify-content:center';
    row.appendChild(
      this.buildButton(STRINGS.PAUSE_RESTART, 'secondary', () => {
        this.callbacks.onRestart();
      }),
    );
    row.appendChild(
      this.buildButton(STRINGS.PAUSE_SETTINGS, 'secondary', () => {
        this.callbacks.onSettings();
      }),
    );
    row.appendChild(
      this.buildButton(STRINGS.PAUSE_HOME, 'secondary', () => {
        this.callbacks.onHome();
      }),
    );
    panel.appendChild(row);

    const hint = document.createElement('div');
    hint.textContent = STRINGS.PAUSE_HINT;
    hint.style.cssText = 'font-size:12px;opacity:0.65;margin-top:2px';
    panel.appendChild(hint);

    overlay.appendChild(panel);
    this.container.appendChild(overlay);
    this.container.style.position = 'relative';
    this.overlay = overlay;
    if (typeof window !== 'undefined') {
      window.addEventListener('keydown', this.onKeyDown, { passive: false });
    }
  }

  hide(): void {
    if (this.overlay === null) {
      return;
    }
    this.overlay.remove();
    this.overlay = null;
    if (typeof window !== 'undefined') {
      window.removeEventListener('keydown', this.onKeyDown);
    }
    this.callbacks.onClose();
  }

  /** Called after the settings modal closes so the player is not stranded. */
  restore(): void {
    if (this.overlay !== null) {
      return;
    }
    this.show();
  }

  private buildButton(
    label: string,
    kind: 'primary' | 'secondary',
    onClick: () => void,
  ): HTMLButtonElement {
    const primary = kind === 'primary';
    const button = document.createElement('button');
    button.type = 'button';
    button.setAttribute('data-ui-control', 'true');
    button.className = primary
      ? 'arcade-btn arcade-btn--primary'
      : 'arcade-btn arcade-btn--secondary';
    button.textContent = label;
    button.style.cssText = [
      primary ? 'min-height:60px' : 'min-height:48px',
      primary ? 'min-width:min(260px,80vw)' : 'min-width:110px',
      'padding:' + (primary ? '12px 34px' : '10px 18px'),
      'box-sizing:border-box',
      'border-radius:12px',
      'border:2px solid ' + (primary ? '#ffd54f' : '#45526b'),
      'background:' + (primary ? '#ffd54f' : '#161c28'),
      'color:' + (primary ? '#0f141e' : '#f8fafc'),
      'font-family:' + FONT_STACK,
      'font-size:' + (primary ? '20px' : '14px'),
      'font-weight:800',
      'letter-spacing:' + (primary ? '1.5px' : '0.5px'),
      'cursor:pointer',
      'touch-action:manipulation',
    ].join(';');
    applyNineSliceDomStyle(button, primary ? 'btn_primary' : 'btn_secondary', 12);
    button.addEventListener('click', onClick);
    button.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
    });
    return button;
  }
}
