import type { HazardEvent } from '../core/PhysicsWorldTypes';
import {
  SHAPE_HEX,
  SkillVfxRendererBase,
  type SkillVfxServices,
} from './SkillVfxRendererBase';
import {
  glacialWallShatter,
  grenadeClusterBurst,
  grenadeNukeBarrage,
  panChefsWrath,
  panMegaBonk,
  panNormalBonk,
  paintSheet,
  paintUltSheet,
  scytheDeathSpiral,
  scytheDeathSpiralTick,
  scytheSoulHeal,
  scytheSoulReap,
  skillWindup,
  type SkillVfxPainter,
} from './SkillVfxSheets';

export type { SkillVfxServices } from './SkillVfxRendererBase';

/**
 * Signature weapon choreography: 12 skills + 12 ultimates.
 *
 * Layer budget (see `SkillVfxSheets`): the windup beat draws one small charge
 * glow, the active / impact beat draws one signature sprite sheet plus at most
 * one accent (ring, short arc or short beam). Nothing stacks a fan of shapes on
 * the same coordinate any more, and every sheet is height-capped.
 *
 * Pool ownership, transforms and the update loop live in
 * `SkillVfxRendererBase`; this file only decides what each move looks like.
 * The pan / grenade / scythe groups live in `SkillVfxSheets` to stay in budget.
 */
export class SkillVfxRenderer extends SkillVfxRendererBase {
  private readonly painter: SkillVfxPainter;

  constructor(services: SkillVfxServices) {
    super(services);
    this.painter = this as unknown as SkillVfxPainter;
  }

