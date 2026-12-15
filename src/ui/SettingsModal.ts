import {
  DEFAULT_KEY_BINDINGS,
  DEFAULT_SETTINGS,
  detectP2Preset,
  findBindingConflict,
  isValidKeyCode,
  P1_KEY_ACTIONS,
  P2_KEY_ACTIONS,
  withP2Preset,
  type GameSettings,
  type KeyAction,
  type P2Preset,
} from '../config/settings';
import type { ColorblindMode } from '../config/constants';
import { STRINGS } from '../config/strings';
import { formatKeyCodeLabel } from './icons';
import { applyNineSliceDomStyle } from './uiAssetStyles';

const FONT_STACK =
  'system-ui, -apple-system, Segoe UI, Roboto, Helvetica, Arial, sans-serif';

/**
 * Anything focusable inside the panel. Kept as a selector (not a cached list) so
 * the trap always sees the controls of the latest render.
 */
const FOCUSABLE_SELECTOR =
  'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [href], [tabindex]:not([tabindex="-1"])';

export interface SettingsModalCallbacks {
  onSettingsChanged(settings: GameSettings): void;
  onClose(): void;
  isDesktop: boolean;
}

const KEY_LABELS: Record<KeyAction, string> = {
  p1MoveLeft: STRINGS.SETTINGS_KEY_MOVE_LEFT,
  p1MoveRight: STRINGS.SETTINGS_KEY_MOVE_RIGHT,
  p1Jump: STRINGS.SETTINGS_KEY_JUMP,
  p1Attack: STRINGS.SETTINGS_KEY_ATTACK,
  p1Skill: STRINGS.SETTINGS_KEY_SKILL,
  p1Ultimate: STRINGS.SETTINGS_KEY_ULTIMATE,
  p1WeaponPrev: STRINGS.SETTINGS_KEY_WEAPON_PREV,
  p1WeaponNext: STRINGS.SETTINGS_KEY_WEAPON_NEXT,
  p2MoveLeft: STRINGS.SETTINGS_KEY_MOVE_LEFT,
  p2MoveRight: STRINGS.SETTINGS_KEY_MOVE_RIGHT,
  p2Jump: STRINGS.SETTINGS_KEY_JUMP,
  p2Attack: STRINGS.SETTINGS_KEY_ATTACK,
  p2Skill: STRINGS.SETTINGS_KEY_SKILL,
  p2Ultimate: STRINGS.SETTINGS_KEY_ULTIMATE,
  p2WeaponPrev: STRINGS.SETTINGS_KEY_WEAPON_PREV,
  p2WeaponNext: STRINGS.SETTINGS_KEY_WEAPON_NEXT,
};

function keyCodeLabel(code: string): string {
  return formatKeyCodeLabel(code);
}

/**
 * Week 8 accessibility panel: separate SFX/BGM sliders, master mute, colorblind
 * palettes and desktop key remapping. Everything writes through immediately so
 * the preview is live (audio levels and palette update without a rebuild).
 */
export class SettingsModal {
  private readonly container: HTMLElement;
  private readonly callbacks: SettingsModalCallbacks;
  private overlay: HTMLDivElement | null = null;
  private settings: GameSettings = { ...DEFAULT_SETTINGS };
  private pendingAction: KeyAction | null = null;
  private message = '';
  /** `document.body.style.overflow` captured before the panel locked scrolling. */
  private previousBodyOverflow: string | null = null;
  /** Set by show() so the next render parks focus on the first button. */
  private focusFirstOnRender = false;

  private readonly onKeyDown = (e: KeyboardEvent): void => {
    if (this.overlay === null || e.repeat) {
      return;
    }
    const pending = this.pendingAction;
    if (pending !== null) {
      e.preventDefault();
      e.stopPropagation();
      if (e.code === 'Escape') {
        this.pendingAction = null;
        this.message = '';
        this.render();
        return;
      }
      if (!isValidKeyCode(e.code)) {
        this.message = STRINGS.SETTINGS_KEY_RESERVED;
        this.render();
        return;
      }
      // Space is a fixed attack alias and is rejected by isValidKeyCode above;
      // ShiftRight is bindable (P2's default ultimate).
      const conflict = findBindingConflict(this.settings.keyBindings, e.code, pending);
      if (conflict !== null) {
        this.message = STRINGS.SETTINGS_KEY_CONFLICT;
        this.render();
        return;
      }
      this.settings = {
        ...this.settings,
        keyBindings: { ...this.settings.keyBindings, [pending]: e.code },
      };
      this.pendingAction = null;
      this.message = '';
      this.emitChange();
      this.render();
      return;
    }
    if (e.code === 'Tab') {
      this.trapTab(e);
      return;
    }
    if (e.code === 'Escape') {
      e.preventDefault();
      this.hide();
    }
  };

