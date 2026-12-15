import { STRINGS } from '../config/strings';
import { applyNineSliceDomStyle } from './uiAssetStyles';

export interface OnboardingCallbacks {
  /** Called for both GOT IT and SKIP; the caller persists the flag. */
  onDone(): void;
}

const FONT_STACK =
  'Rubik, Inter, system-ui, -apple-system, Segoe UI, Roboto, Helvetica, Arial, sans-serif';

/**
 * First-run tutorial. Shown once over the pre-match loadout (never over a live
 * round) so a new solo player learns movement, attacks, skills and hazards
 * before the countdown. GOT IT and SKIP both dismiss it and are persisted by
 * the caller under ONBOARDING_SAVE_KEY.
 */
export class OnboardingOverlay {
  private readonly container: HTMLElement;
  private readonly callbacks: OnboardingCallbacks;
  private overlay: HTMLDivElement | null = null;

  private readonly onKeyDown = (e: KeyboardEvent): void => {
    if (this.overlay === null || e.defaultPrevented) {
      return;
    }
    if (e.code === 'Escape' || e.code === 'Enter' || e.code === 'Space') {
      e.preventDefault();
      this.dismiss();
    }
  };

  constructor(container: HTMLElement, callbacks: OnboardingCallbacks) {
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
    overlay.id = 'onboarding-overlay';
    overlay.setAttribute('data-ui-control', 'true');
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', STRINGS.ONBOARDING_TITLE);
    overlay.style.cssText = [
      'position:absolute',
      'inset:0',
      'z-index:55',
      'display:flex',
      'align-items:center',
      'justify-content:center',
      'padding:16px',
      'box-sizing:border-box',
      'background:rgba(4,7,12,0.82)',
      'font-family:' + FONT_STACK,
      'color:#eceff1',
    ].join(';');

    const panel = document.createElement('div');
    panel.style.cssText = [
      'width:min(560px,94vw)',
      'max-height:92vh',
      'overflow:auto',
      'padding:20px 22px',
      'box-sizing:border-box',
      'border-radius:16px',
      'border:1px solid #00e5ff55',
      'background:linear-gradient(180deg, rgba(16,24,38,0.98), rgba(6,10,16,0.99))',
      'box-shadow:0 18px 60px rgba(0,0,0,0.65), 0 0 26px rgba(0,229,255,0.14)',
      'display:flex',
      'flex-direction:column',
      'gap:12px',
    ].join(';');
    applyNineSliceDomStyle(panel, 'panel_frame', 16);

    const title = document.createElement('div');
    title.textContent = STRINGS.ONBOARDING_TITLE;
    title.style.cssText =
      'font-size:clamp(24px,4vw,32px);font-weight:900;letter-spacing:2px;color:#ffd54f;text-shadow:0 0 18px rgba(255,213,79,0.3)';
    panel.appendChild(title);

    const subtitle = document.createElement('div');
    subtitle.textContent = STRINGS.ONBOARDING_SUBTITLE;
    subtitle.style.cssText =
      'font-size:13px;font-weight:700;letter-spacing:0.6px;color:#80deea;margin-top:-6px';
    panel.appendChild(subtitle);

    const rows: readonly [string, string, string][] = [
      ['#00e5ff', STRINGS.ONBOARDING_MOVE, STRINGS.ONBOARDING_MOVE_DESC],
      ['#ffca28', STRINGS.ONBOARDING_ATTACK, STRINGS.ONBOARDING_ATTACK_DESC],
      ['#ea80fc', STRINGS.ONBOARDING_SKILL, STRINGS.ONBOARDING_SKILL_DESC],
      ['#ff8a65', STRINGS.ONBOARDING_HAZARDS, STRINGS.ONBOARDING_HAZARDS_DESC],
    ];
    for (const [color, label, desc] of rows) {
      const row = document.createElement('div');
      row.style.cssText = [
        'display:flex',
        'flex-direction:column',
        'gap:2px',
        'padding:8px 10px',
        'border-radius:9px',
        'background:rgba(255,255,255,0.03)',
        `border-left:3px solid ${color}`,
      ].join(';');
      const rowLabel = document.createElement('div');
      rowLabel.textContent = label;
      rowLabel.style.cssText = `font-size:11px;font-weight:900;letter-spacing:1.4px;color:${color}`;
      row.appendChild(rowLabel);
      const rowDesc = document.createElement('div');
      rowDesc.textContent = desc;
      rowDesc.style.cssText =
        'font-size:12px;font-weight:600;line-height:1.4;color:#cfd8dc';
      row.appendChild(rowDesc);
      panel.appendChild(row);
    }

    const actions = document.createElement('div');
    actions.style.cssText =
      'display:flex;gap:12px;justify-content:flex-end;margin-top:4px';

    const skip = this.buildButton(
      STRINGS.ONBOARDING_SKIP,
      'secondary',
      () => this.dismiss(),
    );
    actions.appendChild(skip);
    const go = this.buildButton(
      STRINGS.ONBOARDING_GO,
      'primary',
      () => this.dismiss(),
    );
    actions.appendChild(go);
    panel.appendChild(actions);

    overlay.appendChild(panel);
    this.container.appendChild(overlay);
    this.overlay = overlay;
    if (typeof window !== 'undefined') {
      window.addEventListener('keydown', this.onKeyDown, { passive: false });
    }
    go.focus();
  }

  private dismiss(): void {
    if (this.overlay === null) {
      return;
    }
    this.hide();
    this.callbacks.onDone();
  }

  hide(): void {
    if (typeof window !== 'undefined') {
      window.removeEventListener('keydown', this.onKeyDown);
    }
    if (this.overlay !== null) {
      this.overlay.remove();
      this.overlay = null;
    }
  }

  private buildButton(
    label: string,
    kind: 'primary' | 'secondary',
    onClick: () => void,
  ): HTMLButtonElement {
    const button = document.createElement('button');
    button.type = 'button';
    button.setAttribute('data-ui-control', 'true');
    button.className =
      kind === 'primary'
        ? 'arcade-btn arcade-btn--primary'
        : 'arcade-btn arcade-btn--secondary';
    const text = document.createElement('span');
    text.textContent = label;
    button.appendChild(text);
    button.style.cssText =
      kind === 'primary'
        ? 'pointer-events:auto;min-height:50px;min-width:132px;padding:0 20px;border-radius:12px;font-weight:900;font-size:15px;letter-spacing:1.4px;cursor:pointer'
        : 'pointer-events:auto;min-height:50px;min-width:96px;padding:0 16px;border-radius:10px;font-weight:800;font-size:13px;letter-spacing:1px;cursor:pointer';
    applyNineSliceDomStyle(
      button,
      kind === 'primary' ? 'btn_primary' : 'btn_secondary',
      kind === 'primary' ? 14 : 10,
    );
    button.addEventListener('click', onClick);
    return button;
  }
}
