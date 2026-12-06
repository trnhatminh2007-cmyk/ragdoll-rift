import { STRINGS } from '../config/strings';
import { applyNineSliceDomStyle } from './uiAssetStyles';

/** Week 6 play modes. 1p keeps the Week 5 roguelite run unchanged. */
export type PlayMode = '1p' | 'versus' | 'coop';
export type TwoPlayerMode = 'versus' | 'coop';

/**
 * Local 2-player needs two keyboards worth of keys, so the mode picker hides
 * those options on coarse-pointer / touch-only devices. A device with both a
 * touchscreen and a mouse (Windows laptops, some hybrids) still counts as
 * desktop when a fine pointer is present.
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

export function getAvailablePlayModes(
  touchOnly: boolean,
): readonly PlayMode[] {
  return touchOnly ? ['1p'] : ['1p', 'versus', 'coop'];
}

/** Test/dev bypass: ?play=1p | ?play=versus | ?play=coop. */
export function parsePlayModeParam(
  search: string,
): PlayMode | null {
  if (search.length === 0) {
    return null;
  }
  const raw = search.charAt(0) === '?' ? search.slice(1) : search;
  const params = new URLSearchParams(raw);
  const value = params.get('play');
  if (value === null) {
    return null;
  }
  const normalized = value.trim().toLowerCase();
  if (normalized === '1p' || normalized === 'solo') {
    return '1p';
  }
  if (normalized === 'versus' || normalized === '2p') {
    return 'versus';
  }
  if (normalized === 'coop' || normalized === 'co-op') {
    return 'coop';
  }
  return null;
}

interface ModeOption {
  mode: PlayMode;
  label: string;
  description: string;
  accent: string;
}

const FONT_STACK =
  'system-ui, -apple-system, Segoe UI, Roboto, Helvetica, Arial, sans-serif';

/**
 * Full-screen DOM overlay shown before the physics world is created. Using DOM
 * (not Pixi) keeps this menu outside the render loop, so it costs nothing once
 * the arena is running.
 */
export class ModeSelect {
  private readonly container: HTMLElement;
  private overlay: HTMLDivElement | null = null;
  private resolvePick: ((mode: PlayMode) => void) | null = null;
  private readonly onKeyDown = (e: KeyboardEvent): void => {
    if (this.overlay === null || e.repeat) {
      return;
    }
    if (e.code === 'Digit1') {
      this.pick('1p');
      e.preventDefault();
    } else if (e.code === 'Digit2' && !this.touchOnly) {
      this.pick('versus');
      e.preventDefault();
    } else if (e.code === 'Digit3' && !this.touchOnly) {
      this.pick('coop');
      e.preventDefault();
    }
  };

  private readonly touchOnly: boolean;

  constructor(
    container: HTMLElement,
    options?: { touchOnly?: boolean },
  ) {
    this.container = container;
    this.touchOnly = options?.touchOnly ?? isTouchOnlyDevice();
  }

  get availableModes(): readonly PlayMode[] {
    return getAvailablePlayModes(this.touchOnly);
  }