  handleEvent(ev: HazardEvent): void {
    if (this.layer === null) {
      return;
    }
    const x = ev.worldX;
    const y = ev.worldY;
    const dir: 1 | -1 = ev.dirX < 0 ? -1 : 1;
    // Beat 1: one small charge glow, handled for every `${skill}_windup` id.
    if (ev.hazardId.endsWith('_windup')) {
      skillWindup(this.painter, ev.hazardId, x, y, dir);
      return;
    }
    switch (ev.hazardId) {
      // ---------------------------------------------------------------- knight
      case 'parry_dash':
        this.knightParryDash(x, y, dir, ev.fighterId);
        break;
      case 'parry_dash_hit':
        this.knightParryDashHit(x, y, dir, ev.fighterId);
        break;
      case 'blade_storm':
        this.knightBladeStorm(x, y, ev.fighterId);
        break;
      case 'blade_storm_tick':
        this.knightBladeStormTick(x, y);
        break;
      // ----------------------------------------------------------------- hammer
      case 'seismic_slam':
        this.hammerSeismicSlam(x, y);
        break;
      case 'meteor_charge':
        this.hammerMeteorCharge(x, y, ev.fighterId);
        break;
      case 'meteor_smash':
        this.hammerMeteorSmash(x, y);
        break;
      // ------------------------------------------------------------------ spear
      case 'piercing_lunge':
        this.spearPiercingLunge(x, y, dir, ev.fighterId);
        break;
      case 'rift_charge':
        this.spearRiftCharge(x, y, dir, ev.fighterId);
        break;
      case 'rift_impaler':
        this.spearRiftImpaler(x, y, dir);
        break;
      // -------------------------------------------------------------------- pan
      case 'mega_bonk':
        panMegaBonk(this.painter, x, y, ev.fighterId);
        break;
      case 'chefs_wrath':
        panChefsWrath(this.painter, x, y, ev.fighterId);
        break;
      case 'pan_bonk':
        panNormalBonk(this.painter, x, y, ev.fighterId);
        break;
      // ------------------------------------------------------------ laser sword
      case 'plasma_wave':
        this.laserPlasmaWave(x, y, dir, ev.fighterId);
        break;
      case 'hyper_charge':
        this.laserHyperCharge(x, y, dir);
        break;
      case 'hyper_beam':
        this.laserHyperBeam(x, y, dir);
        break;
      // ---------------------------------------------------------------- grenade
      case 'cluster_burst':
        grenadeClusterBurst(this.painter, x, y, dir, ev.fighterId);
        break;
      case 'nuke_barrage':
        grenadeNukeBarrage(this.painter, x, y);
        break;
      // ---------------------------------------------------------- shadow scythe
      case 'soul_reap':
        scytheSoulReap(this.painter, x, y, dir, ev.fighterId);
        break;
      case 'soul_reap_heal':
        scytheSoulHeal(this.painter, x, y);
        break;
      case 'death_spiral':
        scytheDeathSpiral(this.painter, x, y, ev.fighterId);
        break;
      case 'death_spiral_tick':
        scytheDeathSpiralTick(this.painter, x, y);
        break;
      // ------------------------------------------------------------ rocket fist
      case 'rocket_uppercut':
        this.rocketUppercut(x, y, dir, ev.fighterId);
        break;
      case 'giga_charge':
        this.rocketGigaCharge(x, y, dir, ev.fighterId);
        break;
      case 'giga_piledriver':
        this.rocketGigaPiledriver(x, y);
        break;
      case 'rocket_boost':
        this.rocketBoost(x, y, dir, ev.fighterId);
        break;
      // ------------------------------------------------------------------ tesla
      case 'arc_tether':
        this.teslaArcTether(x, y, ev.fighterId);
        break;
      case 'arc_tether_tick':
        this.teslaArcTetherTick(x, y);
        break;
      case 'thunder_cage_charge':
        this.teslaThunderCageCharge(x, y);
        break;
      case 'thunder_cage':
        this.teslaThunderCage(x, y);
        break;
      case 'tesla_arc':
        this.teslaNormalArc(x, y, dir, ev.fighterId, ev.intensity);
        break;
      // ---------------------------------------------------------------- chakram
      case 'ricochet_toss':
        this.chakramRicochetToss(x, y, dir, ev.fighterId);
        break;
      case 'blade_vortex':
        this.chakramBladeVortex(x, y);
        break;
      case 'blade_vortex_tick':
        this.chakramBladeVortexTick(x, y);
        break;
      // ------------------------------------------------------------------ frost
      case 'glacial_wall':
        this.frostGlacialWall(x, y);
        break;
      case 'glacial_wall_shatter':
        glacialWallShatter(this.painter, x, y);
        break;
      case 'blizzard_charge':
        this.frostBlizzardCharge(x, y);
        break;
      case 'blizzard_nova':
        this.frostBlizzardNova(x, y);
        break;
      // ----------------------------------------------------------------- gravity
      case 'gravity_well':
        this.gravityWell(x, y, ev.intensity);
        break;
      case 'gravity_well_burst':
        this.gravityWellBurst(x, y, ev.intensity);
        break;
      case 'orbital_lock':
        this.gravityOrbitalLock(x, y);
        break;
      case 'orbital_strike':
        this.gravityOrbitalStrike(x, y);
        break;
      case 'rail_beam':
        this.gravityRailBeam(x, y, dir, ev.fighterId);
        break;
      default:
        break;
    }
  }

  /** Parry landed: one counter ring plus a short fracture hex. */
  handleParryHit(worldX: number, worldY: number): void {
    if (this.layer === null) {
      return;
    }
    this.services.burst(worldX, worldY, 1.2, 0xffffff, 0x00e5ff, false);
    this.spawnShape(
      SHAPE_HEX,
      worldX,
      worldY,
      116,
      0xffffff,
      0.24,
      0.4,
      1.3,
      0,
      1.4,
      1,
      0,
    );
    this.services.ring(worldX, worldY, 1.6, 0x80ffff, 0.26, 0.2, 0.9);
    this.host().playSfx('parry_clang', 90, 1.05);
  }

  // =========================================================== knight sword

