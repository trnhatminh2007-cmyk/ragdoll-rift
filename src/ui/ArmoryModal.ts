import { getAbilityIconPath } from '../config/assetPaths';
import { STRINGS } from '../config/strings';
import { WEAPONS, WEAPON_SLOT_ORDER, type WeaponId } from '../config/weapons';
import type { WeaponUnlocks } from '../gameplay/WeaponUnlocks';
import {
  createSkillIconSvg,
  createUiIconSvg,
  createUltimateIconSvg,
  createWeaponSpriteImg,
  type UiIconKind,
} from './icons';
import { applyNineSliceDomStyle } from './uiAssetStyles';
import {
  getWeaponDisplayName,
  getWeaponSkillDescription,
  getWeaponSkillName,
  getWeaponStatBars,
  getWeaponUltimateDescription,
  getWeaponUltimateName,
} from './weaponLabels';

const FONT_STACK =
  'Rubik, Inter, system-ui, -apple-system, Segoe UI, Roboto, Helvetica, Arial, sans-serif';

export interface ArmoryCallbacks {
  onRequestUnlock(weaponId: WeaponId): void;
  onClose(): void;
}

function hexCss(color: number): string {
  return `#${color.toString(16).padStart(6, '0')}`;
}

/**
 * Icon-first Armory: 4x3 weapon cards with large center SVG icon, three visual
 * stat bars (Damage / Speed / Knockback), compact Skill + Ultimate icon pills
 * with hover tooltip descriptions, and Play-icon + UNLOCK buttons.
 */
export class ArmoryModal {
  private readonly container: HTMLElement;
  private readonly unlocks: WeaponUnlocks;
  private readonly callbacks: ArmoryCallbacks;
  private overlay: HTMLDivElement | null = null;
  private unlockingWeaponId: WeaponId | null = null;

  private readonly onKeyDown = (e: KeyboardEvent): void => {
    if (this.overlay === null || e.repeat) {
      return;
    }
    if (e.code === 'Escape' || e.code === 'KeyO') {
      e.preventDefault();
      this.callbacks.onClose();
    }
  };

