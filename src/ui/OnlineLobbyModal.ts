import { getMapThumbPath } from '../config/assetPaths';
import { STRINGS } from '../config/strings';
import { DEFAULT_MAP_ID, MAP_ORDER, type MapId } from '../config/maps';
import { createUiIconSvg } from './icons';
import { applyNineSliceDomStyle } from './uiAssetStyles';

export interface OnlineLobbyCallbacks {
  onQuickMatch(): void;
  onCancelSearch(): void;
  onCreateRoom(): void;
  onJoinRoom(code: string): void;
  onBotFallbackNow(): void;
  onClose(): void;
  onSelectMap?(mapId: MapId): void;
}

const FONT_STACK =
  'Rubik, Inter, system-ui, -apple-system, Segoe UI, Roboto, Helvetica, Arial, sans-serif';
const CYAN = '#00e5ff';
const AMBER = '#ffd54f';
const GREEN = '#76ff03';
const CORAL = '#ff8a65';

type LobbyMode = 'menu' | 'searching' | 'room_host';

/**
 * Icon-First Online PvP modal:
 *  - QUICK MATCH (with 8s search countdown before Rift Bot fallback)
 *  - CREATE ROOM (4-character code + Copy Invite Link)
 *  - JOIN ROOM (4-character uppercase input)
 */
export class OnlineLobbyModal {
  private readonly container: HTMLElement;
  private readonly callbacks: OnlineLobbyCallbacks;
  private overlay: HTMLDivElement | null = null;
  private mode: LobbyMode = 'menu';
  private roomCode = '';
  private searchSec = 8;
  private statusText = '';
  private errorText = '';
  private selectedMapId: MapId = DEFAULT_MAP_ID;
  private copiedFlash = false;
  private codeInputValue = '';

  private readonly onKeyDown = (e: KeyboardEvent): void => {
    if (this.overlay === null || e.repeat) {
      return;
    }
    if (e.code === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      if (this.mode !== 'menu') {
        this.callbacks.onCancelSearch();
        this.setMenuState();
      } else {
        this.hide();
        this.callbacks.onClose();
      }
    }
  };

  constructor(container: HTMLElement, callbacks: OnlineLobbyCallbacks) {
    this.container = container;
    this.callbacks = callbacks;
  }

  get visible(): boolean {
    return this.overlay !== null;
  }

