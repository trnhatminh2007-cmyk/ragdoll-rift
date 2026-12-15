import type { Graphics } from 'pixi.js';
import type { WeaponId, WeaponSkillId, WeaponUltimateId } from '../config/weapons';
import type { UiIconKind } from './icons';

const WEAPON_DEFAULT_HEX: Record<WeaponId, number> = {
  knight_sword: 0xffd54f,
  war_hammer: 0xffab40,
  long_spear: 0x80deea,
  frying_pan: 0xcfd8dc,
  laser_sword: 0xb388ff,
  grenade_launcher: 0xffb300,
  shadow_scythe: 0xb388ff,
  rocket_gauntlet: 0xff7043,
  tesla_staff: 0xffee58,
  storm_chakram: 0x26e0c8,
  frost_scepter: 0x81d4fa,
  gravity_railgun: 0x9c6ade,
};

const SKILL_DEFAULT_HEX: Record<WeaponSkillId, number> = {
  parry_dash: 0x00e5ff,
  seismic_slam: 0xffab40,
  piercing_lunge: 0x80deea,
  mega_bonk: 0xffd54f,
  plasma_wave: 0xb388ff,
  cluster_burst: 0xff8a65,
  soul_reap: 0xb388ff,
  rocket_uppercut: 0xff7043,
  arc_tether: 0xffee58,
  ricochet_toss: 0x26e0c8,
  glacial_wall: 0x81d4fa,
  gravity_well: 0x9c6ade,
};

const ULTIMATE_DEFAULT_HEX: Record<WeaponUltimateId, number> = {
  blade_storm: 0x80ffff,
  meteor_smash: 0xff9800,
  rift_impaler: 0x00e5ff,
  chefs_wrath: 0xffd54f,
  hyper_beam: 0xd1c4e9,
  nuke_barrage: 0xffab40,
  death_spiral: 0xb388ff,
  giga_piledriver: 0xff7043,
  thunder_cage: 0xfff176,
  blade_vortex: 0x26e0c8,
  blizzard_nova: 0xa5e7ff,
  orbital_strike: 0xea80fc,
};

function p(v: number, size: number): number {
  return ((v - 12) / 24) * size;
}

function sw(w: number, size: number): number {
  return Math.max(1, (w / 24) * size);
}

/**
 * Draws a weapon silhouette centered at (0, 0) within [-size/2, +size/2].
 * Called ONLY on layout or weapon equip change (never per-frame).
 */
