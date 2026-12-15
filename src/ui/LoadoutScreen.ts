import { getMapThumbPath } from '../config/assetPaths';
import { STRINGS } from '../config/strings';
import {
  DEFAULT_MAP_ID,
  MAP_ORDER,
  type MapId,
} from '../config/maps';
import { WEAPON_SLOT_ORDER, type WeaponId } from '../config/weapons';
import type { BotDifficulty } from '../gameplay/BotAi';
import type { LoadoutState } from '../gameplay/LoadoutState';
import type { WeaponUnlocks } from '../gameplay/WeaponUnlocks';
import { createKeycapEl, createUiIconSvg, createWeaponSpriteImg } from './icons';
import { applyNineSliceDomStyle } from './uiAssetStyles';
import { getWeaponDisplayName } from './weaponLabels';

const FONT_STACK =
  'Rubik, Inter, system-ui, -apple-system, Segoe UI, Roboto, Helvetica, Arial, sans-serif';
const P1_COLOR = '#00e5ff';
const P2_COLOR = '#76ff03';
const AMBER = '#ffd54f';
// P2 confirm: both Enters (main + numpad cluster), Numpad1 alias, ShiftRight.
const P2_CONFIRM_CODES = new Set([
  'Enter',
  'NumpadEnter',
  'Numpad1',
  'ShiftRight',
]);

/** Deterministic AI loadout: the controller overrides the real bot weapons. */
const AI_PICKS: readonly [WeaponId, WeaponId, WeaponId] = [
  'knight_sword',
  'long_spear',
  'laser_sword',
];

const DIFFICULTIES: readonly BotDifficulty[] = ['easy', 'normal', 'hard'];

const DIFFICULTY_LABELS: Readonly<Record<BotDifficulty, string>> = {
  easy: STRINGS.LOADOUT_DIFFICULTY_EASY,
  normal: STRINGS.LOADOUT_DIFFICULTY_NORMAL,
  hard: STRINGS.LOADOUT_DIFFICULTY_HARD,
};

const ALWAYS_UNLOCKED = (): boolean => true;

export interface LoadoutScreenCallbacks {
  onBothReady(): void;
  onLocalOnlineReady?(): void;
  onBack(): void;
  onRequestUnlock(weaponId: WeaponId): void;
  onSelectMap?(mapId: MapId): void;
  onBotDifficultyChange?(difficulty: BotDifficulty): void;
}

/**
 * Icon-first pre-match arsenal screen: independent P1/P2 cursors over the 3x2
 * weapon icon grid, 3 visual weapon icon slots each, ad-unlock buttons for
 * locked arms, and zero multi-line prose inside selection tiles.
 */
export class LoadoutScreen {
  private readonly container: HTMLElement;
  private readonly loadout: LoadoutState;
  private readonly unlocks: WeaponUnlocks;
  private readonly callbacks: LoadoutScreenCallbacks;
  private overlay: HTMLDivElement | null = null;
  private unlockingWeaponId: WeaponId | null = null;
  private lastBothReady = false;
  private mode: 'local' | 'online' | 'vs_ai' = 'local';
  private localPlayerIndex: 0 | 1 = 0;
  private opponentReady = false;
  private countdownSec = 15;
  private localOnlineNotified = false;
  private selectedMapId: MapId = DEFAULT_MAP_ID;
  private botDifficulty: BotDifficulty = 'normal';

  getBotDifficulty(): BotDifficulty {
    return this.botDifficulty;
  }

  setSelectedMap(mapId: MapId): void {
    this.selectedMapId = mapId;
    if (this.overlay !== null) {
      this.render();
    }
  }