  constructor(container: HTMLElement, callbacks: SettingsModalCallbacks) {
    this.container = container;
    this.callbacks = callbacks;
  }

  get visible(): boolean {
    return this.overlay !== null;
  }

  show(settings: GameSettings): void {
    this.settings = {
      ...settings,
      keyBindings: { ...settings.keyBindings },
    };
    if (this.overlay === null) {
      this.overlay = document.createElement('div');
      this.overlay.id = 'settings-modal';
      this.overlay.setAttribute('data-ui-control', 'true');
      this.overlay.setAttribute('role', 'dialog');
      this.overlay.setAttribute('aria-modal', 'true');
      this.overlay.setAttribute('aria-label', STRINGS.SETTINGS_TITLE);
      this.overlay.style.cssText = [
        'position:absolute',
        'inset:0',
        'display:flex',
        'flex-direction:column',
        'align-items:center',
        'gap:10px',
        'padding:20px',
        'box-sizing:border-box',
        // Near-opaque panel so the home hub title cannot bleed through, and a
        // z-index above the home hub (30) / armory (33).
        'background:rgba(6,9,14,0.98)',
        'font-family:' + FONT_STACK,
        'color:#eceff1',
        'z-index:60',
        'overflow:auto',
      ].join(';');
      this.container.appendChild(this.overlay);
      this.container.style.position = 'relative';
      this.lockBackgroundScroll();
      if (typeof window !== 'undefined') {
        window.addEventListener('keydown', this.onKeyDown, { passive: false });
      }
    }
    this.pendingAction = null;
    this.message = '';
    this.focusFirstOnRender = true;
    this.render();
  }

  hide(): void {
    if (this.overlay === null) {
      return;
    }
    this.overlay.remove();
    this.overlay = null;
    this.pendingAction = null;
    this.focusFirstOnRender = false;
    this.restoreBackgroundScroll();
    if (typeof window !== 'undefined') {
      window.removeEventListener('keydown', this.onKeyDown);
    }
    this.callbacks.onClose();
  }

  /** P1.6: the panel owns the viewport, so the page behind cannot scroll. */
  private lockBackgroundScroll(): void {
    if (typeof document === 'undefined' || !document.body) {
      return;
    }
    if (this.previousBodyOverflow === null) {
      this.previousBodyOverflow = document.body.style.overflow;
    }
    document.body.style.overflow = 'hidden';
  }

  private restoreBackgroundScroll(): void {
    if (
      this.previousBodyOverflow === null ||
      typeof document === 'undefined' ||
      !document.body
    ) {
      this.previousBodyOverflow = null;
      return;
    }
    document.body.style.overflow = this.previousBodyOverflow;
    this.previousBodyOverflow = null;
  }

