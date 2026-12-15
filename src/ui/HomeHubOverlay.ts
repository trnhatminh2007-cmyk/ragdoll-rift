import {
  DEFAULT_KEY_BINDINGS,
  type KeyBindings,
} from '../config/settings';
import { STRINGS } from '../config/strings';
import {
  createKeycapEl,
  createUiIconSvg,
  formatKeyCodeLabel,
  type UiIconKind,
} from './icons';
import { applyNineSliceDomStyle } from './uiAssetStyles';

export interface HomeHubCallbacks {
  /** Local 2P on the same keyboard (opens the pre-match loadout). */
  onLocal(): void;
  /** 1P vs AI: opens the vs_ai loadout with difficulty + map pick. */
  onVsAi?(): void;
  /** Training room with a sandbag, all 12 weapons and map swapping. */
  onTraining?(): void;
  /** Online PvP stub: Phase 1 shows a clean "coming soon" panel. */
  onOnline(): void;
  /** Weapon catalogue + rewarded-ad unlocks. */
  onArmory(): void;
  onSettings(): void;
}

export interface HomeHubOptions {
  touchOnly: boolean;
}

const FONT_STACK =
  'Rubik, Inter, system-ui, -apple-system, Segoe UI, Roboto, Helvetica, Arial, sans-serif';
const P1_COLOR = '#00e5ff';
const P2_COLOR = '#76ff03';

/**
 * Living-arena lobby: the duel arena stays visible behind a fighting-game
 * layout (top logo, centered primary action cluster above the P1-P2 gap,
 * and compact keycap guides anchored below each fighter).
 */
export class HomeHubOverlay {
  private readonly container: HTMLElement;
  private readonly callbacks: HomeHubCallbacks;
  private readonly options: HomeHubOptions;
  private overlay: HTMLDivElement | null = null;
  private placeholder: HTMLDivElement | null = null;
  private keyBindings: KeyBindings = { ...DEFAULT_KEY_BINDINGS };

  private static readonly SIBLING_MODAL_IDS: readonly string[] = [
    'settings-modal',
    'armory-modal',
    'loadout-screen',
    'pause-modal',
    'online-lobby-modal',
  ];

  private hasSiblingModalOpen(): boolean {
    const children = this.container.children;
    for (let i = 0; i < children.length; i++) {
      const child = children[i] as HTMLElement;
      if (child === this.overlay || child === this.placeholder) {
        continue;
      }
      if (child.style?.display === 'none') {
        continue;
      }
      const id = child.id;
      if (
        child.getAttribute('data-ui-control') === 'true' ||
        (typeof id === 'string' && HomeHubOverlay.SIBLING_MODAL_IDS.includes(id))
      ) {
        return true;
      }
    }
    if (
      typeof document !== 'undefined' &&
      typeof document.getElementById === 'function'
    ) {
      for (const id of HomeHubOverlay.SIBLING_MODAL_IDS) {
        const el = document.getElementById(id);
        if (
          el !== null &&
          el !== this.overlay &&
          el !== this.placeholder &&
          el.style?.display !== 'none'
        ) {
          return true;
        }
      }
    }
    return false;
  }

  private readonly onKeyDown = (e: KeyboardEvent): void => {
    if (this.overlay === null || e.repeat || e.defaultPrevented) {
      return;
    }
    if (this.hasSiblingModalOpen()) {
      return;
    }
    if (this.placeholder !== null) {
      if (e.code === 'Escape') {
        e.preventDefault();
        this.hidePlaceholder();
      }
      return;
    }
    if (e.code === 'Digit1') {
      e.preventDefault();
      this.callbacks.onVsAi?.();
    } else if (e.code === 'Digit2') {
      e.preventDefault();
      this.callbacks.onLocal();
    } else if (e.code === 'Digit3') {
      e.preventDefault();
      this.callbacks.onTraining?.();
    } else if (e.code === 'Digit4') {
      e.preventDefault();
      this.callbacks.onOnline();
    } else if (e.code === 'Digit5') {
      e.preventDefault();
      this.callbacks.onArmory();
    } else if (e.code === 'KeyO') {
      e.preventDefault();
      this.callbacks.onSettings();
    }
  };

  constructor(
    container: HTMLElement,
    callbacks: HomeHubCallbacks,
    options: HomeHubOptions,
  ) {
    this.container = container;
    this.callbacks = callbacks;
    this.options = options;
  }