  private knightParryDash(
    x: number,
    y: number,
    dir: 1 | -1,
    fighterId: number,
  ): void {
    const owner = this.pose(fighterId);
    const ox = owner === null ? x - dir * 0.3 : owner.x;
    const oy = owner === null ? y : owner.y;
    paintSheet(
      this.services,
      'parry_dash_sheet',
      ox,
      oy,
      152,
      dir > 0 ? 0 : Math.PI,
      0x80ffff,
      0,
      fighterId,
      dir * 0.3,
      0.1,
      true,
    );
    this.services.ring(ox, oy, 1.2, 0x00e5ff, 0.26, 0.2, 0.95);
    this.services.host.triggerAfterimage(fighterId);
    this.host().playSfx('swing_laser_sword', 70, 0.8, 1.25);
  }

  private knightParryDashHit(
    x: number,
    y: number,
    dir: 1 | -1,
    fighterId: number,
  ): void {
    paintSheet(
      this.services,
      'parry_dash_sheet',
      x,
      y,
      166,
      dir > 0 ? 0 : Math.PI,
      0x80ffff,
      0,
      fighterId,
      dir * 0.35,
      0.12,
      true,
    );
    this.services.ring(x, y, 1.3, 0x00e5ff, 0.3, 0.16, 0.95);
    this.services.host.triggerAfterimage(fighterId);
  }

  private knightBladeStorm(x: number, y: number, fighterId: number): void {
    paintUltSheet(this.services, 'blade_storm_sheet', x, y, 260, 0, 0x80ffff);
    this.services.ring(x, y, 2.6, 0x00e5ff, 0.36, 0.14, 0.95);
    this.services.host.triggerWeaponSpin(fighterId, 0.9);
    this.services.punch(1, -0.3, 8, 0.015);
  }

  private knightBladeStormTick(x: number, y: number): void {
    const rot = (this.elapsedSec * 14) % (Math.PI * 2);
    paintSheet(this.services, 'blade_storm_sheet', x, y, 132, rot, 0x80ffff, 0, 0, 0, 0, true);
    this.services.ring(x, y, 1.2, 0x80ffff, 0.22, 0.18, 0.85);
  }

  // ============================================================= war hammer

  private hammerSeismicSlam(x: number, y: number): void {
    paintSheet(this.services, 'seismic_crack_sheet', x, 1.22, 176, 0, 0xffab40);
    paintSheet(this.services, 'hit_spark_sheet', x, y, 64, 0, 0xffd54f);
    this.services.punch(0, -1, 14, 0.032);
  }

  private hammerMeteorCharge(x: number, y: number, fighterId: number): void {
    paintSheet(this.services, 'hit_spark_sheet', x, y, 58, 0, 0xffab40);
    this.services.ring(x, y, 1.3, 0xff5252, 0.3, 0.7, 0.85);
    this.services.host.triggerWeaponScalePunch(fighterId, 1.2, 0.2);
  }

  private hammerMeteorSmash(x: number, y: number): void {
    paintUltSheet(this.services, 'meteor_impact_sheet', x, y, 272, 0, 0xffab40);
    paintSheet(this.services, 'seismic_crack_sheet', x, 1.22, 186, 0, 0xff9100);
    this.services.punch(0, -1, 18, 0.045);
  }

  // =============================================================== long spear

  private spearPiercingLunge(
    x: number,
    y: number,
    dir: 1 | -1,
    fighterId: number,
  ): void {
    const owner = this.pose(fighterId);
    const ox = owner === null ? x - dir * 0.5 : owner.x;
    const oy = owner === null ? y : owner.y;
    paintSheet(
      this.services,
      'piercing_lunge_sheet',
      ox,
      oy,
      158,
      dir > 0 ? 0 : Math.PI,
      0xffffff,
      150,
      fighterId,
      dir * 0.55,
      0.04,
      true,
    );
    this.services.ring(ox, oy, 1.2, 0x80ffff, 0.24, 0.2, 0.9);
    this.services.punch(dir, 0, 7, 0.012);
  }

  private spearRiftCharge(
    x: number,
    y: number,
    dir: 1 | -1,
    fighterId: number,
  ): void {
    const owner = this.pose(fighterId);
    const ox = owner === null ? x : owner.x + dir * 0.46;
    const oy = owner === null ? y : owner.y;
    paintSheet(this.services, 'rift_impaler_sheet', ox, oy, 124, dir > 0 ? 0 : Math.PI, 0xb388ff);
    this.services.ring(ox, oy, 1.2, 0x80ffff, 0.22, 0.4, 0.9);
  }

