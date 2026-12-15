import { MAP_ORDER, type MapId } from '../config/maps';
import { STRINGS } from '../config/strings';
import { WEAPONS, WEAPON_SLOT_ORDER, type WeaponId } from '../config/weapons';
import type { TrainingDummyMode } from '../gameplay/TrainingDummy';
import { createKeycapEl, createWeaponSpriteImg } from './icons';
import { applyNineSliceDomStyle } from './uiAssetStyles';
import { getWeaponDisplayName } from './weaponLabels';

const FONT_STACK =
  'Rubik, Inter, system-ui, -apple-system, Segoe UI, Roboto, Helvetica, Arial, sans-serif';
const MONO_STACK =
  'ui-monospace, SFMono-Regular, Menlo, Consolas, Liberation Mono, monospace';
const AMBER = '#ffd54f';
const DANGER = '#ff8a65';
const P1_COLOR = '#00e5ff';

/** Modals that swallow the F6/F7/F8 shortcuts while they are on screen. */
const BLOCKING_MODAL_IDS: readonly string[] = ['settings-modal', 'pause-modal'];

export interface TrainingToolbarCallbacks {
  onWeapon(id: WeaponId): void;
  onMap(id: MapId): void;
  onFullUlt(): void;
  onDummyMode(mode: TrainingDummyMode): void;
  onReset(): void;
}

/**
 * Training-room DOM overlay pinned to the bottom of the mount element.
 *
 * Row 1 is the 12-weapon palette (slot number on a keycap plus the in-game
 * sprite and name), row 2 is the map strip with FULL ULT / DUMMY / RESET, and
 * the footer carries the combo readout plus the hint line. The toolbar is
 * hidden by default and only owns a window keydown listener while visible
 * (F6 full ult, F7 dummy cycle, F8 reset). `updateCombo` is allocation-free
 * when the numbers did not change so the controller can call it every frame.
 */
export class TrainingToolbar {
  private readonly container: HTMLElement;
  private readonly callbacks: TrainingToolbarCallbacks;
  private overlay: HTMLDivElement | null = null;
  private weaponId: WeaponId = WEAPON_SLOT_ORDER[0];
  private mapId: MapId = MAP_ORDER[0];
  private dummyMode: TrainingDummyMode = 'stand';
  private comboHits = 0;
  private comboDamage = 0;
  private comboEl: HTMLDivElement | null = null;
  private damageEl: HTMLDivElement | null = null;

  private readonly onKeyDown = (e: KeyboardEvent): void => {
    if (this.overlay === null || e.repeat) {
      return;
    }
    if (this.isEditableTarget(e.target) || this.hasBlockingModal()) {
      return;
    }
    if (e.code === 'F6') {
      e.preventDefault();
      this.callbacks.onFullUlt();
    } else if (e.code === 'F7') {
      e.preventDefault();
      this.cycleDummyMode();
    } else if (e.code === 'F8') {
      e.preventDefault();
      this.callbacks.onReset();
    }
  };

  constructor(container: HTMLElement, callbacks: TrainingToolbarCallbacks) {
    this.container = container;
    this.callbacks = callbacks;
  }

  get visible(): boolean {
    return this.overlay !== null;
  }

  show(): void {
    if (this.overlay !== null) {
      this.render();
      return;
    }
    const overlay = document.createElement('div');
    overlay.id = 'training-toolbar';
    overlay.setAttribute('data-ui-control', 'true');
    overlay.setAttribute('data-training-toolbar', 'true');
    overlay.style.cssText = [
      'position:absolute',
      'left:0',
      'right:0',
      'bottom:0',
      'display:flex',
      'flex-direction:column',
      'gap:5px',
      'padding:8px 12px 7px',
      'box-sizing:border-box',
      'border-top:1px solid #263349',
      'background:linear-gradient(180deg, rgba(9,14,22,0.82), rgba(5,8,13,0.94))',
      `font-family:${FONT_STACK}`,
      'color:#eceff1',
      'z-index:30',
    ].join(';');
    this.container.appendChild(overlay);
    this.container.style.position = 'relative';
    this.overlay = overlay;
    if (typeof window !== 'undefined') {
      window.addEventListener('keydown', this.onKeyDown, { passive: false });
    }
    this.render();
  }

  hide(): void {
    if (typeof window !== 'undefined') {
      window.removeEventListener('keydown', this.onKeyDown);
    }
    this.comboEl = null;
    this.damageEl = null;
    if (this.overlay !== null) {
      this.overlay.remove();
      this.overlay = null;
    }
  }

  destroy(): void {
    this.hide();
  }

  setWeapon(id: WeaponId): void {
    if (this.weaponId === id) {
      return;
    }
    this.weaponId = id;
    if (this.overlay !== null) {
      this.render();
    }
  }

  setMap(id: MapId): void {
    if (this.mapId === id) {
      return;
    }
    this.mapId = id;
    if (this.overlay !== null) {
      this.render();
    }
  }