  get visible(): boolean {
    return this.overlay !== null;
  }

  /** Sync keycap control guides when settings are updated. */
  setKeyBindings(bindings: KeyBindings): void {
    this.keyBindings = { ...bindings };
    if (this.overlay !== null) {
      this.render();
    }
  }

  show(): void {
    if (this.overlay !== null) {
      this.render();
      return;
    }
    const overlay = document.createElement('div');
    overlay.setAttribute('data-ui-control', 'true');
    overlay.id = 'home-hub';
    overlay.style.cssText = [
      'position:absolute',
      'inset:0',
      'display:flex',
      'flex-direction:column',
      'justify-content:space-between',
      'padding:20px 26px 14px',
      'box-sizing:border-box',
      'pointer-events:none',
      'font-family:' + FONT_STACK,
      'color:#eceff1',
      'z-index:30',
      'background:linear-gradient(180deg, rgba(4,7,12,0.35) 0%, rgba(4,7,12,0.0) 32%, rgba(4,7,12,0.62) 100%)',
    ].join(';');

    this.container.appendChild(overlay);
    this.container.style.position = 'relative';
    this.overlay = overlay;
    if (typeof window !== 'undefined') {
      window.addEventListener('keydown', this.onKeyDown, { passive: false });
    }
    this.render();
  }

  private render(): void {
    const overlay = this.overlay;
    if (overlay === null) {
      return;
    }
    overlay.replaceChildren();

    // Top: logo + tagline.
    const top = document.createElement('div');
    top.style.cssText = 'display:flex;flex-direction:column;align-items:center;gap:2px';
    const logo = document.createElement('div');
    logo.textContent = STRINGS.HOME_HUB_LOGO;
    logo.style.cssText =
      'font-size:clamp(34px,5.6vw,66px);font-weight:900;letter-spacing:6px;color:#fff;text-shadow:0 0 26px rgba(0,229,255,0.45), 0 6px 0 rgba(0,0,0,0.45)';
    top.appendChild(logo);
    const subtitle = document.createElement('div');
    subtitle.textContent = STRINGS.HOME_HUB_SUBTITLE;
    subtitle.style.cssText =
      'font-size:12px;font-weight:700;letter-spacing:3px;color:#80deea;opacity:0.9';
    top.appendChild(subtitle);
    overlay.appendChild(top);

    // Center: primary action stack centered above the open gap between P1 and P2.
    const center = document.createElement('div');
    center.setAttribute('data-hub-center', 'true');
    center.style.cssText = [
      'flex:1',
      'display:flex',
      'flex-direction:column',
      'align-items:center',
      'justify-content:center',
      'gap:10px',
      'pointer-events:none',
    ].join(';');

    const actions = document.createElement('div');
    actions.style.cssText = [
      'display:flex',
      'flex-direction:column',
      'align-items:center',
      'gap:10px',
      'pointer-events:auto',
    ].join(';');

    const ai = this.buildButton(
      `[1]  ${STRINGS.HOME_HUB_VS_AI}`,
      'primary',
      'bot',
      () => this.callbacks.onVsAi?.(),
    );
    ai.style.cssText +=
      ';width:min(460px,86vw);justify-content:center;min-height:62px;font-size:19px';
    ai.setAttribute(
      'aria-label',
      `${STRINGS.HOME_HUB_VS_AI} - ${STRINGS.HOME_HUB_VS_AI_DESC}`,
    );
    actions.appendChild(ai);

    const local = this.buildButton(
      `[2]  ${STRINGS.HOME_HUB_LOCAL}`,
      'secondary',
      'local_2p',
      () => this.callbacks.onLocal(),
    );
    local.style.cssText += ';width:min(360px,78vw);justify-content:center';
    local.setAttribute(
      'aria-label',
      `${STRINGS.HOME_HUB_LOCAL} - ${STRINGS.HOME_HUB_LOCAL_DESC}`,
    );
    actions.appendChild(local);

    const row = document.createElement('div');
    row.style.cssText = 'display:flex;gap:9px;flex-wrap:wrap;justify-content:center';
    row.appendChild(
      this.buildButton(`[3]  ${STRINGS.HOME_HUB_TRAINING}`, 'secondary', 'training', () => {
        this.callbacks.onTraining?.();
      }),
    );
    row.appendChild(
      this.buildButton(`[4]  ${STRINGS.HOME_HUB_ONLINE}`, 'secondary', 'online', () => {
        this.callbacks.onOnline();
      }),
    );
    row.appendChild(
      this.buildButton(`[5]  ${STRINGS.HOME_HUB_ARMORY}`, 'secondary', 'armory', () => {
        this.callbacks.onArmory();
      }),
    );
    row.appendChild(
      this.buildButton(STRINGS.HOME_HUB_SETTINGS, 'secondary', 'settings', () => {
        this.callbacks.onSettings();
      }),
    );
    actions.appendChild(row);
    center.appendChild(actions);
    overlay.appendChild(center);

    // Bottom: keycap control guides below P1 (left) and P2 (right), or touch note.
    const bottom = document.createElement('div');
    bottom.style.cssText = [
      'display:flex',
      'align-items:flex-end',
      this.options.touchOnly ? 'justify-content:center' : 'justify-content:space-between',
      'gap:16px',
      'pointer-events:none',
    ].join(';');

    if (this.options.touchOnly) {
      const touchNote = document.createElement('div');
      touchNote.className = 'hub-keys';
      touchNote.style.textAlign = 'center';
      touchNote.style.color = P1_COLOR;
      touchNote.style.fontSize = '11px';
      touchNote.style.fontWeight = '700';
      touchNote.textContent = STRINGS.HOME_HUB_TOUCH_NOTE;
      bottom.appendChild(touchNote);
    } else {
      bottom.appendChild(this.buildKeyGuide(1));
      bottom.appendChild(this.buildKeyGuide(2));
    }
    overlay.appendChild(bottom);

    const footer = document.createElement('div');
    footer.textContent = STRINGS.HOME_HUB_PRIVACY;
    footer.style.cssText =
      'margin-top:6px;font-size:9px;opacity:0.5;text-align:center;pointer-events:none';
    overlay.appendChild(footer);
  }