  constructor(
    container: HTMLElement,
    unlocks: WeaponUnlocks,
    callbacks: ArmoryCallbacks,
  ) {
    this.container = container;
    this.unlocks = unlocks;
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
    overlay.setAttribute('data-ui-control', 'true');
    overlay.id = 'armory-modal';
    overlay.style.cssText = [
      'position:absolute',
      'inset:0',
      'display:flex',
      'flex-direction:column',
      'align-items:center',
      'justify-content:center',
      'gap:8px',
      'padding:10px 20px',
      'box-sizing:border-box',
      'background:radial-gradient(ellipse at 50% 45%, rgba(15,22,34,0.78), rgba(5,8,13,0.96) 78%)',
      `font-family:${FONT_STACK}`,
      'color:#eceff1',
      'z-index:33',
      'overflow:auto',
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
    this.unlockingWeaponId = null;
    if (this.overlay !== null) {
      this.overlay.remove();
      this.overlay = null;
    }
  }

  refresh(): void {
    if (this.overlay !== null) {
      this.render();
    }
  }

  setUnlocking(weaponId: WeaponId | null): void {
    this.unlockingWeaponId = weaponId;
    this.refresh();
  }

  private render(): void {
    const overlay = this.overlay;
    if (overlay === null) {
      return;
    }
    overlay.replaceChildren();

    const title = document.createElement('div');
    title.textContent = STRINGS.ARMORY_TITLE;
    title.style.cssText =
      'font-size:clamp(24px,3.6vw,36px);font-weight:900;letter-spacing:3px;color:#ffd54f;text-shadow:0 0 20px rgba(255,213,79,0.35)';
    overlay.appendChild(title);

    const subtitle = document.createElement('div');
    subtitle.textContent = this.buildSubtitleText();
    subtitle.style.cssText = 'font-size:12px;opacity:0.75;text-align:center';
    overlay.appendChild(subtitle);

    const grid = document.createElement('div');
    grid.className = 'armory-grid';
    for (const id of WEAPON_SLOT_ORDER) {
      grid.appendChild(this.buildCard(id));
    }
    overlay.appendChild(grid);

    const close = document.createElement('button');
    close.type = 'button';
    close.setAttribute('data-ui-control', 'true');
    close.textContent = STRINGS.ARMORY_CLOSE;
    close.style.cssText =
      'padding:6px 22px;border-radius:9px;border:1px solid #45526b;background:#111722;color:#cfd8dc;font-weight:800;font-size:12px;cursor:pointer';
    applyNineSliceDomStyle(close, 'btn_secondary', 10);
    close.addEventListener('click', () => this.callbacks.onClose());
    overlay.appendChild(close);
  }

  /**
   * P2.1: the subtitle must state the real ad-locked count. The templated copy
   * lives in strings.ts (`ARMORY_SUBTITLE_TEMPLATE`, `{n}` placeholder); until
   * that key ships we fall back to the static `ARMORY_SUBTITLE`, so this file
   * still compiles and reads sensibly either way.
   */
  private buildSubtitleText(): string {
    const lockedCount = WEAPON_SLOT_ORDER.filter(
      (id) => !this.unlocks.isUnlocked(id),
    ).length;
    const template = (STRINGS as unknown as Record<string, string | undefined>)
      .ARMORY_SUBTITLE_TEMPLATE;
    if (typeof template === 'string' && template.length > 0) {
      return template.replace('{n}', String(lockedCount));
    }
    return STRINGS.ARMORY_SUBTITLE;
  }

  private buildCard(id: WeaponId): HTMLDivElement {
    const def = WEAPONS[id];
    const unlocked = this.unlocks.isUnlocked(id);
    const isUnlocking = this.unlockingWeaponId === id;
    const accentHex = hexCss(def.color);
    const stats = getWeaponStatBars(id);

    const card = document.createElement('div');
    card.className = 'armory-card';
    card.setAttribute('data-ui-control', 'true');
    card.setAttribute('data-weapon-card', id);
    applyNineSliceDomStyle(card, 'card_frame', 12);
    if (!unlocked) {
      card.style.boxShadow = '0 0 18px rgba(255, 138, 101, 0.16)';
    }

    // Top row: Weapon Name + compact status icon badge.
    const top = document.createElement('div');
    top.style.cssText =
      'display:flex;align-items:center;justify-content:space-between;gap:6px';
    const name = document.createElement('div');
    name.textContent = getWeaponDisplayName(id);
    name.style.cssText = 'font-size:14px;font-weight:900;color:#eceff1';
    top.appendChild(name);

    const badge = document.createElement('div');
    const statusColor = unlocked ? '#76ff03' : '#ff8a65';
    badge.style.cssText = `display:inline-flex;align-items:center;gap:4px;padding:2px 7px;border-radius:999px;border:1px solid ${statusColor}55;background:${statusColor}14;font-size:9px;font-weight:900;letter-spacing:0.8px;color:${statusColor}`;
    badge.appendChild(
      createUiIconSvg(unlocked ? 'check' : 'lock', 11, statusColor),
    );
    const badgeText = document.createElement('span');
    badgeText.textContent = unlocked
      ? def.unlock === 'free'
        ? STRINGS.ARMORY_FREE
        : STRINGS.ARMORY_OWNED
      : STRINGS.ARMORY_LOCKED;
    badge.appendChild(badgeText);
    top.appendChild(badge);
    card.appendChild(top);

    // Center: Actual in-game weapon sprite PNG over subtle radial glow.
    const hero = document.createElement('div');
    hero.className = 'armory-hero';
    hero.style.background = `radial-gradient(circle at 50% 50%, ${accentHex}26 0%, rgba(8,12,20,0.45) 72%)`;
    hero.appendChild(createWeaponSpriteImg(id, 60, !unlocked, 132, -8));
    card.appendChild(hero);

    // Middle: 3 short visual stat bars (Damage, Speed, Knockback) - zero prose.
    const statWrap = document.createElement('div');
    statWrap.className = 'armory-stats';
    statWrap.appendChild(
      this.buildStatRow('damage', STRINGS.ARMORY_DAMAGE, stats.damagePct, '#ff8a65'),
    );
    statWrap.appendChild(
      this.buildStatRow('speed', STRINGS.ARMORY_SPEED, stats.speedPct, '#00e5ff'),
    );
    statWrap.appendChild(
      this.buildStatRow('knockback', STRINGS.ARMORY_KNOCKBACK, stats.knockbackPct, '#ffd54f'),
    );
    card.appendChild(statWrap);

    // Bottom: 2 compact icon pills (Skill + Ultimate) with hover tooltips.
    const abilities = document.createElement('div');
    abilities.className = 'armory-abilities';
    abilities.appendChild(
      this.buildAbilityPill(
        this.buildSkillPngIcon(def.skill, createSkillIconSvg(def.skill, 18)),
        getWeaponSkillName(id),
        `${def.skillCooldownSec}${STRINGS.SKILL_COOLDOWN_SUFFIX}`,
        getWeaponSkillDescription(id),
        false,
        true,
      ),
    );
    abilities.appendChild(
      this.buildAbilityPill(
        this.buildSkillPngIcon(def.ultimate, createUltimateIconSvg(def.ultimate, 18)),
        getWeaponUltimateName(id),
        STRINGS.ARMORY_ULTIMATE_LABEL,
        getWeaponUltimateDescription(id),
        true,
        false,
      ),
    );
    card.appendChild(abilities);

    if (!unlocked) {
      const unlock = document.createElement('button');
      unlock.type = 'button';
      unlock.setAttribute('data-ui-control', 'true');
      unlock.style.cssText = [
        'margin-top:auto',
        'display:inline-flex',
        'align-items:center',
        'justify-content:center',
        'gap:6px',
        'padding:7px 10px',
        'border-radius:8px',
        'border:1px solid #ff8a65',
        'background:rgba(255,138,101,0.16)',
        'color:#ff8a65',
        'font-size:10px',
        'font-weight:900',
        'letter-spacing:1px',
        'cursor:pointer',
      ].join(';');
      unlock.appendChild(createUiIconSvg('play_ad', 14, '#ff8a65'));
      const label = document.createElement('span');
      label.textContent = isUnlocking
        ? STRINGS.ARMORY_UNLOCKING
        : STRINGS.ARMORY_UNLOCK;
      unlock.appendChild(label);
      unlock.addEventListener('click', () =>
        this.callbacks.onRequestUnlock(id),
      );
      card.appendChild(unlock);
    }

    return card;
  }

  private buildSkillPngIcon(id: string, fallback: Element): HTMLElement {
    const wrap = document.createElement('span');
    wrap.style.cssText = 'display:inline-flex;align-items:center;justify-content:center;width:18px;height:18px;flex:0 0 auto';
    const img = document.createElement('img');
    img.src = getAbilityIconPath(id);

    img.alt = '';
    img.width = 18;
    img.height = 18;
    img.style.cssText = 'object-fit:contain;display:block';
    img.addEventListener('load', () => wrap.replaceChildren(img));
    img.addEventListener('error', () => wrap.replaceChildren(fallback));
    wrap.replaceChildren(fallback);
    return wrap;
  }

  private buildStatRow(
    icon: UiIconKind,
    label: string,
    pct: number,
    barColor: string,
  ): HTMLDivElement {
    const row = document.createElement('div');
    row.className = 'armory-stat';

    const left = document.createElement('div');
    left.className = 'armory-stat__label';
    left.appendChild(createUiIconSvg(icon, 12, barColor));
    const text = document.createElement('span');
    text.textContent = label;
    left.appendChild(text);
    row.appendChild(left);

    const track = document.createElement('div');
    track.className = 'armory-stat__track';
    const fill = document.createElement('div');
    fill.className = 'armory-stat__fill';
    fill.style.width = `${pct}%`;
    fill.style.background = barColor;
    track.appendChild(fill);
    row.appendChild(track);

    return row;
  }

  private buildAbilityPill(
    iconEl: HTMLElement,
    name: string,
    tag: string,
    description: string,
    isUltimate: boolean,
    showCooldownIcon: boolean,
  ): HTMLDivElement {
    const pill = document.createElement('div');
    pill.className = isUltimate
      ? 'armory-pill armory-pill--ult'
      : 'armory-pill';
    pill.title = `${name}: ${description}`;
    pill.tabIndex = 0;

    pill.appendChild(iconEl);

    const info = document.createElement('div');
    info.style.cssText =
      'display:flex;flex-direction:column;min-width:0;flex:1;gap:1px';

    const title = document.createElement('div');
    title.textContent = name;
    title.style.cssText = `font-size:10px;font-weight:800;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:${
      isUltimate ? '#ffd54f' : '#80deea'
    }`;
    info.appendChild(title);

    const meta = document.createElement('div');
    meta.style.cssText =
      'display:inline-flex;align-items:center;gap:3px;font-size:9px;font-weight:800;color:#b0bec5';
    if (showCooldownIcon) {
      meta.appendChild(createUiIconSvg('cooldown', 10, '#80deea'));
    }
    const tagSpan = document.createElement('span');
    tagSpan.textContent = tag;
    meta.appendChild(tagSpan);
    info.appendChild(meta);

    pill.appendChild(info);

    const tooltip = document.createElement('div');
    tooltip.className = 'armory-pill__tooltip';
    tooltip.textContent = description;
    pill.appendChild(tooltip);

    return pill;
  }
}