  setDummyMode(mode: TrainingDummyMode): void {
    if (this.dummyMode === mode) {
      return;
    }
    this.dummyMode = mode;
    if (this.overlay !== null) {
      this.render();
    }
  }

  /**
   * Hot-path combo readout: compares the rounded numbers first so an unchanged
   * frame neither allocates a string nor touches the DOM.
   */
  updateCombo(hits: number, damage: number): void {
    const nextHits = Math.round(hits);
    const nextDamage = Math.round(damage);
    if (nextHits === this.comboHits && nextDamage === this.comboDamage) {
      return;
    }
    this.comboHits = nextHits;
    this.comboDamage = nextDamage;
    if (this.comboEl !== null) {
      this.comboEl.textContent = `${STRINGS.TRAINING_COMBO} ${nextHits}`;
    }
    if (this.damageEl !== null) {
      this.damageEl.textContent = `${STRINGS.TRAINING_DAMAGE} ${nextDamage}`;
    }
  }

  private isEditableTarget(target: EventTarget | null): boolean {
    if (target === null || typeof target !== 'object') {
      return false;
    }
    const tagName = (target as { tagName?: string }).tagName;
    return tagName === 'INPUT' || tagName === 'TEXTAREA';
  }

  private hasBlockingModal(): boolean {
    if (
      typeof document === 'undefined' ||
      typeof document.getElementById !== 'function'
    ) {
      return false;
    }
    for (const id of BLOCKING_MODAL_IDS) {
      if (document.getElementById(id) !== null) {
        return true;
      }
    }
    return false;
  }

  private cycleDummyMode(): void {
    const next: TrainingDummyMode =
      this.dummyMode === 'stand'
        ? 'evade'
        : this.dummyMode === 'evade'
          ? 'spar'
          : 'stand';
    this.setDummyMode(next);
    this.callbacks.onDummyMode(next);
  }

  private dummyLabel(mode: TrainingDummyMode): string {
    if (mode === 'evade') return STRINGS.TRAINING_DUMMY_EVADE;
    if (mode === 'spar') return STRINGS.TRAINING_DUMMY_SPAR;
    return STRINGS.TRAINING_DUMMY_STAND;
  }

  private mapLabel(id: MapId): string {
    if (id === 'sky_bridges') return STRINGS.MAP_NAME_SKY_BRIDGES;
    if (id === 'magma_foundry') return STRINGS.MAP_NAME_MAGMA_FOUNDRY;
    if (id === 'cyber_lab') return STRINGS.MAP_NAME_CYBER_LAB;
    return STRINGS.MAP_NAME_RIFT_COLOSSEUM;
  }

  private render(): void {
    const overlay = this.overlay;
    if (overlay === null) {
      return;
    }
    overlay.replaceChildren();
    overlay.appendChild(this.buildWeaponRow());
    overlay.appendChild(this.buildControlRow());
    overlay.appendChild(this.buildFooter());
  }

  private buildWeaponRow(): HTMLDivElement {
    const row = document.createElement('div');
    row.setAttribute('data-training-row', 'weapons');
    row.style.cssText =
      'display:flex;align-items:stretch;gap:4px;flex-wrap:wrap';

    for (const id of WEAPON_SLOT_ORDER) {
      const active = id === this.weaponId;
      const name = getWeaponDisplayName(id);
      const button = document.createElement('button');
      button.type = 'button';
      button.setAttribute('data-ui-control', 'true');
      button.setAttribute('data-training-weapon', id);
      button.setAttribute('data-weapon-tile', id);
      button.setAttribute('data-active', active ? 'true' : 'false');
      button.setAttribute('aria-pressed', active ? 'true' : 'false');
      button.setAttribute('aria-label', name);
      button.title = name;
      button.style.cssText = [
        'flex:1 1 78px',
        'min-width:0',
        'display:flex',
        'align-items:center',
        'justify-content:center',
        'gap:4px',
        'padding:3px 5px',
        'border-radius:7px',
        'cursor:pointer',
        'line-height:1',
        `border:2px solid ${active ? AMBER : '#45526b'}`,
        `background:${active ? 'rgba(255,213,79,0.16)' : '#111722'}`,
        `box-shadow:${active ? '0 0 10px rgba(255,213,79,0.45)' : 'none'}`,
        'overflow:hidden',
      ].join(';');
      applyNineSliceDomStyle(button, 'btn_secondary', 8);
      button.appendChild(
        createKeycapEl(
          String(WEAPONS[id].slot),
          active ? AMBER : P1_COLOR,
        ),
      );
      button.appendChild(createWeaponSpriteImg(id, 18, false, 28, -8));
      const label = document.createElement('span');
      label.textContent = name;
      label.style.cssText = [
        'min-width:0',
        'font-size:9px',
        'font-weight:800',
        `color:${active ? AMBER : '#cfd8dc'}`,
        'white-space:nowrap',
        'overflow:hidden',
        'text-overflow:ellipsis',
      ].join(';');
      button.appendChild(label);
      button.addEventListener('click', () => this.callbacks.onWeapon(id));
      row.appendChild(button);
    }
    return row;
  }

