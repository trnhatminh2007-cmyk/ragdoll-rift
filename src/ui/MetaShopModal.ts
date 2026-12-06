import {
  META_ALL_WEAPONS,
  META_STAT_IDS,
  META_STAT_MAX_LEVEL,
  type MetaProgression,
  type MetaStatId,
} from '../gameplay/MetaProgression';
import { STRINGS } from '../config/strings';
import type { WeaponId } from '../config/constants';
import { applyNineSliceDomStyle } from './uiAssetStyles';
import { getWeaponDisplayName } from './weaponLabels';

const FONT_STACK =
  'system-ui, -apple-system, Segoe UI, Roboto, Helvetica, Arial, sans-serif';

export interface MetaShopCallbacks {
  onPurchaseStat(id: MetaStatId): boolean;
  onUnlockWeapon(id: WeaponId): boolean;
  onEquipWeapon(id: WeaponId): void;
  onTrialWeapon(id: WeaponId): void;
  onClose(): void;
}

const STAT_LABELS: Record<MetaStatId, { name: string; description: string }> = {
  max_hp: {
    name: STRINGS.SHOP_STAT_MAX_HP,
    description: STRINGS.SHOP_STAT_MAX_HP_DESC,
  },
  swing_force: {
    name: STRINGS.SHOP_STAT_SWING_FORCE,
    description: STRINGS.SHOP_STAT_SWING_FORCE_DESC,
  },
  stun_resist: {
    name: STRINGS.SHOP_STAT_STUN_RESIST,
    description: STRINGS.SHOP_STAT_STUN_RESIST_DESC,
  },
  gold_gain: {
    name: STRINGS.SHOP_STAT_GOLD_GAIN,
    description: STRINGS.SHOP_STAT_GOLD_GAIN_DESC,
  },
};

/**
 * Week 8 meta shop. A plain DOM overlay: it opens at game over, so the Pixi
 * render loop can keep drawing the frozen arena underneath at no extra cost.
 */
export class MetaShopModal {
  private readonly container: HTMLElement;
  private readonly callbacks: MetaShopCallbacks;
  private overlay: HTMLDivElement | null = null;
  private meta: MetaProgression | null = null;
  private bankedGold = 0;
  private message = '';

  private readonly onKeyDown = (e: KeyboardEvent): void => {
    if (this.overlay === null || e.repeat) {
      return;
    }
    if (e.code === 'Escape') {
      e.preventDefault();
      this.hide();
    }
  };

  constructor(container: HTMLElement, callbacks: MetaShopCallbacks) {
    this.container = container;
    this.callbacks = callbacks;
  }

  get visible(): boolean {
    return this.overlay !== null;
  }