  private readonly onKeyDown = (e: KeyboardEvent): void => {
    if (this.overlay === null || e.repeat) {
      return;
    }
    if (e.code === 'Escape') {
      e.preventDefault();
      this.callbacks.onBack();
      return;
    }

    const p1Target: 0 | 1 = this.mode === 'online' ? this.localPlayerIndex : 0;
    let changed = false;
    if (e.code === 'KeyW') {
      e.preventDefault();
      this.loadout.moveCursor(p1Target, 0, -1);
      changed = true;
    } else if (e.code === 'KeyS') {
      e.preventDefault();
      this.loadout.moveCursor(p1Target, 0, 1);
      changed = true;
    } else if (e.code === 'KeyA') {
      e.preventDefault();
      this.loadout.moveCursor(p1Target, -1, 0);
      changed = true;
    } else if (e.code === 'KeyD') {
      e.preventDefault();
      this.loadout.moveCursor(p1Target, 1, 0);
      changed = true;
    } else if (e.code === 'KeyF' || e.code === 'Space') {
      e.preventDefault();
      this.togglePlayer(p1Target);
      changed = true;
    } else if (this.mode === 'local' && e.code === 'ArrowUp') {
      e.preventDefault();
      this.loadout.moveCursor(1, 0, -1);
      changed = true;
    } else if (this.mode === 'local' && e.code === 'ArrowDown') {
      e.preventDefault();
      this.loadout.moveCursor(1, 0, 1);
      changed = true;
    } else if (this.mode === 'local' && e.code === 'ArrowLeft') {
      e.preventDefault();
      this.loadout.moveCursor(1, -1, 0);
      changed = true;
    } else if (this.mode === 'local' && e.code === 'ArrowRight') {
      e.preventDefault();
      this.loadout.moveCursor(1, 1, 0);
      changed = true;
    } else if (this.mode === 'local' && P2_CONFIRM_CODES.has(e.code)) {
      e.preventDefault();
      this.togglePlayer(1);
      changed = true;
    }

    if (changed) {
      this.render();
      this.checkBothReady();
    }
  };

  constructor(
    container: HTMLElement,
    loadout: LoadoutState,
    unlocks: WeaponUnlocks,
    callbacks: LoadoutScreenCallbacks,
  ) {
    this.container = container;
    this.loadout = loadout;
    this.unlocks = unlocks;
    this.callbacks = callbacks;
  }

  get visible(): boolean {
    return this.overlay !== null;
  }

  show(
    mode: 'local' | 'online' | 'vs_ai' = 'local',
    localPlayerIndex: 0 | 1 = 0,
    botDifficulty: BotDifficulty = 'normal',
  ): void {
    if (this.overlay !== null) {
      return;
    }
    this.mode = mode;
    this.localPlayerIndex = localPlayerIndex;
    this.botDifficulty = botDifficulty;
    this.opponentReady = mode === 'vs_ai';
    this.countdownSec = 15;
    this.localOnlineNotified = false;
    if (mode === 'vs_ai') {
      this.fillAiLoadout();
    }
    const overlay = document.createElement('div');
    overlay.setAttribute('data-ui-control', 'true');
    overlay.id = 'loadout-screen';
    overlay.style.cssText = [
      'position:absolute',
      'inset:0',
      'display:flex',
      'flex-direction:column',
      'align-items:center',
      'justify-content:center',
      'gap:8px',
      'padding:8px 16px',
      'box-sizing:border-box',
      'background:radial-gradient(ellipse at 50% 40%, rgba(15,22,34,0.62), rgba(5,8,13,0.92) 76%)',
      `font-family:${FONT_STACK}`,
      'color:#eceff1',
      'z-index:32',
      'overflow:auto',
    ].join(';');
    this.container.appendChild(overlay);
    this.container.style.position = 'relative';
    this.overlay = overlay;
    this.lastBothReady = false;
    if (typeof window !== 'undefined') {
      window.addEventListener('keydown', this.onKeyDown, { passive: false });
    }
    this.render();
  }

  hide(): void {
    if (typeof window !== 'undefined') {
      window.removeEventListener('keydown', this.onKeyDown);
    }
    this.unlockingWeaponId = null;
    if (this.overlay !== null) {
      this.overlay.remove();
      this.overlay = null;
    }
  }

  /** Re-render after an ad unlocks a weapon. */
  refresh(): void {
    if (this.overlay !== null) {
      this.render();
      this.checkBothReady();
    }
  }

  setUnlocking(weaponId: WeaponId | null): void {
    this.unlockingWeaponId = weaponId;
    this.refresh();
  }