  private spearRiftImpaler(x: number, y: number, dir: 1 | -1): void {
    paintUltSheet(
      this.services,
      'rift_impaler_sheet',
      x,
      y,
      252,
      dir > 0 ? 0 : Math.PI,
      0x80ffff,
    );
    this.spawnBeam(1, x - dir * 2.6, y, x + dir * 3.2, y, 18, 0x80ffff, 0.32);
    this.services.punch(dir, 0, 12, 0.02);
  }

  // ============================================================== laser sword

  private laserPlasmaWave(
    x: number,
    y: number,
    dir: 1 | -1,
    fighterId: number,
  ): void {
    const owner = this.pose(fighterId);
    const ox = owner === null ? x : owner.x;
    const oy = owner === null ? y : owner.y;
    paintSheet(
      this.services,
      'plasma_wave_sheet',
      ox + dir * 0.5,
      oy,
      148,
      dir > 0 ? 0 : Math.PI,
      0x80ffff,
      0,
      0,
      0,
      0,
      true,
    );
    this.services.ring(ox + dir * 0.5, oy, 1.2, 0x80ffff, 0.24, 0.2, 0.9);
    this.host().playSfx('swing_laser_sword', 70, 1.1, 0.9);
  }

  private laserHyperCharge(x: number, y: number, _dir: 1 | -1): void {
    paintSheet(this.services, 'hyper_beam_burst_sheet', x, y, 128, 0, 0xea80fc, 0, 0, 0, 0, true);
    this.services.ring(x, y, 1.1, 0x00e5ff, 0.24, 0.6, 0.9);
    this.host().playSfx('ui_click', 80, 0.8, 0.7);
  }

  private laserHyperBeam(x: number, y: number, dir: 1 | -1): void {
    paintUltSheet(
      this.services,
      'hyper_beam_burst_sheet',
      x,
      y,
      250,
      dir > 0 ? 0 : Math.PI,
      0xea80fc,
    );
    this.spawnBeam(1, x, y, x + dir * 12, y, 24, 0xea80fc, 0.38);
    this.services.punch(dir, 0, 15, 0.035);
    this.host().playSfx('hit', 60, 1.4, 0.6);
  }

  // ============================================================ rocket gauntlet

  private rocketUppercut(
    x: number,
    y: number,
    dir: 1 | -1,
    fighterId: number,
  ): void {
    paintSheet(
      this.services,
      'rocket_uppercut_sheet',
      x,
      y + 0.4,
      168,
      0,
      0xff7043,
      0,
      fighterId,
      dir * 0.2,
      0.42,
      false,
    );
    this.services.ring(x, y + 0.3, 1.3, 0xff7043, 0.28, 0.12, 1);
    this.services.host.triggerWeaponScalePunch(fighterId, 1.26, 0.15);
    this.services.punch(dir, -1, 10, 0.02);
  }

  private rocketGigaCharge(
    x: number,
    y: number,
    dir: 1 | -1,
    fighterId: number,
  ): void {
    this.services.host.triggerWeaponSpin(fighterId, 0.4);
    paintSheet(
      this.services,
      'giga_piledriver_sheet',
      x,
      y,
      130,
      0,
      0xff7043,
      0,
      fighterId,
      -dir * 0.25,
      0.1,
      false,
    );
    this.services.ring(x, y, 1.4, 0xff7043, 0.3, 0.6, 0.9);
    this.host().playSfx('swing_rocket_gauntlet', 70, 1.2, 0.8);
  }

  private rocketGigaPiledriver(x: number, y: number): void {
    paintUltSheet(this.services, 'giga_piledriver_sheet', x, y, 258, 0, 0xff7043);
    paintSheet(this.services, 'seismic_crack_sheet', x, 1.22, 186, 0, 0xff9100);
    this.services.punch(0, -1, 17, 0.045);
    this.host().playSfx('hit', 40, 1.4, 0.62);
  }