  show(meta: MetaProgression, bankedGold = 0): void {
    if (this.overlay !== null) {
      this.meta = meta;
      this.bankedGold = bankedGold;
      this.render();
      return;
    }
    this.meta = meta;
    this.bankedGold = bankedGold;
    this.message = '';
    this.overlay = document.createElement('div');
    this.overlay.setAttribute('data-ui-control', 'true');
    this.overlay.style.cssText = [
      'position:absolute',
      'inset:0',
      'display:flex',
      'flex-direction:column',
      'align-items:center',
      'gap:10px',
      'padding:20px',
      'box-sizing:border-box',
      'background:rgba(10,14,21,0.94)',
      'font-family:' + FONT_STACK,
      'color:#eceff1',
      'z-index:30',
      'overflow:auto',
    ].join(';');
    this.container.appendChild(this.overlay);
    this.container.style.position = 'relative';
    if (typeof window !== 'undefined') {
      window.addEventListener('keydown', this.onKeyDown, { passive: false });
    }
    this.render();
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

  private render(): void {
    const overlay = this.overlay;
    const meta = this.meta;
    if (overlay === null || meta === null) {
      return;
    }
    overlay.replaceChildren();

    const title = document.createElement('div');
    title.textContent = STRINGS.SHOP_TITLE;
    title.style.cssText =
      'font-size:clamp(24px,5vw,34px);font-weight:800;letter-spacing:1px;color:#ffd54f';
    overlay.appendChild(title);

    const subtitle = document.createElement('div');
    subtitle.textContent = STRINGS.SHOP_SUBTITLE;
    subtitle.style.cssText = 'font-size:13px;opacity:0.8;text-align:center';
    overlay.appendChild(subtitle);

    const gold = document.createElement('div');
    const banked =
      this.bankedGold > 0
        ? `   |   ${STRINGS.SHOP_RUN_EARNED_PREFIX} +${this.bankedGold}`
        : '';
    gold.textContent = `${STRINGS.SHOP_GOLD_PREFIX} ${meta.gold}${banked}`;
    gold.style.cssText =
      'font-size:18px;font-weight:800;color:#ffd54f;margin:2px 0 6px';
    overlay.appendChild(gold);

    overlay.appendChild(
      this.buildHeader(STRINGS.SHOP_STATS_HEADER, '#00e5ff'),
    );
    for (const id of META_STAT_IDS) {
      overlay.appendChild(this.buildStatRow(meta, id));
    }

    overlay.appendChild(
      this.buildHeader(STRINGS.SHOP_WEAPONS_HEADER, '#76ff03'),
    );
    for (const id of META_ALL_WEAPONS) {
      overlay.appendChild(this.buildWeaponRow(meta, id));
    }

    const hint = document.createElement('div');
    hint.textContent = STRINGS.SHOP_TRIAL_HINT;
    hint.style.cssText =
      'font-size:12px;opacity:0.7;text-align:center;margin-top:4px';
    overlay.appendChild(hint);

    const message = document.createElement('div');
    message.textContent = this.message;
    message.style.cssText = 'font-size:13px;font-weight:700;color:#ff8a65;min-height:18px';
    overlay.appendChild(message);

    const close = document.createElement('button');
    close.type = 'button';
    close.setAttribute('data-ui-control', 'true');
    close.textContent = STRINGS.SHOP_CLOSE_BUTTON;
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
  }

  private buildHeader(text: string, color: string): HTMLDivElement {
    const header = document.createElement('div');
    header.textContent = text;
    header.style.cssText = `width:min(680px,94vw);margin-top:6px;font-size:13px;font-weight:800;letter-spacing:1px;color:${color}`;
    return header;
  }

  private buildStatRow(meta: MetaProgression, id: MetaStatId): HTMLDivElement {
    const row = document.createElement('div');
    row.style.cssText = [
      'display:flex',
      'align-items:center',
      'gap:10px',
      'width:min(680px,94vw)',
      'padding:8px 12px',
      'box-sizing:border-box',
      'border:1px solid #45526b',
      'border-radius:8px',
      'background:#161c28',
    ].join(';');
    applyNineSliceDomStyle(row, 'panel_frame', 10);

    const info = document.createElement('div');
    info.style.cssText = 'flex:1;min-width:0';
    const name = document.createElement('div');
    const level = meta.getStatLevel(id);
    name.textContent = `${STAT_LABELS[id].name}  ${STRINGS.HUD_LEVEL_PREFIX}${level}/${META_STAT_MAX_LEVEL}`;
    name.style.cssText = 'font-size:14px;font-weight:800';
    const desc = document.createElement('div');
    desc.textContent = STAT_LABELS[id].description;
    desc.style.cssText = 'font-size:11px;opacity:0.75';
    info.appendChild(name);
    info.appendChild(desc);
    row.appendChild(info);

    const pips = document.createElement('div');
    pips.style.cssText = 'display:flex;gap:3px';
    for (let i = 0; i < META_STAT_MAX_LEVEL; i++) {
      const pip = document.createElement('div');
      pip.style.cssText = [
        'width:8px',
        'height:16px',
        'border-radius:2px',
        'background:' + (i < level ? '#00e5ff' : '#2b3344'),
      ].join(';');
      pips.appendChild(pip);
    }
    row.appendChild(pips);

    const cost = meta.getStatCost(id);
    const button = document.createElement('button');
    button.type = 'button';
    button.setAttribute('data-ui-control', 'true');
    button.style.cssText =
      'min-width:92px;padding:8px 10px;border-radius:8px;border:2px solid #00e5ff;background:#223047;color:#eceff1;font-weight:800;font-size:13px;cursor:pointer';
    applyNineSliceDomStyle(button, 'btn_primary', 8);
    if (cost === null) {
      button.textContent = STRINGS.SHOP_MAXED;
      button.disabled = true;
      button.style.opacity = '0.55';
      button.style.cursor = 'default';
    } else {
      button.textContent = `${STRINGS.SHOP_BUY_BUTTON} ${cost}`;
      button.disabled = meta.gold < cost;
      if (button.disabled) {
        button.style.opacity = '0.5';
        button.style.cursor = 'default';
      }
      button.addEventListener('click', () => {
        if (this.callbacks.onPurchaseStat(id)) {
          this.message = '';
        } else {
          this.message = STRINGS.SHOP_NOT_ENOUGH_GOLD;
        }
        this.render();
      });
    }
    row.appendChild(button);
    return row;
  }

  private buildWeaponRow(
    meta: MetaProgression,
    id: WeaponId,
  ): HTMLDivElement {
    const row = document.createElement('div');
    row.style.cssText = [
      'display:flex',
      'align-items:center',
      'gap:10px',
      'width:min(680px,94vw)',
      'padding:8px 12px',
      'box-sizing:border-box',
      'border:1px solid #45526b',
      'border-radius:8px',
      'background:#161c28',
    ].join(';');
    applyNineSliceDomStyle(row, 'panel_frame', 10);

    const owned = meta.isWeaponOwned(id);
    const isTrial = meta.trialWeaponId === id;
    const isEquipped = meta.equippedWeapon === id;

    const info = document.createElement('div');
    info.style.cssText = 'flex:1;min-width:0';
    const name = document.createElement('div');
    name.textContent = getWeaponDisplayName(id);
    name.style.cssText = 'font-size:14px;font-weight:800';
    const status = document.createElement('div');
    if (owned) {
      status.textContent = STRINGS.SHOP_OWNED_LABEL;
      status.style.color = '#76ff03';
    } else if (isTrial) {
      status.textContent = STRINGS.SHOP_TRIAL_ACTIVE;
      status.style.color = '#ffd54f';
    } else {
      status.textContent = `${STRINGS.SHOP_GOLD_PREFIX} ${meta.getWeaponCost(id)}`;
      status.style.color = '#ffd54f';
    }
    status.style.cssText += ';font-size:11px;font-weight:700';
    info.appendChild(name);
    info.appendChild(status);
    row.appendChild(info);

    const actions = document.createElement('div');
    actions.style.cssText = 'display:flex;gap:6px';

    if (owned) {
      const equip = document.createElement('button');
      equip.type = 'button';
      equip.setAttribute('data-ui-control', 'true');
      equip.textContent = isEquipped
        ? STRINGS.SHOP_EQUIPPED_BUTTON
        : STRINGS.SHOP_EQUIP_BUTTON;
      equip.disabled = isEquipped;
      equip.style.cssText = [
        'min-width:96px',
        'padding:8px 10px',
        'border-radius:8px',
        'border:2px solid #76ff03',
        'background:#16281c',
        'color:#eceff1',
        'font-weight:800',
        'font-size:13px',
        'cursor:' + (isEquipped ? 'default' : 'pointer'),
        'opacity:' + (isEquipped ? '0.55' : '1'),
      ].join(';');
      equip.addEventListener('click', () => {
        this.callbacks.onEquipWeapon(id);
        this.message = '';
        this.render();
      });
      actions.appendChild(equip);
    } else {
      const cost = meta.getWeaponCost(id);
      const buy = document.createElement('button');
      buy.type = 'button';
      buy.setAttribute('data-ui-control', 'true');
      buy.textContent = `${STRINGS.SHOP_BUY_BUTTON} ${cost}`;
      buy.disabled = meta.gold < cost;
      buy.style.cssText = [
        'min-width:86px',
        'padding:8px 10px',
        'border-radius:8px',
        'border:2px solid #ffd54f',
        'background:#223047',
        'color:#eceff1',
        'font-weight:800',
        'font-size:13px',
        'cursor:' + (buy.disabled ? 'default' : 'pointer'),
        'opacity:' + (buy.disabled ? '0.5' : '1'),
      ].join(';');
      applyNineSliceDomStyle(buy, 'btn_primary', 8);
      buy.addEventListener('click', () => {
        if (this.callbacks.onUnlockWeapon(id)) {
          this.message = '';
        } else {
          this.message = STRINGS.SHOP_NOT_ENOUGH_GOLD;
        }
        this.render();
      });
      actions.appendChild(buy);

      const trial = document.createElement('button');
      trial.type = 'button';
      trial.setAttribute('data-ui-control', 'true');
      trial.textContent = isTrial
        ? STRINGS.SHOP_TRIAL_ACTIVE
        : STRINGS.SHOP_TRIAL_BUTTON;
      trial.disabled = isTrial;
      trial.style.cssText = [
        'min-width:120px',
        'padding:8px 10px',
        'border-radius:8px',
        'border:2px solid #00e5ff',
        'background:#16262b',
        'color:#eceff1',
        'font-weight:800',
        'font-size:12px',
        'cursor:' + (isTrial ? 'default' : 'pointer'),
        'opacity:' + (isTrial ? '0.55' : '1'),
      ].join(';');
      applyNineSliceDomStyle(trial, 'btn_secondary', 8);
      trial.addEventListener('click', () => {
        this.callbacks.onTrialWeapon(id);
        this.render();
      });
      actions.appendChild(trial);
    }

    row.appendChild(actions);
    return row;
  }
}