  setOpponentReady(ready: boolean): void {
    this.opponentReady = ready;
    if (this.overlay !== null) {
      this.render();
    }
  }

  setCountdownSec(sec: number): void {
    const next = Math.max(0, Math.ceil(sec));
    if (next === this.countdownSec) {
      return;
    }
    this.countdownSec = next;
    if (this.overlay !== null) {
      this.render();
    }
  }

  /** QA/deep-link helper: fill both players with the three starters. */
  autoPickStarters(): void {
    this.loadout.fillStarters(
      WEAPON_SLOT_ORDER.slice(0, 3),
      (id) => this.unlocks.isUnlocked(id),
    );
    this.refresh();
  }

  /**
   * VS AI: only P1 picks. Keep the hidden P2 slots filled with the fixed trio
   * so `beginMatchFromLoadout` sees three bot picks, and mirror them in the AI
   * column (the controller overwrites the real loadout afterwards).
   */
  private fillAiLoadout(): void {
    for (let i = 0; i < AI_PICKS.length; i++) {
      this.loadout.clearSlot(1, i);
    }
    for (const id of AI_PICKS) {
      this.loadout.toggleWeapon(1, id, ALWAYS_UNLOCKED);
    }
    this.opponentReady = true;
  }

  private setBotDifficulty(difficulty: BotDifficulty): void {
    if (this.botDifficulty === difficulty) {
      return;
    }
    this.botDifficulty = difficulty;
    this.callbacks.onBotDifficultyChange?.(difficulty);
    this.render();
  }

  private mapLabel(id: MapId): string {
    if (id === 'sky_bridges') return STRINGS.MAP_NAME_SKY_BRIDGES;
    if (id === 'magma_foundry') return STRINGS.MAP_NAME_MAGMA_FOUNDRY;
    if (id === 'cyber_lab') return STRINGS.MAP_NAME_CYBER_LAB;
    return STRINGS.MAP_NAME_RIFT_COLOSSEUM;
  }

  private selectMap(id: MapId): void {
    this.selectedMapId = id;
    this.callbacks.onSelectMap?.(id);
    this.render();
  }

  private buildMapStrip(): HTMLDivElement {
    const row = document.createElement('div');
    row.style.cssText =
      'display:flex;align-items:center;gap:6px;justify-content:center;flex-wrap:wrap';
    const label = document.createElement('span');
    label.textContent = STRINGS.LOADOUT_MAP_TITLE;
    label.style.cssText =
      'font-size:10px;font-weight:900;letter-spacing:2px;color:#8fa3bf';
    row.appendChild(label);

    for (const id of MAP_ORDER) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.setAttribute('data-ui-control', 'true');
      btn.setAttribute('data-map-tile', id);
      btn.title = this.mapLabel(id);
      btn.setAttribute('aria-label', this.mapLabel(id));
      const selected = id === this.selectedMapId;
      btn.style.cssText = [
        'position:relative',
        'padding:2px',
        'border-radius:7px',
        'cursor:pointer',
        `border:2px solid ${selected ? AMBER : '#45526b'}`,
        `box-shadow:${selected ? '0 0 10px rgba(255,213,79,0.45)' : 'none'}`,
        'background:#0b1019',
        'line-height:0',
      ].join(';');
      const img = document.createElement('img');
      img.src = getMapThumbPath(id);
      img.alt = '';
      img.width = 56;
      img.height = 32;
      img.style.cssText = 'display:block;border-radius:5px;object-fit:cover';
      btn.appendChild(img);
      btn.addEventListener('click', () => this.selectMap(id));
      row.appendChild(btn);
    }