export function drawWeaponVectorIcon(
  g: Graphics,
  id: WeaponId,
  size: number,
  color?: number,
): void {
  const c = color ?? WEAPON_DEFAULT_HEX[id];
  g.clear();

  switch (id) {
    case 'knight_sword': {
      g.moveTo(p(20, size), p(4, size))
        .lineTo(p(16.5, size), p(4.6, size))
        .lineTo(p(8.2, size), p(12.9, size))
        .lineTo(p(11.1, size), p(15.8, size))
        .lineTo(p(19.4, size), p(7.5, size))
        .closePath()
        .fill({ color: c, alpha: 0.28 })
        .stroke({ color: c, width: sw(1.8, size), join: 'round' });
      g.moveTo(p(10.6, size), p(13.4, size))
        .lineTo(p(17.6, size), p(6.4, size))
        .stroke({ color: 0xffffff, width: sw(1.2, size), cap: 'round' });
      g.moveTo(p(5.2, size), p(10.4, size))
        .lineTo(p(13.6, size), p(18.8, size))
        .stroke({ color: c, width: sw(2.2, size), cap: 'round' });
      g.moveTo(p(8.7, size), p(15.3, size))
        .lineTo(p(4.8, size), p(19.2, size))
        .stroke({ color: c, width: sw(2.1, size), cap: 'round' });
      g.circle(p(4.4, size), p(19.6, size), (1.4 / 24) * size).fill(c);
      break;
    }
    case 'war_hammer': {
      g.moveTo(p(4.2, size), p(19.8, size))
        .lineTo(p(15.5, size), p(8.5, size))
        .stroke({ color: c, width: sw(2.4, size), cap: 'round' });
      g.moveTo(p(9.8, size), p(5.2, size))
        .lineTo(p(13.8, size), p(2.8, size))
        .lineTo(p(21.2, size), p(10.2, size))
        .lineTo(p(18.8, size), p(14.2, size))
        .lineTo(p(16.4, size), p(13.6, size))
        .lineTo(p(10.4, size), p(7.6, size))
        .closePath()
        .fill({ color: c, alpha: 0.34 })
        .stroke({ color: c, width: sw(1.9, size), join: 'round' });
      g.circle(p(15.6, size), p(8.4, size), (1.3 / 24) * size).fill(0xffe0b2);
      break;
    }
    case 'long_spear': {
      g.moveTo(p(3.2, size), p(20.8, size))
        .lineTo(p(15.6, size), p(8.4, size))
        .stroke({ color: c, width: sw(2.0, size), cap: 'round' });
      g.moveTo(p(13.4, size), p(7.4, size))
        .lineTo(p(16.6, size), p(10.6, size))
        .stroke({ color: 0xffffff, width: sw(2.1, size), cap: 'round' });
      g.moveTo(p(21.2, size), p(2.8, size))
        .lineTo(p(14.0, size), p(6.8, size))
        .lineTo(p(17.2, size), p(10.0, size))
        .closePath()
        .fill({ color: c, alpha: 0.38 })
        .stroke({ color: 0xffffff, width: sw(1.6, size), join: 'round' });
      break;
    }
    case 'frying_pan': {
      g.circle(p(14.5, size), p(9.5, size), (6.0 / 24) * size)
        .fill({ color: c, alpha: 0.3 })
        .stroke({ color: c, width: sw(2.0, size) });
      g.circle(p(14.5, size), p(9.5, size), (3.7 / 24) * size)
        .stroke({ color: 0xff8a65, width: sw(1.2, size), alpha: 0.85 });
      g.moveTo(p(9.8, size), p(14.2, size))
        .lineTo(p(4.0, size), p(20.0, size))
        .stroke({ color: c, width: sw(2.7, size), cap: 'round' });
      break;
    }
    case 'laser_sword': {
      g.moveTo(p(9.4, size), p(14.6, size))
        .lineTo(p(20.2, size), p(3.8, size))
        .stroke({ color: c, width: sw(4.0, size), cap: 'round', alpha: 0.45 });
      g.moveTo(p(9.4, size), p(14.6, size))
        .lineTo(p(20.2, size), p(3.8, size))
        .stroke({ color: 0xffffff, width: sw(1.7, size), cap: 'round' });
      g.moveTo(p(7.4, size), p(12.6, size))
        .lineTo(p(11.4, size), p(16.6, size))
        .stroke({ color: 0xe1bee7, width: sw(2.2, size), cap: 'round' });
      g.moveTo(p(8.8, size), p(15.2, size))
        .lineTo(p(4.4, size), p(19.6, size))
        .stroke({ color: 0xcfd8dc, width: sw(2.6, size), cap: 'round' });
      break;
    }
    case 'grenade_launcher': {
      g.roundRect(p(11, size), p(7, size), (10 / 24) * size, (4.4 / 24) * size, 2)
        .fill({ color: c, alpha: 0.3 })
        .stroke({ color: c, width: sw(1.7, size) });
      g.circle(p(10, size), p(11.2, size), (4.1 / 24) * size)
        .fill({ color: c, alpha: 0.32 })
        .stroke({ color: c, width: sw(1.7, size) });
      g.circle(p(10, size), p(11.2, size), (1.3 / 24) * size).fill(0xffb300);
      g.moveTo(p(6, size), p(12, size))
        .lineTo(p(3, size), p(14.8, size))
        .lineTo(p(3, size), p(18, size))
        .lineTo(p(6.2, size), p(15.6, size))
        .stroke({ color: c, width: sw(2.0, size), cap: 'round', join: 'round' });
      g.moveTo(p(12.2, size), p(15, size))
        .lineTo(p(11.2, size), p(19.5, size))
        .stroke({ color: c, width: sw(2.0, size), cap: 'round' });
      break;
    }
    case 'shadow_scythe': {
      g.arc(p(12, size), p(12, size), (8.4 / 24) * size, -2.5, 0.5)
        .stroke({ color: c, width: sw(2.3, size), cap: 'round' });
      g.moveTo(p(12, size), p(11, size))
        .lineTo(p(5, size), p(20.5, size))
        .stroke({ color: 0xffffff, width: sw(1.9, size), cap: 'round' });
      break;
    }
    case 'rocket_gauntlet': {
      g.roundRect(p(8, size), p(7, size), (9 / 24) * size, (9 / 24) * size, 3)
        .fill({ color: c, alpha: 0.32 })
        .stroke({ color: c, width: sw(2.0, size) });
      g.moveTo(p(10, size), p(10.5, size))
        .lineTo(p(15, size), p(10.5, size))
        .moveTo(p(10, size), p(13, size))
        .lineTo(p(14.5, size), p(13, size))
        .stroke({ color: 0xffffff, width: sw(1.4, size), cap: 'round' });
      g.moveTo(p(6, size), p(19, size))
        .lineTo(p(9, size), p(16, size))
        .lineTo(p(12, size), p(19, size))
        .stroke({ color: 0xffd54f, width: sw(1.6, size), cap: 'round' });
      break;
    }
    case 'tesla_staff': {
      g.moveTo(p(5, size), p(20, size))
        .lineTo(p(19, size), p(4, size))
        .stroke({ color: c, width: sw(2.0, size), cap: 'round' });
      g.moveTo(p(15.5, size), p(3, size))
        .lineTo(p(11.5, size), p(9, size))
        .lineTo(p(15.5, size), p(12, size))
        .lineTo(p(11.5, size), p(18, size))
        .stroke({ color: 0x80ffff, width: sw(1.8, size), cap: 'round', join: 'round' });
      break;
    }
    case 'storm_chakram': {
      g.circle(0, 0, (7.6 / 24) * size)
        .stroke({ color: c, width: sw(2.0, size) });
      g.moveTo(p(12, size), p(3, size))
        .lineTo(p(12, size), p(7, size))
        .moveTo(p(12, size), p(17, size))
        .lineTo(p(12, size), p(21, size))
        .moveTo(p(3, size), p(12, size))
        .lineTo(p(7, size), p(12, size))
        .moveTo(p(17, size), p(12, size))
        .lineTo(p(21, size), p(12, size))
        .stroke({ color: 0xffffff, width: sw(1.7, size), cap: 'round' });
      break;
    }
    case 'frost_scepter': {
      g.moveTo(p(12, size), p(3, size))
        .lineTo(p(12, size), p(21, size))
        .moveTo(p(4, size), p(7.5, size))
        .lineTo(p(20, size), p(16.5, size))
        .moveTo(p(20, size), p(7.5, size))
        .lineTo(p(4, size), p(16.5, size))
        .stroke({ color: c, width: sw(1.9, size), cap: 'round' });
      g.circle(p(12, size), p(12, size), (1.9 / 24) * size).fill(0xffffff);
      break;
    }
    case 'gravity_railgun': {
      g.roundRect(p(4, size), p(9, size), (15 / 24) * size, (4 / 24) * size, 1)
        .fill({ color: c, alpha: 0.3 })
        .stroke({ color: c, width: sw(1.8, size) });
      g.moveTo(p(19, size), p(11, size))
        .lineTo(p(22, size), p(11, size))
        .stroke({ color: 0xea80fc, width: sw(2.2, size), cap: 'round' });
      g.moveTo(p(7, size), p(15.5, size))
        .lineTo(p(7, size), p(19, size))
        .moveTo(p(12, size), p(15.5, size))
        .lineTo(p(12, size), p(19, size))
        .stroke({ color: c, width: sw(1.6, size), cap: 'round' });
      break;
    }
  }
}