  private rocketBoost(
    x: number,
    y: number,
    dir: 1 | -1,
    fighterId: number,
  ): void {
    paintSheet(
      this.services,
      'smoke_poof_sheet',
      x - dir * 0.2,
      y - 0.2,
      70,
      0,
      0xff9100,
      0,
      fighterId,
      -dir * 0.2,
      -0.3,
      false,
    );
    this.services.host.triggerWeaponScalePunch(fighterId, 1.1, 0.1);
  }

  // ==================================================================== tesla

  private teslaArcTether(x: number, y: number, fighterId: number): void {
    this.tetherOwnerId = fighterId;
    this.tetherSec = 1.2;
    this.tetherX = x;
    this.tetherY = y;
    this.tetherArc = this.spawnArc(x, y, x, y, 0xfff176, 4, 9, 26, 1.2, 1);
    paintSheet(this.services, 'arc_tether_sheet', x, y, 156, 0, 0x80ffff, 0, 0, 0, 0, true);
    this.services.ring(x, y, 1.1, 0xfff176, 0.24, 0.2, 0.85);
    this.host().playSfx('swing_tesla_staff', 60, 1.2, 0.85);
  }

  private teslaArcTetherTick(x: number, y: number): void {
    this.tetherX = x;
    this.tetherY = y;
    if (this.tetherSec < 0.35) {
      this.tetherSec = 0.35;
    }
    paintSheet(
      this.services,
      'arc_tether_sheet',
      x,
      y,
      92,
      (this.elapsedSec * 2) % (Math.PI * 2),
      0x80ffff,
      0,
      0,
      0,
      0,
      true,
    );
  }

  private teslaNormalArc(
    x: number,
    y: number,
    dir: 1 | -1,
    fighterId: number,
    intensity: number,
  ): void {
    const owner = this.pose(fighterId);
    const ox = owner === null ? x - dir * 1.2 : owner.x;
    const oy = owner === null ? y : owner.y;
    const arc = this.spawnArc(ox, oy, x, y, 0xfff176, 4, 8, 18, 0.18, 2);
    if (arc !== null) {
      arc.segments = 8;
      arc.ampPx = 12 + intensity * 5;
    }
    paintSheet(this.services, 'hit_spark_sheet', x, y, 52 + intensity * 10, 0, 0xfff176, 0, 0, 0, 0, true);
  }

  private teslaThunderCageCharge(x: number, y: number): void {
    paintSheet(this.services, 'thunder_cage_sheet', x, y, 138, 0, 0xfff176, 0, 0, 0, 0, true);
    this.spawnArc(x - 1.6, y, x - 1.6, 1.2, 0xfff176, 3, 7, 16, 0.36, 4);
    this.host().playSfx('ui_click', 90, 0.9, 0.6);
  }

  private teslaThunderCage(x: number, y: number): void {
    paintUltSheet(this.services, 'thunder_cage_sheet', x, y, 262, 0, 0xfff176);
    paintSheet(this.services, 'lightning_sheet', x, y, 178, 0, 0xffffff, 0, 0, 0, 0, true);
    this.services.punch(0, -1, 13, 0.03);
  }

  // ================================================================= chakram

  private chakramRicochetToss(
    x: number,
    y: number,
    dir: 1 | -1,
    fighterId: number,
  ): void {
    paintSheet(
      this.services,
      'chakram_spin_sheet',
      x + dir * 0.5,
      y,
      112,
      this.elapsedSec * 14,
      0x26e0c8,
      0,
      0,
      0,
      0,
      true,
    );
    this.services.ring(x + dir * 0.5, y, 1.0, 0x26e0c8, 0.22, 0.18, 1);
    this.host().playSfx('swing_storm_chakram', 60, 1.1, 1.1);
    this.services.host.triggerWeaponScalePunch(fighterId, 1.1, 0.1);
  }