    const random = document.createElement('button');
    random.type = 'button';
    random.setAttribute('data-ui-control', 'true');
    random.setAttribute('data-map-tile', 'random');
    random.textContent = STRINGS.MAP_RANDOM;
    random.style.cssText = [
      'padding:7px 10px',
      'border-radius:7px',
      'border:1px solid #45526b',
      'background:#111722',
      'color:#cfd8dc',
      'font-size:10px',
      'font-weight:900',
      'cursor:pointer',
    ].join(';');
    random.addEventListener('click', () => {
      const idx = Math.floor(Math.random() * MAP_ORDER.length);
      this.selectMap(MAP_ORDER[idx]);
    });
    row.appendChild(random);
    return row;
  }

  private togglePlayer(player: 0 | 1): void {
    const weaponId = this.loadout.getCursorWeapon(player);
    if (!this.unlocks.isUnlocked(weaponId)) {
      this.callbacks.onRequestUnlock(weaponId);
      return;
    }
    this.loadout.toggleCursor(player, (id) => this.unlocks.isUnlocked(id));
  }

  private checkBothReady(): void {
    if (this.mode === 'online') {
      if (
        this.loadout.isReady(this.localPlayerIndex) &&
        !this.localOnlineNotified
      ) {
        this.localOnlineNotified = true;
        this.callbacks.onLocalOnlineReady?.();
      }
      return;
    }
    if (this.mode === 'vs_ai') {
      // The AI column is always READY; P1's third pick starts the match.
      if (this.loadout.isReady(0) && !this.lastBothReady) {
        this.lastBothReady = true;
        this.callbacks.onBothReady();
      }
      return;
    }
    if (this.loadout.bothReady() && !this.lastBothReady) {
      this.lastBothReady = true;
      this.callbacks.onBothReady();
    }
  }

  private render(): void {
    const overlay = this.overlay;
    if (overlay === null) {
      return;
    }
    overlay.replaceChildren();

    const title = document.createElement('div');
    title.textContent = STRINGS.LOADOUT_TITLE;
    title.style.cssText =
      'font-size:clamp(20px,3vw,26px);font-weight:800;letter-spacing:2px;color:#fff;text-shadow:0 0 18px rgba(0,229,255,0.35)';
    overlay.appendChild(title);

    const subtitle = document.createElement('div');
    subtitle.textContent = STRINGS.LOADOUT_SUBTITLE;
    subtitle.style.cssText = 'font-size:12px;opacity:0.75;text-align:center';
    overlay.appendChild(subtitle);
    overlay.appendChild(this.buildMapStrip());

    if (this.mode === 'vs_ai') {
      overlay.appendChild(this.buildDifficultyRow());
    }

    if (this.mode === 'online') {
      const onlineBar = document.createElement('div');
      onlineBar.style.cssText =
        'display:flex;align-items:center;gap:12px;justify-content:center;flex-wrap:wrap';

      const timerPill = document.createElement('div');
      timerPill.setAttribute('data-loadout-timer', 'true');
      timerPill.textContent = `${this.countdownSec}${STRINGS.ONLINE_LOADOUT_TIMER_SUFFIX}`;
      timerPill.style.cssText = `padding:4px 12px;border-radius:999px;border:1px solid ${AMBER};color:${AMBER};font-size:12px;font-weight:900;background:rgba(255,213,79,0.1)`;
      onlineBar.appendChild(timerPill);

      const oppPill = document.createElement('div');
      oppPill.setAttribute('data-opponent-ready', String(this.opponentReady));
      oppPill.textContent = this.opponentReady
        ? STRINGS.ONLINE_OPPONENT_READY
        : STRINGS.ONLINE_OPPONENT_PICKING;
      oppPill.style.cssText = this.opponentReady
        ? `padding:4px 12px;border-radius:999px;border:1px solid ${P2_COLOR};color:${P2_COLOR};font-size:12px;font-weight:900;background:rgba(118,255,3,0.1)`
        : 'padding:4px 12px;border-radius:999px;border:1px solid #45526b;color:#cfd8dc;font-size:12px;font-weight:800;background:rgba(15,23,38,0.6)';
      onlineBar.appendChild(oppPill);

      overlay.appendChild(onlineBar);
    }

    const columns = document.createElement('div');
    columns.style.cssText = [
      'display:flex',
      'align-items:stretch',
      'justify-content:center',
      'gap:16px',
      this.mode === 'online' ? 'width:min(560px,96vw)' : 'width:min(1160px,96vw)',
    ].join(';');

    if (this.mode === 'online') {
      const colColor = this.localPlayerIndex === 0 ? P1_COLOR : P2_COLOR;
      columns.appendChild(this.buildPlayerColumn(this.localPlayerIndex, colColor));
    } else {
      columns.appendChild(this.buildPlayerColumn(0, P1_COLOR));

      const vs = document.createElement('div');
      vs.textContent = 'VS';
      vs.style.cssText = `align-self:center;font-size:30px;font-weight:900;color:${AMBER};letter-spacing:2px;text-shadow:0 0 18px rgba(255,213,79,0.4)`;
      columns.appendChild(vs);

      columns.appendChild(
        this.mode === 'vs_ai'
          ? this.buildAiColumn()
          : this.buildPlayerColumn(1, P2_COLOR),
      );
    }
    overlay.appendChild(columns);

    const back = document.createElement('button');
    back.type = 'button';
    back.setAttribute('data-ui-control', 'true');
    back.textContent = STRINGS.LOADOUT_BACK;
    back.style.cssText =
      'padding:6px 20px;border-radius:8px;border:1px solid #45526b;background:#111722;color:#cfd8dc;font-weight:800;font-size:12px;cursor:pointer';
    applyNineSliceDomStyle(back, 'btn_secondary', 10);
    back.addEventListener('click', () => this.callbacks.onBack());
    overlay.appendChild(back);
  }

  private buildDifficultyRow(): HTMLDivElement {
    const row = document.createElement('div');
    row.setAttribute('data-loadout-difficulty', 'true');
    row.style.cssText =
      'display:flex;align-items:center;gap:6px;justify-content:center;flex-wrap:wrap';

    const label = document.createElement('span');
    label.textContent = STRINGS.LOADOUT_DIFFICULTY;
    label.style.cssText =
      'font-size:10px;font-weight:900;letter-spacing:2px;color:#8fa3bf';
    row.appendChild(label);

    for (const difficulty of DIFFICULTIES) {
      const active = difficulty === this.botDifficulty;
      const button = document.createElement('button');
      button.type = 'button';
      button.setAttribute('data-ui-control', 'true');
      button.setAttribute('data-difficulty', difficulty);
      button.setAttribute('data-active', active ? 'true' : 'false');
      button.setAttribute('aria-pressed', active ? 'true' : 'false');
      button.textContent = DIFFICULTY_LABELS[difficulty];
      button.style.cssText = [
        'padding:5px 14px',
        'border-radius:999px',
        'font-size:10px',
        'font-weight:900',
        'letter-spacing:1px',
        'cursor:pointer',
        `border:1px solid ${active ? AMBER : '#45526b'}`,
        `background:${active ? AMBER : '#111722'}`,
        `color:${active ? '#081018' : '#cfd8dc'}`,
        `box-shadow:${active ? '0 0 10px rgba(255,213,79,0.4)' : 'none'}`,
      ].join(';');
      button.addEventListener('click', () => {
        this.setBotDifficulty(difficulty);
      });
      row.appendChild(button);
    }
    return row;
  }

  /** VS AI opponent card: fixed trio, auto-READY, never cursor-controlled. */
  private buildAiColumn(): HTMLDivElement {
    const column = document.createElement('div');
    column.setAttribute('data-player-column', 'p2');
    column.setAttribute('data-ai-opponent', 'true');
    column.style.cssText = [
      'flex:1',
      'display:flex',
      'flex-direction:column',
      'gap:9px',
      'padding:10px 12px',
      'border-radius:14px',
      'box-sizing:border-box',
      `border:1px solid ${P2_COLOR}44`,
      'background:linear-gradient(180deg, rgba(18,26,40,0.88), rgba(8,12,18,0.92))',
      `box-shadow:0 0 22px ${P2_COLOR}18`,
    ].join(';');
    applyNineSliceDomStyle(column, 'panel_frame', 14);

    const headerRow = document.createElement('div');
    headerRow.style.cssText =
      'display:flex;align-items:center;justify-content:space-between;gap:8px';

    const headerGroup = document.createElement('div');
    headerGroup.style.cssText = 'display:flex;align-items:center;gap:7px';
    headerGroup.appendChild(createUiIconSvg('bot', 18, P2_COLOR));
    const header = document.createElement('div');
    header.textContent = STRINGS.LOADOUT_AI_HEADER;
    header.style.cssText = `font-size:17px;font-weight:900;letter-spacing:2px;color:${P2_COLOR}`;
    headerGroup.appendChild(header);
    headerRow.appendChild(headerGroup);
    headerRow.appendChild(
      createKeycapEl(STRINGS.LOADOUT_AI_KEYCAPS, P2_COLOR),
    );
    column.appendChild(headerRow);

    const slots = document.createElement('div');
    slots.style.cssText = 'display:flex;gap:7px';
    for (let i = 0; i < AI_PICKS.length; i++) {
      const picked = AI_PICKS[i];
      const slot = document.createElement('div');
      slot.className = 'loadout-slot';
      slot.setAttribute('data-ai-slot', String(i + 1));
      slot.style.cssText = [
        'flex:1',
        'height:38px',
        'display:flex',
        'align-items:center',
        'justify-content:center',
        'gap:6px',
        'padding:4px 6px',
        'box-sizing:border-box',
        'border-radius:8px',
        'border:1px solid #45526b',
        'background:rgba(10,14,22,0.45)',
      ].join(';');
      slot.appendChild(createWeaponSpriteImg(picked, 28, false, 44, -8));
      const label = document.createElement('span');
      label.textContent = getWeaponDisplayName(picked);
      label.style.cssText = [
        'display:block',
        'flex:1',
        'min-width:0',
        'font-size:10px',
        'font-weight:800',
        'line-height:1.05',
        'min-height:2.2em',
        'white-space:normal',
        'overflow:visible',
        'text-overflow:clip',
        'word-break:break-word',
      ].join(';');
      slot.appendChild(label);
      slots.appendChild(slot);
    }
    column.appendChild(slots);

    const ready = document.createElement('div');
    ready.setAttribute('data-opponent-ready', String(this.opponentReady));
    ready.style.cssText = [
      'margin-top:auto',
      'padding:5px',
      'border-radius:9px',
      'display:flex',
      'align-items:center',
      'justify-content:center',
      'gap:6px',
      'font-size:12px',
      'font-weight:900',
      'letter-spacing:2px',
      this.opponentReady
        ? `border:1px solid ${P2_COLOR};color:#081018;background:${P2_COLOR}`
        : 'border:1px dashed #45526b;color:#8fa3bf',
    ].join(';');
    if (this.opponentReady) {
      ready.appendChild(createUiIconSvg('check', 16, '#081018'));
    }
    const readyText = document.createElement('span');
    readyText.textContent = this.opponentReady
      ? STRINGS.LOADOUT_READY
      : STRINGS.LOADOUT_AI_PICKING;
    ready.appendChild(readyText);
    column.appendChild(ready);
    return column;
  }

  private buildPlayerColumn(player: 0 | 1, color: string): HTMLDivElement {
    const column = document.createElement('div');
    column.setAttribute('data-player-column', player === 0 ? 'p1' : 'p2');
    column.style.cssText = [
      'flex:1',
      'display:flex',
      'flex-direction:column',
      'gap:9px',
      'padding:10px 12px',
      'border-radius:14px',
      'box-sizing:border-box',
      `border:1px solid ${color}44`,
      'background:linear-gradient(180deg, rgba(18,26,40,0.88), rgba(8,12,18,0.92))',
      `box-shadow:0 0 22px ${color}18`,
    ].join(';');
    applyNineSliceDomStyle(column, 'panel_frame', 14);

    const headerRow = document.createElement('div');
    headerRow.style.cssText =
      'display:flex;align-items:center;justify-content:space-between;gap:8px';
    const header = document.createElement('div');
    header.textContent =
      player === 0 ? STRINGS.LOADOUT_P1_HEADER : STRINGS.LOADOUT_P2_HEADER;
    header.style.cssText = `font-size:17px;font-weight:900;letter-spacing:2px;color:${color}`;
    headerRow.appendChild(header);
    headerRow.appendChild(
      createKeycapEl(
        player === 0 ? STRINGS.LOADOUT_KEYCAPS_P1 : STRINGS.LOADOUT_KEYCAPS_P2,
        color,
      ),
    );
    column.appendChild(headerRow);

    // Three visual weapon icon slots in pick order (1 / 2 / 3).
    const slots = document.createElement('div');
    slots.style.cssText = 'display:flex;gap:7px';
    for (let i = 0; i < 3; i++) {
      const picked = this.loadout.getSlots(player)[i];
      const slot = document.createElement('div');
      slot.className = 'loadout-slot';
      slot.style.cssText = [
        'flex:1',
        'height:38px',
        'display:flex',
        'align-items:center',
        'justify-content:center',
        'gap:6px',
        'padding:4px 6px',
        'box-sizing:border-box',
        'border-radius:8px',
        picked === null
          ? 'border:1px dashed #45526b;color:#60708f;background:rgba(10,14,22,0.45)'
          : `border:1px solid ${AMBER};color:${AMBER};background:rgba(255,213,79,0.09)`,
      ].join(';');
      if (picked === null) {
        const num = document.createElement('span');
        num.textContent = String(i + 1);
        num.style.cssText = 'font-size:15px;font-weight:900;opacity:0.7';
        slot.appendChild(num);
      } else {
        slot.appendChild(createWeaponSpriteImg(picked, 28, false, 44, -8));
        const label = document.createElement('span');
        label.textContent = getWeaponDisplayName(picked);
        label.style.cssText = [
          'display:block',
          'flex:1',
          'min-width:0',
          'font-size:10px',
          'font-weight:800',
          'line-height:1.05',
          'min-height:2.2em',
          'white-space:normal',
          'overflow:visible',
          'text-overflow:clip',
          'word-break:break-word',
          'text-align:left',
        ].join(';');
        slot.appendChild(label);
      }
      slots.appendChild(slot);
    }
    column.appendChild(slots);

    // Responsive icon grid: 3 columns below 900px (12 weapons -> 4 rows so
    // names keep breathing room), 4 columns on wider viewports. The safe SSR /
    // non-DOM fallback is 4 so layout never depends on a browser window.
    const viewportWidth =
      typeof window !== 'undefined' && Number.isFinite(window.innerWidth)
        ? window.innerWidth
        : Number.POSITIVE_INFINITY;
    const gridColumns = viewportWidth < 900 ? 3 : 4;
    const grid = document.createElement('div');
    grid.style.cssText = `display:grid;grid-template-columns:repeat(${gridColumns},minmax(0,1fr));gap:6px`;
    const cursor = this.loadout.getCursorIndex(player);
    for (let i = 0; i < WEAPON_SLOT_ORDER.length; i++) {
      grid.appendChild(
        this.buildWeaponCard(player, i, i === cursor, color),
      );
    }
    column.appendChild(grid);

    const ready = document.createElement('div');
    const isReady = this.loadout.isReady(player);
    ready.style.cssText = [
      'margin-top:2px',
      'padding:5px',
      'border-radius:9px',
      'display:flex',
      'align-items:center',
      'justify-content:center',
      'gap:6px',
      'font-size:12px',
      'font-weight:900',
      'letter-spacing:2px',
      isReady
        ? `border:1px solid ${color};color:#081018;background:${color}`
        : 'border:1px dashed #45526b;color:#8fa3bf',
    ].join(';');
    if (isReady) {
      ready.appendChild(createUiIconSvg('check', 16, '#081018'));
    }
    const readyText = document.createElement('span');
    readyText.textContent = isReady
      ? STRINGS.LOADOUT_READY
      : STRINGS.LOADOUT_PICK_3;
    ready.appendChild(readyText);
    column.appendChild(ready);
    return column;
  }

  private buildWeaponCard(
    player: 0 | 1,
    weaponIndex: number,
    isCursor: boolean,
    color: string,
  ): HTMLDivElement {
    const id = WEAPON_SLOT_ORDER[weaponIndex];
    const unlocked = this.unlocks.isUnlocked(id);
    const pickIndex = this.loadout.getPickIndex(player, id);
    const isUnlocking = this.unlockingWeaponId === id;

    const displayName = getWeaponDisplayName(id);
    const card = document.createElement('div');
    card.className = 'loadout-tile';
    card.setAttribute('data-ui-control', 'true');
    card.setAttribute('data-weapon-tile', id);
    card.title = displayName;
    card.setAttribute('aria-label', displayName);
    applyNineSliceDomStyle(card, 'card_frame', 10);
    card.style.cssText += [
      pickIndex > 0
        ? `;box-shadow:inset 0 0 0 2px ${AMBER}, 0 0 12px ${AMBER}44`
        : isCursor
          ? `;box-shadow:inset 0 0 0 2px ${color}, 0 0 14px ${color}66`
          : '',
      unlocked ? '' : ';opacity:0.7',
      // Two-line names plus the UNLOCK button need the extra row height the
      // theme's 76px cap would clip; keep the tile tall enough (>= 70px) to
      // stay touch friendly.
      ';max-height:none',
    ].join('');

    // Top badge row: pick order (1/2/3) or LOCKED padlock icon
    const top = document.createElement('div');
    top.style.cssText =
      'position:absolute;top:6px;right:6px;display:flex;align-items:center;justify-content:flex-end;min-height:0';
    if (pickIndex > 0) {
      const order = document.createElement('div');
      order.textContent = String(pickIndex);
      order.style.cssText = `min-width:18px;height:18px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:900;color:#081018;background:${AMBER}`;
      top.appendChild(order);
    } else if (!unlocked) {
      const lock = document.createElement('div');
      lock.style.cssText =
        'display:inline-flex;align-items:center;gap:3px;font-size:8px;font-weight:900;letter-spacing:0.6px;color:#ff8a65';
      lock.appendChild(createUiIconSvg('lock', 11, '#ff8a65'));
      const lockText = document.createElement('span');
      lockText.textContent = STRINGS.LOADOUT_LOCKED;
      lock.appendChild(lockText);
      top.appendChild(lock);
    }
    card.appendChild(top);

    // Center: Actual in-game weapon sprite PNG
    card.appendChild(createWeaponSpriteImg(id, 34, !unlocked, 64, -10));

    // Bottom: full weapon name, up to two lines (no ellipsis) with a reserved
    // 2-line box so tiles never jump when a name wraps.
    const name = document.createElement('div');
    name.textContent = displayName;
    name.style.cssText = [
      'display:block',
      'width:100%',
      'max-width:100%',
      'padding-top:2px',
      'font-size:9px',
      'font-weight:800',
      'text-align:center',
      'line-height:1.05',
      'min-height:2.2em',
      'white-space:normal',
      'overflow:visible',
      'text-overflow:clip',
      'word-break:break-word',
      `color:${unlocked ? '#eceff1' : '#90a4ae'}`,
    ].join(';');
    card.appendChild(name);

    if (!unlocked) {
      const unlock = document.createElement('button');
      unlock.type = 'button';
      unlock.setAttribute('data-ui-control', 'true');
      unlock.style.cssText = [
        'display:inline-flex',
        'align-items:center',
        'justify-content:center',
        'gap:4px',
        'width:100%',
        'padding:4px 4px',
        'border-radius:6px',
        'border:1px solid #ff8a65',
        'background:rgba(255,138,101,0.14)',
        'color:#ff8a65',
        'font-size:9px',
        'font-weight:900',
        'cursor:pointer',
      ].join(';');
      unlock.appendChild(createUiIconSvg('play_ad', 11, '#ff8a65'));
      const unlockText = document.createElement('span');
      unlockText.textContent = isUnlocking
        ? STRINGS.ARMORY_UNLOCKING
        : STRINGS.ARMORY_UNLOCK;
      unlock.appendChild(unlockText);
      unlock.addEventListener('click', (e) => {
        e.stopPropagation();
        this.callbacks.onRequestUnlock(id);
      });
      card.appendChild(unlock);
    }

    card.addEventListener('click', () => {
      if (!unlocked) {
        this.callbacks.onRequestUnlock(id);
        return;
      }
      this.loadout.toggleWeapon(player, id, (candidate) =>
        this.unlocks.isUnlocked(candidate),
      );
      this.render();
      this.checkBothReady();
    });

    return card;
  }
}