/**
 * Draws a normal skill silhouette centered at (0, 0) within [-size/2, +size/2].
 * Called ONLY on layout or skill change (never per-frame).
 */
export function drawSkillVectorIcon(
  g: Graphics,
  skillId: WeaponSkillId,
  size: number,
  color?: number,
): void {
  const c = color ?? SKILL_DEFAULT_HEX[skillId];
  g.clear();

  switch (skillId) {
    case 'parry_dash': {
      g.arc(p(11.5, size), p(12, size), (7.5 / 24) * size, -1.1, 1.1)
        .stroke({ color: 0xffffff, width: sw(2.3, size), cap: 'round' });
      g.moveTo(p(4, size), p(8.5, size))
        .lineTo(p(8.5, size), p(12, size))
        .lineTo(p(4, size), p(15.5, size))
        .stroke({ color: c, width: sw(2.0, size), cap: 'round', join: 'round' });
      g.moveTo(p(8.5, size), p(8.5, size))
        .lineTo(p(13, size), p(12, size))
        .lineTo(p(8.5, size), p(15.5, size))
        .stroke({ color: c, width: sw(2.0, size), cap: 'round', join: 'round' });
      break;
    }
    case 'seismic_slam': {
      g.moveTo(p(12, size), p(3.5, size))
        .lineTo(p(12, size), p(13.5, size))
        .stroke({ color: 0xffffff, width: sw(2.1, size), cap: 'round' });
      g.moveTo(p(8.5, size), p(10, size))
        .lineTo(p(12, size), p(13.8, size))
        .lineTo(p(15.5, size), p(10, size))
        .stroke({ color: 0xffffff, width: sw(2.1, size), cap: 'round', join: 'round' });
      g.ellipse(p(12, size), p(18.5, size), (7.5 / 24) * size, (2.2 / 24) * size)
        .stroke({ color: c, width: sw(1.9, size) });
      break;
    }
    case 'piercing_lunge': {
      g.arc(p(14, size), p(12, size), (6.0 / 24) * size, -1.1, 1.1)
        .stroke({ color: 0xff8a65, width: sw(1.9, size), cap: 'round' });
      g.moveTo(p(3, size), p(12, size))
        .lineTo(p(19.5, size), p(12, size))
        .stroke({ color: c, width: sw(2.2, size), cap: 'round' });
      g.moveTo(p(15.5, size), p(8.5, size))
        .lineTo(p(20.5, size), p(12, size))
        .lineTo(p(15.5, size), p(15.5, size))
        .stroke({ color: c, width: sw(2.2, size), cap: 'round', join: 'round' });
      break;
    }
    case 'mega_bonk': {
      g.moveTo(p(12, size), p(3.2, size))
        .lineTo(p(14.5, size), p(8.5, size))
        .lineTo(p(20, size), p(9.2, size))
        .lineTo(p(15.6, size), p(13, size))
        .lineTo(p(17, size), p(18.5, size))
        .lineTo(p(12, size), p(15.4, size))
        .lineTo(p(7, size), p(18.5, size))
        .lineTo(p(8.4, size), p(13, size))
        .lineTo(p(4, size), p(9.2, size))
        .lineTo(p(9.5, size), p(8.5, size))
        .closePath()
        .fill({ color: c, alpha: 0.34 })
        .stroke({ color: c, width: sw(1.7, size), join: 'round' });
      g.ellipse(p(12, size), p(20.2, size), (5.5 / 24) * size, (1.5 / 24) * size)
        .stroke({ color: 0xffffff, width: sw(1.4, size) });
      break;
    }
    case 'plasma_wave': {
      g.arc(p(4, size), p(12, size), (5.5 / 24) * size, -0.95, 0.95)
        .stroke({ color: c, width: sw(1.9, size), cap: 'round' });
      g.arc(p(7, size), p(12, size), (8.2 / 24) * size, -0.95, 0.95)
        .stroke({ color: c, width: sw(2.1, size), cap: 'round' });
      g.arc(p(10, size), p(12, size), (10.5 / 24) * size, -0.95, 0.95)
        .stroke({ color: 0xffffff, width: sw(2.1, size), cap: 'round' });
      break;
    }
    case 'cluster_burst': {
      g.moveTo(p(6, size), p(18, size))
        .lineTo(p(12, size), p(5.5, size))
        .moveTo(p(6, size), p(18, size))
        .lineTo(p(18.5, size), p(11.5, size))
        .moveTo(p(6, size), p(18, size))
        .lineTo(p(17.5, size), p(18.5, size))
        .stroke({ color: c, width: sw(1.3, size), alpha: 0.6 });
      g.circle(p(12, size), p(5.5, size), (2.2 / 24) * size)
        .fill(c)
        .stroke({ color: 0xffffff, width: sw(1.1, size) });
      g.circle(p(18.5, size), p(11.5, size), (2.2 / 24) * size)
        .fill(c)
        .stroke({ color: 0xffffff, width: sw(1.1, size) });
      g.circle(p(17.5, size), p(18.5, size), (2.2 / 24) * size)
        .fill(c)
        .stroke({ color: 0xffffff, width: sw(1.1, size) });
      break;
    }
    case 'soul_reap': {
      g.arc(p(15, size), p(12, size), (7.2 / 24) * size, 1.2, 3.9)
        .stroke({ color: c, width: sw(2.2, size), cap: 'round' });
      g.moveTo(p(4, size), p(12, size))
        .lineTo(p(11, size), p(12, size))
        .moveTo(p(8, size), p(9, size))
        .lineTo(p(11, size), p(12, size))
        .lineTo(p(8, size), p(15, size))
        .stroke({ color: 0xffffff, width: sw(1.8, size), cap: 'round', join: 'round' });
      break;
    }
    case 'rocket_uppercut': {
      g.moveTo(p(12, size), p(20, size))
        .lineTo(p(12, size), p(5, size))
        .moveTo(p(7, size), p(10, size))
        .lineTo(p(12, size), p(4, size))
        .lineTo(p(17, size), p(10, size))
        .stroke({ color: c, width: sw(2.2, size), cap: 'round', join: 'round' });
      g.circle(p(12, size), p(19, size), (2.3 / 24) * size).fill(0xffd54f);
      break;
    }
    case 'arc_tether': {
      g.moveTo(p(4, size), p(5, size))
        .lineTo(p(10, size), p(11, size))
        .lineTo(p(7, size), p(13, size))
        .lineTo(p(14, size), p(19, size))
        .lineTo(p(20, size), p(12, size))
        .stroke({ color: c, width: sw(2.0, size), cap: 'round', join: 'round' });
      g.circle(p(4, size), p(5, size), (1.9 / 24) * size).fill(0xffffff);
      g.circle(p(20, size), p(12, size), (1.9 / 24) * size).fill(0xffffff);
      break;
    }
    case 'ricochet_toss': {
      g.moveTo(p(3, size), p(18, size))
        .lineTo(p(9, size), p(8, size))
        .lineTo(p(15, size), p(18, size))
        .lineTo(p(21, size), p(7, size))
        .stroke({ color: c, width: sw(1.6, size), cap: 'round', join: 'round', alpha: 0.7 });
      g.circle(p(10, size), p(7, size), (3.4 / 24) * size)
        .stroke({ color: 0xffffff, width: sw(1.8, size) });
      break;
    }
    case 'glacial_wall': {
      g.moveTo(p(4, size), p(20, size))
        .lineTo(p(4, size), p(9, size))
        .lineTo(p(7, size), p(4, size))
        .lineTo(p(10, size), p(9, size))
        .lineTo(p(10, size), p(20, size))
        .moveTo(p(14, size), p(20, size))
        .lineTo(p(14, size), p(11, size))
        .lineTo(p(17, size), p(6, size))
        .lineTo(p(20, size), p(11, size))
        .lineTo(p(20, size), p(20, size))
        .stroke({ color: c, width: sw(1.7, size), cap: 'round', join: 'round' });
      break;
    }
    case 'gravity_well': {
      g.circle(0, 0, (8.4 / 24) * size)
        .stroke({ color: c, width: sw(1.6, size), alpha: 0.6 });
      g.arc(0, 0, (5.2 / 24) * size, 0.4, 5.2)
        .stroke({ color: c, width: sw(2.0, size), cap: 'round' });
      g.circle(0, 0, (2.4 / 24) * size).fill(0xffffff);
      break;
    }
  }
}