  private chakramBladeVortex(x: number, y: number): void {
    paintUltSheet(
      this.services,
      'blade_vortex_sheet',
      x,
      y,
      260,
      this.elapsedSec * 5,
      0x26e0c8,
    );
    this.services.ring(x, y, 2.6, 0x26e0c8, 0.44, 0.12, 1);
    this.services.punch(0, -1, 8, 0.015);
  }

  private chakramBladeVortexTick(x: number, y: number): void {
    const rot = (this.elapsedSec * 16) % (Math.PI * 2);
    paintSheet(this.services, 'blade_vortex_sheet', x, y, 132, rot, 0x80ffea, 0, 0, 0, 0, true);
    this.services.ring(x, y, 1.2, 0x80ffea, 0.22, 0.16, 0.85);
  }

  // =================================================================== frost

  private frostGlacialWall(x: number, y: number): void {
    paintSheet(this.services, 'frost_nova_sheet', x, y, 158, 0, 0x81d4fa);
    this.services.ring(x, y, 1.3, 0xa5e7ff, 0.34, 0.3, 0.95);
    this.host().playSfx('hit', 90, 0.9, 1.45);
  }

  private frostBlizzardCharge(x: number, y: number): void {
    paintSheet(this.services, 'blizzard_nova_sheet', x, y, 140, 0, 0xa5e7ff);
    this.services.ring(x, y, 1.4, 0x81d4fa, 0.34, 0.6, 0.9);
  }

  private frostBlizzardNova(x: number, y: number): void {
    paintUltSheet(
      this.services,
      'blizzard_nova_sheet',
      x,
      y,
      266,
      this.elapsedSec,
      0xa5e7ff,
    );
    this.services.ring(x, y, 2.8, 0x81d4fa, 0.46, 0.12, 1);
    this.services.punch(0, -1, 10, 0.02);
  }

  // ================================================================= gravity

  private gravityWell(x: number, y: number, intensity: number): void {
    paintSheet(this.services, 'gravity_well_sheet', x, y, 168, 0, 0xea80fc);
    this.services.ring(x, y, intensity < 1.2 ? 1.2 : intensity, 0x9c6ade, 0.3, 0.2, 1);
  }

  private gravityWellBurst(x: number, y: number, intensity: number): void {
    paintSheet(this.services, 'gravity_well_sheet', x, y, 184, 0, 0xea80fc);
    this.services.ring(
      x,
      y,
      intensity < 1.8 ? 1.8 : intensity,
      0x9c6ade,
      0.4,
      0.1,
      1,
    );
    this.services.punch(0, -1, 9, 0.02);
  }

  private gravityOrbitalLock(x: number, _y: number): void {
    paintSheet(this.services, 'orbital_strike_sheet', x, 1.2, 132, 0, 0xea80fc);
    this.services.ring(x, 1.2, 1.2, 0xff5252, 0.28, 0.85, 0.9);
    this.host().playSfx('ui_click', 100, 0.8, 0.6);
  }

  private gravityOrbitalStrike(x: number, _y: number): void {
    paintUltSheet(this.services, 'orbital_strike_sheet', x, 1.2, 270, 0, 0xea80fc);
    this.spawnBeam(2, x, 8, x, 1.2, 74, 0x9c6ade, 0.45);
    this.services.punch(0, -1, 16, 0.04);
    this.host().playSfx('hit', 50, 1.5, 0.55);
  }

  private gravityRailBeam(
    x: number,
    y: number,
    dir: 1 | -1,
    fighterId: number,
  ): void {
    const owner = this.pose(fighterId);
    const ox = owner === null ? x : owner.x;
    const oy = owner === null ? y : owner.y;
    this.spawnBeam(1, ox, oy, ox + dir * 14, oy, 14, 0xea80fc, 0.22);
    paintSheet(this.services, 'hit_spark_sheet', ox + dir * 0.6, oy, 54, 0, 0xea80fc, 0, 0, 0, 0, true);
    this.services.host.triggerWeaponScalePunch(fighterId, 1.26, 0.16);
    this.services.punch(-dir, 0, 11, 0.02);
  }
}