  show(): Promise<PlayMode> {
    this.destroyOverlay();
    const overlay = document.createElement('div');
    overlay.setAttribute('data-ui-control', 'true');
    overlay.style.cssText = [
      'position:absolute',
      'inset:0',
      'display:flex',
      'flex-direction:column',
      'align-items:center',
      'justify-content:center',
      'gap:14px',
      'padding:24px',
      'box-sizing:border-box',
      'background:radial-gradient(circle at 50% 30%, #232c3d 0%, #12161f 70%)',
      'font-family:' + FONT_STACK,
      'color:#eceff1',
      'z-index:20',
      'overflow:auto',
    ].join(';');

    const title = document.createElement('div');
    title.textContent = STRINGS.MODE_SELECT_TITLE;
    title.style.cssText = [
      'font-size:clamp(28px, 7vw, 44px)',
      'font-weight:800',
      'letter-spacing:1px',
      'color:#00e5ff',
      'text-shadow:0 3px 0 #0b0f17',
    ].join(';');

    const subtitle = document.createElement('div');
    subtitle.textContent = STRINGS.MODE_SELECT_SUBTITLE;
    subtitle.style.cssText = 'font-size:15px;opacity:0.82;margin-bottom:6px';

    overlay.appendChild(title);
    overlay.appendChild(subtitle);

    const options: ModeOption[] = [
      {
        mode: '1p',
        label: STRINGS.MODE_SELECT_SOLO,
        description: STRINGS.MODE_SELECT_SOLO_DESC,
        accent: '#00e5ff',
      },
      {
        mode: 'versus',
        label: STRINGS.MODE_SELECT_VERSUS,
        description: STRINGS.MODE_SELECT_VERSUS_DESC,
        accent: '#76ff03',
      },
      {
        mode: 'coop',
        label: STRINGS.MODE_SELECT_COOP,
        description: STRINGS.MODE_SELECT_COOP_DESC,
        accent: '#ffd54f',
      },
    ];

    for (let i = 0; i < options.length; i++) {
      const option = options[i];
      const isTwoPlayer = option.mode !== '1p';
      if (isTwoPlayer && this.touchOnly) {
        continue;
      }
      overlay.appendChild(this.buildButton(option, i + 1));
    }

    if (this.touchOnly) {
      const note = document.createElement('div');
      note.textContent = STRINGS.MODE_SELECT_TOUCH_NOTE;
      note.style.cssText =
        'max-width:420px;text-align:center;font-size:12px;line-height:1.4;opacity:0.7;margin-top:4px';
      overlay.appendChild(note);
    } else {
      const keys = document.createElement('div');
      keys.textContent = `${STRINGS.MODE_SELECT_P1_KEYS}   |   ${STRINGS.MODE_SELECT_P2_KEYS}`;
      keys.style.cssText =
        'max-width:640px;text-align:center;font-size:12px;line-height:1.5;opacity:0.7;margin-top:4px';
      overlay.appendChild(keys);
    }

    this.container.appendChild(overlay);
    this.overlay = overlay;
    this.container.style.position = 'relative';
    if (typeof window !== 'undefined') {
      window.addEventListener('keydown', this.onKeyDown, { passive: false });
    }

    return new Promise<PlayMode>((resolve) => {
      this.resolvePick = resolve;
    });
  }

  private buildButton(option: ModeOption, slot: number): HTMLButtonElement {
    const button = document.createElement('button');
    button.type = 'button';
    button.setAttribute('data-ui-control', 'true');
    button.style.cssText = [
      'display:flex',
      'flex-direction:column',
      'align-items:flex-start',
      'gap:4px',
      'width:min(440px, 92vw)',
      'min-height:64px',
      'padding:12px 16px',
      'box-sizing:border-box',
      'border-radius:10px',
      'border:2px solid ' + option.accent,
      'background:#161c28',
      'color:#eceff1',
      'cursor:pointer',
      'text-align:left',
      'font-family:' + FONT_STACK,
      'touch-action:manipulation',
    ].join(';');

    const label = document.createElement('span');
    label.textContent = `[${slot}] ${option.label}`;
    label.style.cssText = `font-size:17px;font-weight:800;color:${option.accent}`;

    const description = document.createElement('span');
    description.textContent = option.description;
    description.style.cssText = 'font-size:12px;font-weight:500;opacity:0.78';

    applyNineSliceDomStyle(button, 'btn_secondary', 10);

    button.appendChild(label);
    button.appendChild(description);
    button.addEventListener('click', () => {
      this.pick(option.mode);
    });
    button.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
    });
    return button;
  }

  private pick(mode: PlayMode): void {
    const resolve = this.resolvePick;
    this.resolvePick = null;
    this.destroyOverlay();
    resolve?.(mode);
  }

  private destroyOverlay(): void {
    if (typeof window !== 'undefined') {
      window.removeEventListener('keydown', this.onKeyDown);
    }
    if (this.overlay !== null) {
      this.overlay.remove();
      this.overlay = null;
    }
  }

  destroy(): void {
    this.resolvePick = null;
    this.destroyOverlay();
  }
}