  private buildKeyGuide(side: 1 | 2): HTMLDivElement {
    const color = side === 1 ? P1_COLOR : P2_COLOR;
    const kb = this.keyBindings;
    const box = document.createElement('div');
    box.className = side === 1 ? 'hub-keys hub-keys--p1' : 'hub-keys hub-keys--p2';
    box.setAttribute('data-hub-keys', side === 1 ? 'p1' : 'p2');
    box.style.borderColor = `${color}44`;

    const title = document.createElement('div');
    title.textContent = side === 1 ? STRINGS.DUEL_P1 : STRINGS.DUEL_P2;
    title.style.cssText = `font-size:11px;font-weight:900;letter-spacing:1.2px;color:${color}`;
    box.appendChild(title);

    const grid = document.createElement('div');
    grid.className = 'hub-keys__grid';

    const pairs: readonly [string, string][] =
      side === 1
        ? [
            [
              `${formatKeyCodeLabel(kb.p1MoveLeft)}/${formatKeyCodeLabel(kb.p1MoveRight)}`,
              STRINGS.HOME_HUB_KEY_MOVE,
            ],
            [formatKeyCodeLabel(kb.p1Jump), STRINGS.HOME_HUB_KEY_JUMP],
            [`${formatKeyCodeLabel(kb.p1Attack)}/Space`, STRINGS.HOME_HUB_KEY_ATK],
            [formatKeyCodeLabel(kb.p1Skill), STRINGS.HOME_HUB_KEY_SKILL],
            [formatKeyCodeLabel(kb.p1Ultimate), STRINGS.HOME_HUB_KEY_ULT],
            [
              `${formatKeyCodeLabel(kb.p1WeaponPrev)}/${formatKeyCodeLabel(kb.p1WeaponNext)}`,
              STRINGS.HOME_HUB_KEY_WEP,
            ],
          ]
        : [
            [
              `${formatKeyCodeLabel(kb.p2MoveLeft)}/${formatKeyCodeLabel(kb.p2MoveRight)}`,
              STRINGS.HOME_HUB_KEY_MOVE,
            ],
            [formatKeyCodeLabel(kb.p2Jump), STRINGS.HOME_HUB_KEY_JUMP],
            [formatKeyCodeLabel(kb.p2Attack), STRINGS.HOME_HUB_KEY_ATK],
            [formatKeyCodeLabel(kb.p2Skill), STRINGS.HOME_HUB_KEY_SKILL],
            [formatKeyCodeLabel(kb.p2Ultimate), STRINGS.HOME_HUB_KEY_ULT],
            [
              `${formatKeyCodeLabel(kb.p2WeaponPrev)}/${formatKeyCodeLabel(kb.p2WeaponNext)}`,
              STRINGS.HOME_HUB_KEY_WEP,
            ],
          ];

    for (const [keyLabel, actionLabel] of pairs) {
      const item = document.createElement('div');
      item.className = 'hub-keys__item';
      item.appendChild(createKeycapEl(keyLabel, color));
      const label = document.createElement('span');
      label.textContent = actionLabel;
      item.appendChild(label);
      grid.appendChild(item);
    }

    box.appendChild(grid);
    return box;
  }