  private focusableElements(): HTMLElement[] {
    const overlay = this.overlay;
    if (overlay === null || typeof overlay.querySelectorAll !== 'function') {
      return [];
    }
    return Array.from(overlay.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR));
  }

  private focusButtons(): HTMLButtonElement[] {
    const overlay = this.overlay;
    if (overlay === null || typeof overlay.querySelectorAll !== 'function') {
      return [];
    }
    return Array.from(overlay.querySelectorAll<HTMLButtonElement>('button')).filter(
      (button) => !button.disabled,
    );
  }

  /** P1.6: Tab / Shift+Tab cycle inside the panel instead of escaping it. */
  private trapTab(e: KeyboardEvent): void {
    const focusable = this.focusableElements();
    if (focusable.length === 0) {
      e.preventDefault();
      return;
    }
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    const active =
      typeof document !== 'undefined' ? document.activeElement : null;
    const inside =
      active !== null && this.overlay !== null && this.overlay.contains(active);
    if (e.shiftKey) {
      if (!inside || active === first) {
        e.preventDefault();
        last.focus();
      }
      return;
    }
    if (!inside || active === last) {
      e.preventDefault();
      first.focus();
    }
  }

  private emitChange(): void {
    this.callbacks.onSettingsChanged({
      ...this.settings,
      keyBindings: { ...this.settings.keyBindings },
    });
  }

  private render(): void {
    const overlay = this.overlay;
    if (overlay === null) {
      return;
    }
    // replaceChildren() blurs the active control, so remember which button had
    // focus and restore it once the new DOM exists (keeps keyboard flow after
    // mute / rebind / preset clicks).
    const focusedButton = this.focusedButtonIndex();
    overlay.replaceChildren();

    const title = document.createElement('div');
    title.textContent = STRINGS.SETTINGS_TITLE;
    title.style.cssText =
      'font-size:clamp(24px,5vw,34px);font-weight:800;letter-spacing:1px;color:#00e5ff';
    overlay.appendChild(title);

    const subtitle = document.createElement('div');
    subtitle.textContent = STRINGS.SETTINGS_SUBTITLE;
    subtitle.style.cssText = 'font-size:13px;opacity:0.8;text-align:center';
    overlay.appendChild(subtitle);

    overlay.appendChild(
      this.buildSlider(
        STRINGS.SETTINGS_SFX,
        this.settings.sfxVolume,
        (value) => {
          this.settings = { ...this.settings, sfxVolume: value };
          this.emitChange();
        },
      ),
    );
    overlay.appendChild(
      this.buildSlider(
        STRINGS.SETTINGS_BGM,
        this.settings.bgmVolume,
        (value) => {
          this.settings = { ...this.settings, bgmVolume: value };
          this.emitChange();
        },
      ),
    );

    overlay.appendChild(
      this.buildMuteRow(),
    );

    overlay.appendChild(this.buildColorblindRow());

    if (this.callbacks.isDesktop) {
      overlay.appendChild(
        this.buildHeader(STRINGS.SETTINGS_KEYS_HEADER, '#ffd54f'),
      );
      overlay.appendChild(
        this.buildHeader(STRINGS.SETTINGS_P1_HEADER, '#00e5ff'),
      );
      for (const action of P1_KEY_ACTIONS) {
        overlay.appendChild(this.buildKeyRow(action));
      }
      overlay.appendChild(
        this.buildHeader(STRINGS.SETTINGS_P2_HEADER, '#76ff03'),
      );
      for (const action of P2_KEY_ACTIONS) {
        overlay.appendChild(this.buildKeyRow(action));
      }
      const hint = document.createElement('div');
      hint.textContent =
        this.message.length > 0
          ? this.message
          : STRINGS.SETTINGS_REBIND_HINT;
      hint.style.cssText = `width:min(620px,94vw);font-size:12px;text-align:${
        this.message.length > 0 ? 'center' : 'left'
      };color:${this.message.length > 0 ? '#ff8a65' : '#90a4ae'}`;
      overlay.appendChild(hint);

      const buttonRow = document.createElement('div');
      buttonRow.style.cssText =
        'display:flex;gap:8px;justify-content:center;flex-wrap:wrap';

      const reset = document.createElement('button');
      reset.type = 'button';
      reset.setAttribute('data-ui-control', 'true');
      reset.textContent = STRINGS.SETTINGS_RESET_KEYS;
      reset.style.cssText =
        'padding:8px 16px;border-radius:8px;border:1px solid #45526b;background:#161c28;color:#eceff1;font-weight:700;font-size:13px;cursor:pointer';
      applyNineSliceDomStyle(reset, 'btn_secondary', 8);
      reset.addEventListener('click', () => {
        this.settings = {
          ...this.settings,
          keyBindings: { ...DEFAULT_KEY_BINDINGS },
        };
        this.message = '';
        this.emitChange();
        this.render();
      });
      buttonRow.appendChild(reset);

      // Label reads as the preset it switches TO.
      const presetButton = document.createElement('button');
      presetButton.type = 'button';
      presetButton.setAttribute('data-ui-control', 'true');
      presetButton.textContent =
        detectP2Preset(this.settings.keyBindings) === 'numpad'
          ? STRINGS.SETTINGS_P2_PRESET_LAPTOP
          : STRINGS.SETTINGS_P2_PRESET_NUMPAD;
      presetButton.style.cssText =
        'padding:8px 16px;border-radius:8px;border:1px solid #76ff03;background:#161c28;color:#76ff03;font-weight:700;font-size:13px;cursor:pointer';
      applyNineSliceDomStyle(presetButton, 'btn_secondary', 8);
      presetButton.addEventListener('click', () => {
        const next: P2Preset =
          detectP2Preset(this.settings.keyBindings) === 'numpad'
            ? 'laptop'
            : 'numpad';
        this.settings = {
          ...this.settings,
          keyBindings: withP2Preset(this.settings.keyBindings, next),
        };
        this.message = '';
        this.emitChange();
        this.render();
      });
      buttonRow.appendChild(presetButton);
      overlay.appendChild(buttonRow);

      const presetHint = document.createElement('div');
      presetHint.textContent = STRINGS.SETTINGS_P2_PRESET_HINT;
      presetHint.style.cssText =
        'font-size:11px;color:#90a4ae;width:min(620px,94vw);text-align:center';
      overlay.appendChild(presetHint);
    } else {
      const note = document.createElement('div');
      note.textContent = STRINGS.SETTINGS_TOUCH_NOTE;
      note.style.cssText =
        'width:min(620px,94vw);font-size:12px;opacity:0.7';
      overlay.appendChild(note);
    }

    const close = document.createElement('button');
    close.type = 'button';
    close.setAttribute('data-ui-control', 'true');
    close.textContent = STRINGS.SETTINGS_CLOSE_BUTTON;
    close.style.cssText = [
      'padding:10px 28px',
      'border-radius:10px',
      'border:2px solid #00e5ff',
      'background:#161c28',
      'color:#eceff1',
      'font-weight:800',
      'font-size:15px',
      'cursor:pointer',
      'margin-top:6px',
    ].join(';');
    applyNineSliceDomStyle(close, 'btn_secondary', 10);
    close.addEventListener('click', () => this.hide());
    overlay.appendChild(close);

    this.restoreFocus(focusedButton);
  }

  private focusedButtonIndex(): number {
    if (typeof document === 'undefined' || document.activeElement === null) {
      return -1;
    }
    return this.focusButtons().indexOf(
      document.activeElement as HTMLButtonElement,
    );
  }

  /** P1.6: first button gets focus on open; later renders keep the old target. */
  private restoreFocus(previousIndex: number): void {
    const buttons = this.focusButtons();
    if (buttons.length === 0) {
      return;
    }
    if (this.focusFirstOnRender) {
      this.focusFirstOnRender = false;
      buttons[0].focus();
      return;
    }
    if (previousIndex < 0) {
      return;
    }
    buttons[Math.min(previousIndex, buttons.length - 1)].focus();
  }

  private buildHeader(text: string, color: string): HTMLDivElement {
    const header = document.createElement('div');
    header.textContent = text;
    header.style.cssText = `width:min(620px,94vw);margin-top:8px;font-size:13px;font-weight:800;letter-spacing:1px;color:${color}`;
    return header;
  }

  private buildSlider(
    label: string,
    value: number,
    onChange: (value: number) => void,
  ): HTMLDivElement {
    const row = document.createElement('div');
    row.style.cssText = [
      'display:flex',
      'align-items:center',
      'gap:12px',
      'width:min(620px,94vw)',
    ].join(';');

    const name = document.createElement('div');
    name.textContent = label;
    name.style.cssText = 'flex:1;font-size:14px;font-weight:700';

    const input = document.createElement('input');
    input.type = 'range';
    input.min = '0';
    input.max = '100';
    input.step = '5';
    input.value = String(Math.round(value * 100));
    input.setAttribute('data-ui-control', 'true');
    input.style.cssText = 'flex:2;accent-color:#00e5ff;cursor:pointer';

    const readout = document.createElement('div');
    readout.textContent = `${Math.round(value * 100)}%`;
    readout.style.cssText =
      'width:44px;text-align:right;font-size:13px;font-weight:700;color:#90a4ae';

    input.addEventListener('input', () => {
      const next = Number(input.value) / 100;
      readout.textContent = `${Math.round(next * 100)}%`;
      onChange(next);
    });

    row.appendChild(name);
    row.appendChild(input);
    row.appendChild(readout);
    return row;
  }

  private buildMuteRow(): HTMLDivElement {
    const row = document.createElement('div');
    row.style.cssText =
      'display:flex;align-items:center;gap:12px;width:min(620px,94vw)';

    const name = document.createElement('div');
    name.textContent = STRINGS.SETTINGS_MUTE;
    name.style.cssText = 'flex:1;font-size:14px;font-weight:700';

    const button = document.createElement('button');
    button.type = 'button';
    button.setAttribute('data-ui-control', 'true');
    button.textContent = this.settings.muted ? 'ON' : 'OFF';
    button.style.cssText = [
      'min-width:72px',
      'padding:8px 14px',
      'border-radius:8px',
      'border:2px solid ' + (this.settings.muted ? '#ff8a65' : '#76ff03'),
      'background:#161c28',
      'color:#eceff1',
      'font-weight:800',
      'font-size:13px',
      'cursor:pointer',
    ].join(';');
    button.addEventListener('click', () => {
      this.settings = { ...this.settings, muted: !this.settings.muted };
      this.emitChange();
      this.render();
    });

    row.appendChild(name);
    row.appendChild(button);
    return row;
  }

  private buildColorblindRow(): HTMLDivElement {
    const row = document.createElement('div');
    row.style.cssText =
      'display:flex;align-items:center;gap:12px;width:min(620px,94vw)';

    const name = document.createElement('div');
    name.textContent = STRINGS.SETTINGS_COLORBLIND;
    name.style.cssText = 'flex:1;font-size:14px;font-weight:700';

    const select = document.createElement('select');
    select.setAttribute('data-ui-control', 'true');
    select.style.cssText =
      'flex:1.4;padding:7px;border-radius:8px;border:1px solid #45526b;background:#161c28;color:#eceff1;font-size:13px;font-weight:700';
    const options: readonly { value: ColorblindMode; label: string }[] = [
      { value: 'default', label: STRINGS.SETTINGS_COLORBLIND_DEFAULT },
      { value: 'deuteranopia', label: STRINGS.SETTINGS_COLORBLIND_DEUTERANOPIA },
      { value: 'tritanopia', label: STRINGS.SETTINGS_COLORBLIND_TRITANOPIA },
    ];
    for (const option of options) {
      const el = document.createElement('option');
      el.value = option.value;
      el.textContent = option.label;
      if (option.value === this.settings.colorblindMode) {
        el.selected = true;
      }
      select.appendChild(el);
    }
    select.addEventListener('change', () => {
      const value = select.value;
      if (
        value === 'default' ||
        value === 'deuteranopia' ||
        value === 'tritanopia'
      ) {
        this.settings = { ...this.settings, colorblindMode: value };
        this.emitChange();
      }
    });

    row.appendChild(name);
    row.appendChild(select);
    return row;
  }

  private buildKeyRow(action: KeyAction): HTMLDivElement {
    const row = document.createElement('div');
    row.style.cssText = [
      'display:flex',
      'align-items:center',
      'gap:12px',
      'width:min(620px,94vw)',
      'padding:6px 12px',
      'box-sizing:border-box',
      'border:1px solid #45526b',
      'border-radius:8px',
      'background:#161c28',
    ].join(';');

    const name = document.createElement('div');
    name.textContent = KEY_LABELS[action];
    name.style.cssText = 'flex:1;font-size:13px;font-weight:700';

    const button = document.createElement('button');
    button.type = 'button';
    button.setAttribute('data-ui-control', 'true');
    const isPending = this.pendingAction === action;
    button.textContent = isPending
      ? 'Press key...'
      : keyCodeLabel(this.settings.keyBindings[action]);
    button.style.cssText = [
      'min-width:104px',
      'padding:7px 12px',
      'border-radius:8px',
      'border:2px solid ' + (isPending ? '#ffd54f' : '#45526b'),
      'background:#223047',
      'color:#eceff1',
      'font-weight:800',
      'font-size:13px',
      'cursor:pointer',
    ].join(';');
    button.addEventListener('click', () => {
      this.pendingAction = action;
      this.message = '';
      this.render();
    });

    row.appendChild(name);
    row.appendChild(button);
    return row;
  }
}