/**
 * Draws an ultimate silhouette centered at (0, 0) within [-size/2, +size/2].
 * Called ONLY on layout or ultimate change (never per-frame).
 */
export function drawUltimateVectorIcon(
  g: Graphics,
  ultId: WeaponUltimateId,
  size: number,
  color?: number,
): void {
  const c = color ?? ULTIMATE_DEFAULT_HEX[ultId];
  g.clear();

  switch (ultId) {
    case 'blade_storm': {
      g.circle(0, 0, (8.5 / 24) * size)
        .stroke({ color: c, width: sw(1.8, size) });
      g.moveTo(p(5.5, size), p(6.5, size))
        .lineTo(p(18.5, size), p(17.5, size))
        .moveTo(p(18.5, size), p(6.5, size))
        .lineTo(p(5.5, size), p(17.5, size))
        .moveTo(p(12, size), p(4, size))
        .lineTo(p(12, size), p(20, size))
        .stroke({ color: 0xffffff, width: sw(2.0, size), cap: 'round' });
      break;
    }
    case 'meteor_smash': {
      g.moveTo(p(18.5, size), p(3.5, size))
        .lineTo(p(13.5, size), p(8.5, size))
        .moveTo(p(15.5, size), p(3, size))
        .lineTo(p(11.5, size), p(7, size))
        .stroke({ color: 0xffe0b2, width: sw(1.8, size), cap: 'round' });
      g.circle(p(11.5, size), p(12, size), (4.3 / 24) * size)
        .fill({ color: c, alpha: 0.45 })
        .stroke({ color: c, width: sw(1.9, size) });
      g.ellipse(p(12, size), p(19.5, size), (8.2 / 24) * size, (2.1 / 24) * size)
        .stroke({ color: 0xffffff, width: sw(1.7, size) });
      break;
    }
    case 'rift_impaler': {
      g.moveTo(p(12, size), p(3, size))
        .lineTo(p(17, size), p(12, size))
        .lineTo(p(12, size), p(21, size))
        .lineTo(p(7, size), p(12, size))
        .closePath()
        .fill({ color: c, alpha: 0.25 })
        .stroke({ color: c, width: sw(1.8, size), join: 'round' });
      g.moveTo(p(2.5, size), p(12, size))
        .lineTo(p(21.5, size), p(12, size))
        .moveTo(p(16.5, size), p(7.5, size))
        .lineTo(p(21.5, size), p(12, size))
        .lineTo(p(16.5, size), p(16.5, size))
        .stroke({ color: 0xffffff, width: sw(2.1, size), cap: 'round', join: 'round' });
      break;
    }
    case 'chefs_wrath': {
      g.circle(0, 0, (8.6 / 24) * size)
        .stroke({ color: c, width: sw(1.8, size) });
      g.circle(0, 0, (4.1 / 24) * size)
        .fill({ color: c, alpha: 0.34 })
        .stroke({ color: 0xffffff, width: sw(1.7, size) });
      g.moveTo(p(15, size), p(9, size))
        .lineTo(p(19.5, size), p(4.5, size))
        .stroke({ color: 0xff8a65, width: sw(2.1, size), cap: 'round' });
      break;
    }
    case 'hyper_beam': {
      g.circle(p(5.5, size), p(12, size), (3.1 / 24) * size)
        .fill(c)
        .stroke({ color: 0xffffff, width: sw(1.6, size) });
      g.roundRect(p(8, size), p(7.8, size), (13.5 / 24) * size, (8.4 / 24) * size, 2)
        .fill({ color: c, alpha: 0.38 })
        .stroke({ color: c, width: sw(1.6, size) });
      g.moveTo(p(7, size), p(12, size))
        .lineTo(p(21.5, size), p(12, size))
        .stroke({ color: 0xffffff, width: sw(2.2, size), cap: 'round' });
      break;
    }
    case 'nuke_barrage': {
      g.moveTo(p(4, size), p(19, size))
        .lineTo(p(6.5, size), p(12.5, size))
        .lineTo(p(9.5, size), p(15.5, size))
        .lineTo(p(12, size), p(10, size))
        .lineTo(p(14.5, size), p(15.5, size))
        .lineTo(p(17.5, size), p(12.5, size))
        .lineTo(p(20, size), p(19, size))
        .closePath()
        .fill({ color: c, alpha: 0.35 })
        .stroke({ color: c, width: sw(1.7, size), join: 'round' });
      g.circle(p(6, size), p(7.5, size), (1.5 / 24) * size).fill(0xffffff);
      g.circle(p(12, size), p(5, size), (1.7 / 24) * size).fill(0xffffff);
      g.circle(p(18, size), p(7.5, size), (1.5 / 24) * size).fill(0xffffff);
      g.circle(p(9, size), p(9.5, size), (1.3 / 24) * size).fill(c);
      g.circle(p(15, size), p(9.5, size), (1.3 / 24) * size).fill(c);
      break;
    }
    case 'death_spiral': {
      g.arc(0, 0, (7.6 / 24) * size, 0.3, 4.4)
        .stroke({ color: c, width: sw(2.0, size), cap: 'round' });
      g.arc(0, 0, (4.4 / 24) * size, 2.2, 6.1)
        .stroke({ color: 0xffffff, width: sw(1.8, size), cap: 'round' });
      g.circle(0, 0, (1.7 / 24) * size).fill(c);
      break;
    }
    case 'giga_piledriver': {
      g.moveTo(p(12, size), p(3, size))
        .lineTo(p(12, size), p(17, size))
        .moveTo(p(7, size), p(12, size))
        .lineTo(p(12, size), p(18, size))
        .lineTo(p(17, size), p(12, size))
        .stroke({ color: c, width: sw(2.2, size), cap: 'round', join: 'round' });
      g.ellipse(p(12, size), p(20, size), (7.5 / 24) * size, (1.8 / 24) * size)
        .stroke({ color: 0xffffff, width: sw(1.5, size) });
      break;
    }
    case 'thunder_cage': {
      g.moveTo(p(5, size), p(3, size))
        .lineTo(p(9, size), p(11, size))
        .lineTo(p(6, size), p(12, size))
        .lineTo(p(10, size), p(21, size))
        .stroke({ color: c, width: sw(1.9, size), cap: 'round', join: 'round' });
      g.moveTo(p(19, size), p(3, size))
        .lineTo(p(15, size), p(11, size))
        .lineTo(p(18, size), p(12, size))
        .lineTo(p(14, size), p(21, size))
        .stroke({ color: c, width: sw(1.9, size), cap: 'round', join: 'round' });
      g.moveTo(p(4, size), p(8, size))
        .lineTo(p(20, size), p(8, size))
        .stroke({ color: 0xffffff, width: sw(1.2, size), alpha: 0.7 });
      break;
    }
    case 'blade_vortex': {
      g.circle(0, 0, (8.3 / 24) * size)
        .stroke({ color: c, width: sw(1.5, size), alpha: 0.55 });
      g.circle(p(12, size), p(5, size), (2.5 / 24) * size).stroke({ color: c, width: sw(1.7, size) });
      g.circle(p(6, size), p(17, size), (2.5 / 24) * size).stroke({ color: c, width: sw(1.7, size) });
      g.circle(p(18, size), p(17, size), (2.5 / 24) * size).stroke({ color: c, width: sw(1.7, size) });
      g.circle(0, 0, (1.4 / 24) * size).fill(0xffffff);
      break;
    }
    case 'blizzard_nova': {
      g.moveTo(p(12, size), p(3, size))
        .lineTo(p(12, size), p(21, size))
        .moveTo(p(4, size), p(7.5, size))
        .lineTo(p(20, size), p(16.5, size))
        .moveTo(p(20, size), p(7.5, size))
        .lineTo(p(4, size), p(16.5, size))
        .stroke({ color: 0xffffff, width: sw(1.7, size), cap: 'round' });
      g.circle(0, 0, (8.5 / 24) * size)
        .stroke({ color: c, width: sw(1.5, size), alpha: 0.7 });
      break;
    }
    case 'orbital_strike': {
      g.roundRect(p(11, size), p(3, size), (2 / 24) * size, (12 / 24) * size, 1)
        .fill({ color: c, alpha: 0.7 });
      g.circle(p(12, size), p(18, size), (4.2 / 24) * size)
        .stroke({ color: 0xffffff, width: sw(1.8, size) });
      g.circle(p(12, size), p(18, size), (1.4 / 24) * size).fill(c);
      break;
    }
  }
}