  show(initialCode = ''): void {
    this.mode = 'menu';
    this.roomCode = '';
    this.searchSec = 8;
    this.statusText = '';
    this.errorText = '';
    this.copiedFlash = false;
    this.codeInputValue = initialCode
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .slice(0, 4);

    if (this.overlay === null) {
      const overlay = document.createElement('div');
      overlay.setAttribute('data-ui-control', 'true');
      overlay.id = 'online-lobby-modal';
      overlay.style.cssText = [
        'position:absolute',
        'inset:0',
        'display:flex',
        'flex-direction:column',
        'align-items:center',
        'justify-content:center',
        'gap:14px',
        'padding:20px',
        'box-sizing:border-box',
        'background:radial-gradient(ellipse at 50% 42%, rgba(16,24,38,0.82), rgba(5,8,13,0.94) 76%)',
        `font-family:${FONT_STACK}`,
        'color:#eceff1',
        'z-index:42',
      ].join(';');
      this.container.appendChild(overlay);
      this.container.style.position = 'relative';
      this.overlay = overlay;
      if (typeof window !== 'undefined') {
        window.addEventListener('keydown', this.onKeyDown, { passive: false });
      }
    }
    this.render();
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

  setMenuState(errorMessage = ''): void {
    this.mode = 'menu';
    this.roomCode = '';
    this.statusText = '';
    this.errorText = errorMessage;
    if (this.overlay !== null) {
      this.render();
    }
  }

  setSearching(remainingSec: number, status = STRINGS.ONLINE_SEARCHING): void {
    this.mode = 'searching';
    this.searchSec = Math.max(0, Math.ceil(remainingSec));
    this.statusText = status;
    this.errorText = '';
    if (this.overlay !== null) {
      this.render();
    }
  }

  setRoomCreated(code: string): void {
    this.mode = 'room_host';
    this.roomCode = code;
    this.statusText = STRINGS.ONLINE_WAITING_OPPONENT;
    this.errorText = '';
    this.copiedFlash = false;
    if (this.overlay !== null) {
      this.render();
    }
  }

  setError(message: string): void {
    this.errorText = message;
    if (this.mode === 'searching' || this.mode === 'room_host') {
      this.mode = 'menu';
    }
    if (this.overlay !== null) {
      this.render();
    }
  }

  setSelectedMap(mapId: MapId): void {
    this.selectedMapId = mapId;
    if (this.overlay !== null) {
      this.render();
    }
  }

  private mapLabel(id: MapId): string {
    if (id === 'sky_bridges') return STRINGS.MAP_NAME_SKY_BRIDGES;
    if (id === 'magma_foundry') return STRINGS.MAP_NAME_MAGMA_FOUNDRY;
    if (id === 'cyber_lab') return STRINGS.MAP_NAME_CYBER_LAB;
    return STRINGS.MAP_NAME_RIFT_COLOSSEUM;
  }

  private buildMapStrip(): HTMLDivElement {
    const row = document.createElement('div');
    row.style.cssText =
      'display:flex;align-items:center;gap:5px;justify-content:center;flex-wrap:wrap';
    const label = document.createElement('span');
    label.textContent = STRINGS.LOADOUT_MAP_TITLE;
    label.style.cssText =
      'font-size:9px;font-weight:900;letter-spacing:2px;color:#8fa3bf';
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
        'padding:2px',
        'border-radius:6px',
        'cursor:pointer',
        `border:2px solid ${selected ? AMBER : '#45526b'}`,
        'background:#0b1019',
        'line-height:0',
      ].join(';');
      const img = document.createElement('img');
      img.src = getMapThumbPath(id);
      img.alt = '';
      img.width = 46;
      img.height = 26;
      img.style.cssText = 'display:block;border-radius:4px;object-fit:cover';
      btn.appendChild(img);
      btn.addEventListener('click', () => {
        this.selectedMapId = id;
        this.callbacks.onSelectMap?.(id);
        this.render();
      });
      row.appendChild(btn);
    }
    return row;
  }

  private render(): void {
    const overlay = this.overlay;
    if (overlay === null) {
      return;
    }
    overlay.replaceChildren();

    const card = document.createElement('div');
    card.setAttribute('data-ui-control', 'true');
    card.style.cssText = [
      'width:min(480px,92vw)',
      'display:flex',
      'flex-direction:column',
      'align-items:center',
      'gap:14px',
      'padding:14px 16px',
      'border-radius:16px',
      'border:1px solid #2b3a54',
      'background:linear-gradient(180deg, rgba(17,25,39,0.96), rgba(9,13,20,0.98))',
      'box-shadow:0 18px 50px rgba(0,0,0,0.65), 0 0 28px rgba(0,229,255,0.14)',
      'box-sizing:border-box',
    ].join(';');
    applyNineSliceDomStyle(card, 'panel_frame', 18);

    const titleRow = document.createElement('div');
    titleRow.style.cssText = 'display:flex;align-items:center;gap:10px';
    titleRow.appendChild(createUiIconSvg('online', 28, CYAN));
    const title = document.createElement('div');
    title.textContent = STRINGS.ONLINE_LOBBY_TITLE;
    title.style.cssText =
      'font-size:28px;font-weight:900;letter-spacing:2.5px;color:#fff';
    titleRow.appendChild(title);
    card.appendChild(titleRow);

    const subtitle = document.createElement('div');
    subtitle.textContent = STRINGS.ONLINE_LOBBY_SUBTITLE;
    subtitle.style.cssText =
      'font-size:11px;font-weight:700;letter-spacing:1.4px;color:#8fa3bf;text-align:center';
    card.appendChild(subtitle);
    card.appendChild(this.buildMapStrip());

    if (this.errorText.length > 0) {
      const err = document.createElement('div');
      err.setAttribute('data-online-error', 'true');
      err.textContent = this.errorText;
      err.style.cssText = [
        'width:100%',
        'padding:8px 12px',
        'border-radius:8px',
        'border:1px solid #ff8a6566',
        'background:rgba(255,138,101,0.12)',
        `color:${CORAL}`,
        'font-size:12px',
        'font-weight:700',
        'text-align:center',
        'box-sizing:border-box',
      ].join(';');
      card.appendChild(err);
    }

    if (this.mode === 'searching') {
      const box = document.createElement('div');
      box.setAttribute('data-online-searching', 'true');
      box.style.cssText = [
        'width:100%',
        'display:flex',
        'flex-direction:column',
        'align-items:center',
        'gap:10px',
        'padding:18px 14px',
        'border-radius:12px',
        'border:1px solid #00e5ff44',
        'background:rgba(0,229,255,0.06)',
        'box-sizing:border-box',
      ].join(';');

      const status = document.createElement('div');
      status.textContent = this.statusText || STRINGS.ONLINE_SEARCHING;
      status.style.cssText = `font-size:16px;font-weight:900;letter-spacing:1.5px;color:${CYAN}`;
      box.appendChild(status);

      const countdown = document.createElement('div');
      countdown.setAttribute('data-bot-countdown', 'true');
      countdown.textContent = `${STRINGS.ONLINE_BOT_FALLBACK}${this.searchSec}${STRINGS.ONLINE_LOADOUT_TIMER_SUFFIX}`;
      countdown.style.cssText = `font-size:13px;font-weight:800;color:${AMBER}`;
      box.appendChild(countdown);

      const btnRow = document.createElement('div');
      btnRow.style.cssText = 'display:flex;gap:10px;width:100%;margin-top:4px';

      const playBotBtn = this.makeButton(
        'local_2p',
        'BOT DUEL NOW',
        true,
        () => this.callbacks.onBotFallbackNow(),
      );
      playBotBtn.style.flex = '1';
      btnRow.appendChild(playBotBtn);

      const cancelBtn = this.makeButton(
        'pause',
        STRINGS.ONLINE_CANCEL,
        false,
        () => {
          this.callbacks.onCancelSearch();
          this.setMenuState();
        },
      );
      cancelBtn.style.flex = '1';
      btnRow.appendChild(cancelBtn);

      box.appendChild(btnRow);
      card.appendChild(box);
    } else if (this.mode === 'room_host') {
      const box = document.createElement('div');
      box.setAttribute('data-online-room-host', 'true');
      box.style.cssText = [
        'width:100%',
        'display:flex',
        'flex-direction:column',
        'align-items:center',
        'gap:10px',
        'padding:18px 14px',
        'border-radius:12px',
        'border:1px solid #ffd54f55',
        'background:rgba(255,213,79,0.06)',
        'box-sizing:border-box',
      ].join(';');

      const label = document.createElement('div');
      label.textContent = STRINGS.ONLINE_ROOM_CODE_LABEL;
      label.style.cssText =
        'font-size:11px;font-weight:800;letter-spacing:2px;color:#cfd8dc';
      box.appendChild(label);

      const codeEl = document.createElement('div');
      codeEl.setAttribute('data-room-code', this.roomCode);
      codeEl.textContent = this.roomCode || '----';
      codeEl.style.cssText = [
        'font-size:38px',
        'font-weight:900',
        'letter-spacing:10px',
        `color:${AMBER}`,
        'padding:6px 16px',
        'border-radius:10px',
        'background:#0b1019',
        'border:1px solid #45526b',
      ].join(';');
      box.appendChild(codeEl);

      const wait = document.createElement('div');
      wait.textContent = STRINGS.ONLINE_WAITING_OPPONENT;
      wait.style.cssText = `font-size:12px;font-weight:700;color:${CYAN}`;
      box.appendChild(wait);

      const row = document.createElement('div');
      row.style.cssText = 'display:flex;gap:10px;width:100%;margin-top:4px';

      const copyBtn = this.makeButton(
        'check',
        this.copiedFlash ? STRINGS.ONLINE_COPIED : STRINGS.ONLINE_COPY_LINK,
        true,
        () => {
          this.copyRoomLink();
        },
      );
      copyBtn.style.flex = '1';
      row.appendChild(copyBtn);

      const cancelBtn = this.makeButton(
        'pause',
        STRINGS.ONLINE_CANCEL,
        false,
        () => {
          this.callbacks.onCancelSearch();
          this.setMenuState();
        },
      );
      cancelBtn.style.flex = '1';
      row.appendChild(cancelBtn);

      box.appendChild(row);
      card.appendChild(box);
    } else {
      const quickBtn = this.makeButton(
        'online',
        STRINGS.ONLINE_QUICK_MATCH,
        true,
        () => this.callbacks.onQuickMatch(),
      );
      quickBtn.setAttribute('data-online-quick-match', 'true');
      quickBtn.style.width = '100%';
      card.appendChild(quickBtn);

      const createBtn = this.makeButton(
        'local_2p',
        STRINGS.ONLINE_CREATE_ROOM,
        false,
        () => this.callbacks.onCreateRoom(),
      );
      createBtn.setAttribute('data-online-create-room', 'true');
      createBtn.style.width = '100%';
      card.appendChild(createBtn);

      const joinRow = document.createElement('div');
      joinRow.style.cssText = 'display:flex;gap:8px;width:100%';

      const input = document.createElement('input');
      input.type = 'text';
      input.maxLength = 4;
      input.value = this.codeInputValue;
      input.placeholder = STRINGS.ONLINE_ROOM_CODE_PLACEHOLDER;
      input.setAttribute('data-ui-control', 'true');
      input.setAttribute('data-room-code-input', 'true');
      input.style.cssText = [
        'flex:1',
        'height:44px',
        'padding:0 12px',
        'border-radius:10px',
        'border:1.5px solid #3c4b66',
        'background:#090d14',
        'color:#fff',
        'font-family:inherit',
        'font-size:18px',
        'font-weight:900',
        'letter-spacing:4px',
        'text-transform:uppercase',
        'text-align:center',
        'outline:none',
      ].join(';');
      input.addEventListener('input', () => {
        const cleaned = input.value
          .toUpperCase()
          .replace(/[^A-Z0-9]/g, '')
          .slice(0, 4);
        input.value = cleaned;
        this.codeInputValue = cleaned;
      });
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          this.callbacks.onJoinRoom(this.codeInputValue);
        }
      });
      joinRow.appendChild(input);

      const joinBtn = this.makeButton(
        'play_ad',
        STRINGS.ONLINE_JOIN_ROOM,
        false,
        () => this.callbacks.onJoinRoom(this.codeInputValue),
      );
      joinBtn.setAttribute('data-online-join-room', 'true');
      joinBtn.style.borderColor = `${GREEN}88`;
      joinBtn.style.color = GREEN;
      joinRow.appendChild(joinBtn);

      card.appendChild(joinRow);

      const backBtn = this.makeButton(
        'pause',
        STRINGS.ONLINE_BACK,
        false,
        () => {
          this.hide();
          this.callbacks.onClose();
        },
      );
      backBtn.style.width = '100%';
      card.appendChild(backBtn);
    }

    overlay.appendChild(card);
  }

  private copyRoomLink(): void {
    if (typeof window === 'undefined' || this.roomCode.length !== 4) {
      return;
    }
    const url = new URL(window.location.href);
    url.searchParams.set('room', this.roomCode);
    const text = url.toString();
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      void navigator.clipboard.writeText(text).then(() => {
        this.copiedFlash = true;
        this.render();
      }).catch(() => {});
    }
  }

  private makeButton(
    icon: 'online' | 'local_2p' | 'play_ad' | 'check' | 'pause',
    label: string,
    primary: boolean,
    onClick: () => void,
  ): HTMLButtonElement {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.setAttribute('data-ui-control', 'true');
    btn.style.cssText = [
      'display:inline-flex',
      'align-items:center',
      'justify-content:center',
      'gap:8px',
      'min-height:48px',
      'padding:4px 16px',
      'border-radius:10px',
      'font-family:inherit',
      'font-size:13px',
      'font-weight:900',
      'letter-spacing:1.2px',
      'white-space:nowrap',
      'cursor:pointer',
      'box-sizing:border-box',
      primary
        ? `border:none;background:${CYAN};color:#0f141e;box-shadow:0 0 18px rgba(255,213,79,0.28)`
        : 'border:1.5px solid #3c4b66;background:#111827;color:#e2e8f0',
    ].join(';');
    applyNineSliceDomStyle(btn, primary ? 'btn_primary' : 'btn_secondary', 10);
    btn.appendChild(createUiIconSvg(icon, 16, primary ? '#0f141e' : CYAN));
    const span = document.createElement('span');
    span.textContent = label;
    btn.appendChild(span);
    btn.addEventListener('click', onClick);
    return btn;
  }
}