  private buildControlRow(): HTMLDivElement {
    const row = document.createElement('div');
    row.setAttribute('data-training-row', 'controls');
    row.style.cssText =
      'display:flex;align-items:center;gap:6px;flex-wrap:wrap';

    const mapLabel = document.createElement('span');
    mapLabel.textContent = STRINGS.TRAINING_MAP;
    mapLabel.style.cssText =
      'font-size:10px;font-weight:900;letter-spacing:2px;color:#8fa3bf';
    row.appendChild(mapLabel);

    for (const id of MAP_ORDER) {
      const active = id === this.mapId;
      const name = this.mapLabel(id);
      const button = document.createElement('button');
      button.type = 'button';
      button.setAttribute('data-ui-control', 'true');
      button.setAttribute('data-training-map', id);
      button.setAttribute('data-map-tile', id);
      button.setAttribute('data-active', active ? 'true' : 'false');
      button.setAttribute('aria-pressed', active ? 'true' : 'false');
      button.title = name;
      button.textContent = name;
      button.style.cssText = [
        'padding:4px 9px',
        'border-radius:7px',
        'font-size:10px',
        'font-weight:900',
        'cursor:pointer',
        `border:1px solid ${active ? AMBER : '#45526b'}`,
        `background:${active ? 'rgba(255,213,79,0.16)' : '#111722'}`,
        `color:${active ? AMBER : '#cfd8dc'}`,
      ].join(';');
      button.addEventListener('click', () => this.callbacks.onMap(id));
      row.appendChild(button);
    }

    row.appendChild(this.buildActionButton(
      'full_ult',
      STRINGS.TRAINING_FULL_ULT,
      'btn_primary',
      AMBER,
      () => this.callbacks.onFullUlt(),
    ));
    row.appendChild(this.buildActionButton(
      'dummy',
      `${STRINGS.TRAINING_DUMMY}: ${this.dummyLabel(this.dummyMode)}`,
      'btn_secondary',
      P1_COLOR,
      () => this.cycleDummyMode(),
    ));
    row.appendChild(this.buildActionButton(
      'reset',
      STRINGS.TRAINING_RESET,
      'btn_secondary',
      DANGER,
      () => this.callbacks.onReset(),
    ));
    return row;
  }

  private buildActionButton(
    action: string,
    label: string,
    assetId: 'btn_primary' | 'btn_secondary',
    color: string,
    onClick: () => void,
  ): HTMLButtonElement {
    const button = document.createElement('button');
    button.type = 'button';
    button.setAttribute('data-ui-control', 'true');
    button.setAttribute('data-training-action', action);
    button.textContent = label;
    button.style.cssText = [
      'padding:4px 11px',
      'border-radius:7px',
      'font-size:10px',
      'font-weight:900',
      'letter-spacing:0.5px',
      'cursor:pointer',
      `border:1px solid ${color}`,
      'background:#111722',
      `color:${color}`,
    ].join(';');
    applyNineSliceDomStyle(button, assetId, 8);
    button.addEventListener('click', onClick);
    return button;
  }

  private buildFooter(): HTMLDivElement {
    const footer = document.createElement('div');
    footer.style.cssText = [
      'display:flex',
      'align-items:center',
      'justify-content:space-between',
      'gap:10px',
      'flex-wrap:wrap',
    ].join(';');

    const hint = document.createElement('div');
    hint.textContent = STRINGS.TRAINING_HINT;
    hint.style.cssText =
      'min-width:0;flex:1 1 auto;font-size:10px;color:#8fa3bf;line-height:1.2';
    footer.appendChild(hint);

    const readout = document.createElement('div');
    readout.style.cssText =
      'display:flex;align-items:center;gap:12px;flex-shrink:0';

    const combo = document.createElement('div');
    combo.setAttribute('data-training-combo', 'true');
    combo.textContent = `${STRINGS.TRAINING_COMBO} ${this.comboHits}`;
    combo.style.cssText = [
      `font-family:${MONO_STACK}`,
      'font-size:12px',
      'font-weight:800',
      `color:${AMBER}`,
      'white-space:nowrap',
    ].join(';');

    const damage = document.createElement('div');
    damage.setAttribute('data-training-damage', 'true');
    damage.textContent = `${STRINGS.TRAINING_DAMAGE} ${this.comboDamage}`;
    damage.style.cssText = [
      `font-family:${MONO_STACK}`,
      'font-size:12px',
      'font-weight:800',
      `color:${DANGER}`,
      'white-space:nowrap',
    ].join(';');

    readout.appendChild(combo);
    readout.appendChild(damage);
    footer.appendChild(readout);

    this.comboEl = combo;
    this.damageEl = damage;
    return footer;
  }
}