  hide(): void {
    if (typeof window !== 'undefined') {
      window.removeEventListener('keydown', this.onKeyDown);
    }
    this.hidePlaceholder();
    if (this.overlay !== null) {
      this.overlay.remove();
      this.overlay = null;
    }
  }

  /** Small, self-contained Phase 2 stub. */
  showOnlinePlaceholder(): void {
    if (this.placeholder !== null || this.overlay === null) {
      return;
    }
    const panel = document.createElement('div');
    panel.setAttribute('data-ui-control', 'true');
    panel.setAttribute('data-online-placeholder', 'true');
    panel.style.cssText = [
      'position:absolute',
      'inset:0',
      'display:flex',
      'flex-direction:column',
      'align-items:center',
      'justify-content:center',
      'gap:14px',
      'padding:20px',
      'box-sizing:border-box',
      'background:rgba(8,12,20,0.86)',
      'z-index:40',
      'color:#eceff1',
      'text-align:center',
      'pointer-events:auto',
    ].join(';');

    const title = document.createElement('div');
    title.textContent = STRINGS.ONLINE_PLACEHOLDER_TITLE;
    title.style.cssText =
      'font:800 34px/1.1 Rubik, system-ui, sans-serif; color:#ffd54f; letter-spacing:2px;';
    panel.appendChild(title);

    const body = document.createElement('div');
    body.textContent = STRINGS.ONLINE_PLACEHOLDER_BODY;
    body.style.cssText =
      'max-width:520px; font:500 16px/1.5 Inter, system-ui, sans-serif; color:#cfd8dc;';
    panel.appendChild(body);

    const back = this.buildButton(
      STRINGS.ONLINE_PLACEHOLDER_CLOSE,
      'secondary',
      null,
      () => this.hidePlaceholder(),
    );
    panel.appendChild(back);

    this.container.appendChild(panel);
    this.placeholder = panel;
  }

  private hidePlaceholder(): void {
    if (this.placeholder !== null) {
      this.placeholder.remove();
      this.placeholder = null;
    }
  }

  destroy(): void {
    this.hide();
  }

  private buildButton(
    label: string,
    kind: 'primary' | 'secondary',
    icon: UiIconKind | null,
    onClick: () => void,
  ): HTMLButtonElement {
    const button = document.createElement('button');
    button.type = 'button';
    button.setAttribute('data-ui-control', 'true');
    button.className =
      kind === 'primary'
        ? 'arcade-btn arcade-btn--primary'
        : 'arcade-btn arcade-btn--secondary';
    if (icon !== null) {
      button.appendChild(
        createUiIconSvg(
          icon,
          kind === 'primary' ? 20 : 15,
          kind === 'primary' ? '#0f141e' : '#eceff1',
        ),
      );
    }
    const text = document.createElement('span');
    text.textContent = label;
    button.appendChild(text);
    button.style.cssText =
      kind === 'primary'
        ? 'pointer-events:auto;min-height:52px;border-radius:12px;font:900 17px/1.1 ' +
          FONT_STACK +
          ';letter-spacing:1.5px;cursor:pointer'
        : 'pointer-events:auto;min-height:38px;border-radius:9px;padding:0 14px;font:800 12px/1.1 ' +
          FONT_STACK +
          ';letter-spacing:1px;cursor:pointer';
    applyNineSliceDomStyle(
      button,
      kind === 'primary' ? 'btn_primary' : 'btn_secondary',
      kind === 'primary' ? 14 : 10,
    );
    button.addEventListener('click', onClick);
    button.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
    });
    return button;
  }
}