/**
 * Draws UI action icons (audio_on, audio_off, pause, lock, check) centered at (0, 0).
 * Called ONLY on layout or state change (never per-frame).
 */
export function drawUiVectorIcon(
  g: Graphics,
  kind: UiIconKind,
  size: number,
  color = 0xffffff,
): void {
  g.clear();
  switch (kind) {
    case 'audio_on': {
      g.moveTo(p(4, size), p(9.5, size))
        .lineTo(p(8.5, size), p(9.5, size))
        .lineTo(p(13.5, size), p(5.2, size))
        .lineTo(p(13.5, size), p(18.8, size))
        .lineTo(p(8.5, size), p(14.5, size))
        .lineTo(p(4, size), p(14.5, size))
        .closePath()
        .fill({ color, alpha: 0.32 })
        .stroke({ color, width: sw(1.7, size), join: 'round' });
      g.arc(p(13.5, size), p(12, size), (4.2 / 24) * size, -0.75, 0.75)
        .stroke({ color, width: sw(1.8, size), cap: 'round' });
      g.arc(p(13.5, size), p(12, size), (7.2 / 24) * size, -0.75, 0.75)
        .stroke({ color, width: sw(1.8, size), cap: 'round' });
      break;
    }
    case 'audio_off': {
      g.moveTo(p(4, size), p(9.5, size))
        .lineTo(p(8.5, size), p(9.5, size))
        .lineTo(p(13.5, size), p(5.2, size))
        .lineTo(p(13.5, size), p(18.8, size))
        .lineTo(p(8.5, size), p(14.5, size))
        .lineTo(p(4, size), p(14.5, size))
        .closePath()
        .fill({ color, alpha: 0.2 })
        .stroke({ color, width: sw(1.7, size), join: 'round' });
      g.moveTo(p(16.2, size), p(9, size))
        .lineTo(p(20.8, size), p(15, size))
        .moveTo(p(20.8, size), p(9, size))
        .lineTo(p(16.2, size), p(15, size))
        .stroke({ color: 0xff8a65, width: sw(2.1, size), cap: 'round' });
      break;
    }
    case 'pause': {
      const rw = (3.8 / 24) * size;
      const rh = (13.6 / 24) * size;
      g.roundRect(p(6.4, size), p(5.2, size), rw, rh, 1.5).fill(color);
      g.roundRect(p(13.8, size), p(5.2, size), rw, rh, 1.5).fill(color);
      break;
    }
    case 'check': {
      g.moveTo(p(4.5, size), p(12.5, size))
        .lineTo(p(9.5, size), p(17.5, size))
        .lineTo(p(19.5, size), p(6.5, size))
        .stroke({ color, width: sw(2.4, size), cap: 'round', join: 'round' });
      break;
    }
    case 'lock': {
      g.roundRect(p(5, size), p(11, size), (14 / 24) * size, (9.5 / 24) * size, 2)
        .fill({ color, alpha: 0.22 })
        .stroke({ color, width: sw(1.8, size) });
      g.arc(p(12, size), p(10.5, size), (4 / 24) * size, Math.PI, 0)
        .stroke({ color, width: sw(1.8, size), cap: 'round' });
      break;
    }
    default: {
      g.circle(0, 0, (6 / 24) * size).stroke({ color, width: sw(1.8, size) });
      break;
    }
  }
}
