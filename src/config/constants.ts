export const PIXELS_PER_METER = 40;
export const FIXED_DT = 1000 / 60; // 16.6666667 ms
export const FIXED_DT_SEC = FIXED_DT / 1000;
export const MAX_FRAME_DELTA_MS = 100;
export const VELOCITY_ITERATIONS = 8;
export const POSITION_ITERATIONS = 3;

// Touch drag-aim used to snap onto the nearest enemy inside this cone; the
// helper is still exported for tests and future online touch controls.
export const AIM_ASSIST_MAX_RAD = (12 * Math.PI) / 180;

export const GRAVITY_Y = -10; // Y-up meters/s^2

export const ARENA_WIDTH_M = 42; // 1680 px (x in [0, 42])
export const ARENA_HEIGHT_M = 18; // 720 px (y in [0, 18])
export const WALL_THICKNESS_M = 1.0;

// Static arena bounds (interior playable space: x in [1.0, 41.0], y in [1.0, 17.0])
export const ARENA_FLOOR_Y_M = 1.0;
export const ARENA_CEILING_Y_M = 17.0;
export const ARENA_LEFT_WALL_X_M = 1.0;
export const ARENA_RIGHT_WALL_X_M = 41.0;
export const OUTER_WALL_EXTENT_M = 4.0;
export const MAX_BODY_SPEED_MPS = 24;
export const GROUND_CONTACT_MIN_NORMAL_Y = 0.25;

export interface StaticPlatformDef {
  readonly id: 'left' | 'right';
  readonly centerX: number;
  readonly centerY: number;
  readonly width: number;
  readonly height: number;
}

export const ARENA_PLATFORMS: readonly StaticPlatformDef[] = [
  { id: 'left', centerX: 10.5, centerY: 4.05, width: 6.0, height: 0.5 },
  { id: 'right', centerX: 31.5, centerY: 4.05, width: 6.0, height: 0.5 },
] as const;

// Duel spawn marks: P1 holds the cyan side, P2 the green side.
export const PLAYER_SPAWN_X_M = 5.0;
export const PLAYER2_SPAWN_X_M = 49.0;
export const PLAYER_SPAWN_Y_M = 2.6;

// Sandbox (physics QA) still needs ragdolls to hit. Duel mode always uses 2.
export const MAX_ACTIVE_RAGDOLLS = 10;
export const DEFAULT_DUMMY_COUNT = 3;
export const DUMMY_SPAWN_XS_M = [18.0, 22.0, 26.0] as const;
export const DUMMY_SPAWN_Y_M = 2.6;

export const COLLISION_CATEGORY = {
  WORLD: 0x0001,
  PLAYER: 0x0002,
  WEAPON: 0x0008,
} as const;

export const COLLISION_MASK = {
  WORLD: COLLISION_CATEGORY.PLAYER,
  PLAYER:
    COLLISION_CATEGORY.WORLD |
    COLLISION_CATEGORY.PLAYER |
    COLLISION_CATEGORY.WEAPON,
  WEAPON: COLLISION_CATEGORY.PLAYER | COLLISION_CATEGORY.WEAPON,
} as const;

// Ragdoll dimensions (meters) & masses (kg)
export const TORSO_WIDTH_M = 0.75;
export const TORSO_HEIGHT_M = 1.0;
export const TORSO_MASS_KG = 3.0;

export const HEAD_RADIUS_M = 0.3;
export const HEAD_MASS_KG = 1.0;

export const ARM_WIDTH_M = 0.24;
export const ARM_HEIGHT_M = 0.72;
export const ARM_MASS_KG = 0.8;

export const LEG_WIDTH_M = 0.28;
export const LEG_HEIGHT_M = 0.84;
export const LEG_MASS_KG = 1.0;

export const WEAPON_WIDTH_M = 0.18;
export const WEAPON_HEIGHT_M = 1.15;
export const WEAPON_MASS_KG = 0.65;

// Joint limits (radians) & motor torques
export const NECK_LIMIT_RAD = Math.PI / 4; // +/- 45 deg
export const NECK_MOTOR_TORQUE = 18;

export const SHOULDER_LIMIT_RAD = (3 * Math.PI) / 4; // +/- 135 deg
export const LEFT_ARM_MOTOR_TORQUE = 8;
export const RIGHT_ARM_IDLE_TORQUE = 40;
export const RIGHT_ARM_AIM_TORQUE = 68;
export const AIM_SMOOTHING_RATE = 24;
export const AUTO_AIM_WOBBLE_PRIMARY_RAD = 0.17;
export const AUTO_AIM_WOBBLE_SECONDARY_RAD = 0.08;
export const AUTO_AIM_SMOOTHING_MULT = 0.58;
export const WEAPON_PD_KP = 14;
export const WEAPON_PD_KD = 0.22;
export const WEAPON_MAX_MOTOR_SPEED = 22;

export const HIP_LIMIT_RAD = Math.PI / 2; // +/- 90 deg
export const BASE_LEG_MOTOR_TORQUE = 50;

// Balance, auto-standup & cheat-stiffness
export const AUTO_STANDUP_ANGLE_RAD = (30 * Math.PI) / 180; // 30 deg
export const AUTO_STANDUP_TORQUE_MULT = 1.6;
export const CHEAT_STIFFNESS_DURATION_SEC = 0.1;
export const CHEAT_STIFFNESS_TORQUE_MULT = 1.3;

export const PLAYER_MOVE_SPEED_MPS = 10.0;
export const PLAYER_MOVE_IMPULSE = 4.2;
export const PLAYER_JUMP_IMPULSE = 88;
export const JUMP_COOLDOWN_SEC = 0.15;

// Weapon & Hit-Stop
export const HIT_STOP_DURATION_MS = 70;
export const CRIT_HIT_STOP_DURATION_MS = 105;
export const CRIT_IMPACT_SPEED_MPS = 8.0;
export const CRIT_WAR_HAMMER_SPEED_MPS = 6.5;
export const CRIT_DAMAGE_MULTIPLIER = 1.35;
export const HIT_COOLDOWN_SEC = 0.14;
export const MIN_WEAPON_IMPACT_SPEED = 2.0;
export const WEAPON_KNOCKBACK_IMPULSE = 14;
export const MAX_IMPACT_EVENTS_PER_STEP = 16;

// Weight-tiered hit-stop: light taps barely pause, hammer/skill impacts slam.
export const HIT_STOP_LIGHT_MS = 35;
export const HIT_STOP_NORMAL_MS = 55;
export const HIT_STOP_HEAVY_MS = 85;
export const HIT_STOP_SKILL_MS = 110;
export const HIT_STOP_WALL_SLAM_MS = 90;

// Wall-slam / floor-bounce: a launched duelist that hits the arena hard after
// taking a blow takes chip damage and bounces.
export const SLAM_WINDOW_SEC = 0.7;
export const SLAM_COOLDOWN_SEC = 0.5;
export const SLAM_MIN_SPEED_MPS = 8.5;
export const SLAM_BONUS_DAMAGE_MAX = 9;
export const SLAM_BOUNCE_MULT = 0.42;
export const SLAM_TORQUE_IMPULSE = 0.9;

// Round-winner cushion: slow motion so the finishing blow reads clearly.
export const KO_SLOW_MO_DURATION_SEC = 0.4;
export const KO_SLOW_MO_SCALE = 0.3;

// Pre-match loadout: three picked weapons per duelist.
export const LOADOUT_SLOTS = 3;

// Ultimate meter: fills from damage dealt/taken and passively over time.
export const ULTIMATE_MAX = 100;
export const ULTIMATE_PASSIVE_PER_SEC = 3.0;
export const ULTIMATE_GAIN_DEALT = 1.15;
export const ULTIMATE_GAIN_TAKEN = 0.85;
export const ULTIMATE_BLADE_STORM_SEC = 0.65;
export const ULTIMATE_BLADE_STORM_TICK_SEC = 0.11;
export const ULTIMATE_METEOR_DELAY_SEC = 0.42;
export const ULTIMATE_HYPER_BEAM_DELAY_SEC = 0.25;

// Pooled projectile tuning (skills + grenades).
export const GRENADE_PROJECTILE_SPEED_MPS = 22.0;
export const GRENADE_PROJECTILE_RADIUS_M = 0.34;
export const GRENADE_PROJECTILE_LIFE_SEC = 1.5;
export const GRENADE_PROJECTILE_IMPULSE = 18.0;
export const GRENADE_BLAST_RADIUS_M = 1.9;
export const GRENADE_BLAST_DAMAGE_MULT = 0.85;

export const MINI_GRENADE_SPEED_MPS = 17.0;
export const MINI_GRENADE_LIFE_SEC = 1.2;
export const MINI_GRENADE_BLAST_RADIUS_M = 1.45;
export const MINI_GRENADE_DAMAGE_MULT = 0.6;

export const PLASMA_WAVE_SPEED_MPS = 19.0;
export const PLASMA_WAVE_RADIUS_M = 0.55;
export const PLASMA_WAVE_LIFE_SEC = 0.8;
export const PLASMA_WAVE_IMPULSE = 16.0;

export const SPEAR_LUNGE_SPEED_MPS = 30.0;
export const SPEAR_LUNGE_RADIUS_M = 0.28;
export const SPEAR_LUNGE_LIFE_SEC = 0.42;
export const SPEAR_LUNGE_IMPULSE = 30.0;


// A swing that starts already touching a fighter keeps re-sampling the
// overlap for this long, so a blade stuck inside the rival still connects
// instead of only registering the first begin-contact event.
export const SWING_CONTACT_WINDOW_SEC = 0.22;
export const SWING_CONTACT_MIN_DAMAGE_MULT = 0.4;
export const SWING_CONTACT_KNOCKBACK_MULT = 0.4;

// PvP duels use a short hit i-frame (the per-target weapon cooldown already
// prevents machine-gun hits) so traded blows stay responsive.
export const PVP_HIT_INVULN_SEC = 0.14;

// Week 4: VFX, Object Pooling & Physics LOD (PEGI 12, zero red blood)
export const MAX_VFX_PARTICLES = 300;
export const MAX_DEBRIS_ITEMS = 48;
export const MAX_DAMAGE_POPUPS = 48;
export const OFFSCREEN_RECYCLE_MARGIN_PX = 100;
export const ARMOR_SHARD_COLORS: readonly number[] = [
  0xb0bec5, 0xffab40, 0xce93d8, 0xffe0b2,
] as const;

// Colorblind-safe duel palettes. P1 is Cyan/Gold, P2 is Green/Amber by
// default; the alternate modes re-hue both fighters so the two sides stay
// separable under the most common color-vision deficiencies.
export const PALETTE = {
  ARENA_BG: 0x1e2430,
  ARENA_SURFACE: 0x2b3344,
  ARENA_BORDER: 0x45526b,
  PLAYER_PRIMARY: 0x00e5ff,
  PLAYER_ACCENT: 0xffd54f,
  PLAYER_OUTLINE: 0xffffff,
  PLAYER2_PRIMARY: 0x76ff03,
  PLAYER2_ACCENT: 0xffd54f,
  PLAYER2_OUTLINE: 0xffffff,
  WEAPON_COLOR: 0xffd54f,
  SPARK_COLOR: 0xfff176,
  SMOKE_COLOR: 0xeceff1,
  DANGER: 0xff8a65,
} as const;

export type ColorblindMode = 'default' | 'deuteranopia' | 'tritanopia';

export interface FighterColorSet {
  readonly primary: number;
  readonly accent: number;
  readonly outline: number;
}

export const FIGHTER_COLOR_SETS: Readonly<
  Record<ColorblindMode, { readonly p1: FighterColorSet; readonly p2: FighterColorSet }>
> = {
  default: {
    p1: {
      primary: PALETTE.PLAYER_PRIMARY,
      accent: PALETTE.PLAYER_ACCENT,
      outline: PALETTE.PLAYER_OUTLINE,
    },
    p2: {
      primary: PALETTE.PLAYER2_PRIMARY,
      accent: PALETTE.PLAYER2_ACCENT,
      outline: PALETTE.PLAYER2_OUTLINE,
    },
  },
  // Red-green: P1 blue, P2 amber.
  deuteranopia: {
    p1: { primary: 0x1e88e5, accent: 0xffd54f, outline: 0xffffff },
    p2: { primary: 0xffb300, accent: 0xffffff, outline: 0xffffff },
  },
  // Blue-yellow: P1 cyan, P2 red.
  tritanopia: {
    p1: { primary: 0x00e5ff, accent: 0xffffff, outline: 0xffffff },
    p2: { primary: 0xff5252, accent: 0xffeb3b, outline: 0xffffff },
  },
};

export function resolveFighterColors(
  mode: ColorblindMode,
  side: 1 | 2,
): FighterColorSet {
  const set = FIGHTER_COLOR_SETS[mode] ?? FIGHTER_COLOR_SETS.default;
  return side === 2 ? set.p2 : set.p1;
}

/**
 * A body must be moving at least this fast to pop a barrel by touch. Walking
 * (self-propelled) never reaches it: only knockback, a fall or a weapon swing
 * (which is always a trigger) does.
 */
export const BARREL_TRIGGER_IMPACT_SPEED = 6.5;
/** Weapon contacts always detonate a barrel, no matter how slow the follow-through. */
export const BARREL_WEAPON_TRIGGER_SPEED = 999;

export const PLAYER_MAX_HP = 100;
export const PLAYER_INVULN_DURATION_SEC = 0.45;

// Best-of-3 duel pacing.
export const DUEL_WINS_NEEDED = 2;
export const DUEL_ROUND_END_SEC = 1.6;
export const DUEL_COUNTDOWN_SEC = 3.0;

// Week 3: Arena Hazards (duel arenas always include them)
export interface HazardBoxDef {
  readonly centerX: number;
  readonly centerY: number;
  readonly width: number;
  readonly height: number;
}

export interface IdentifiedHazardBoxDef extends HazardBoxDef {
  readonly id: 'left' | 'right';
}

export const SPIKE_PIT_DEF: HazardBoxDef = {
  centerX: 21.0,
  centerY: 1.25,
  width: 4.2,
  height: 0.5,
};

export const BOUNCE_PAD_DEFS: readonly IdentifiedHazardBoxDef[] = [
  { id: 'left', centerX: 16.8, centerY: 1.18, width: 1.6, height: 0.36 },
  { id: 'right', centerX: 25.2, centerY: 1.18, width: 1.6, height: 0.36 },
] as const;

export const BOUNCE_PAD_LAUNCH_VY_MPS = 14.0;
export const BOUNCE_PAD_COOLDOWN_SEC = 0.25;

export const EXPLOSIVE_BARREL_DEFS: readonly IdentifiedHazardBoxDef[] = [
  { id: 'left', centerX: 13.2, centerY: 1.45, width: 0.72, height: 0.9 },
  { id: 'right', centerX: 28.8, centerY: 1.45, width: 0.72, height: 0.9 },
] as const;

export const BARREL_BLAST_RADIUS_M = 5.0;
export const BARREL_BLAST_DAMAGE = 45;
export const BARREL_BLAST_IMPULSE = 36;
export const BARREL_HIT_STOP_MS = 60;

// Week 3: Weapons & Hazard Palettes (PEGI 12, colorblind-safe, zero red blood)
export type WeaponId =
  | 'knight_sword'
  | 'war_hammer'
  | 'long_spear'
  | 'frying_pan'
  | 'laser_sword'
  | 'grenade_launcher'
  | 'shadow_scythe'
  | 'rocket_gauntlet'
  | 'tesla_staff'
  | 'storm_chakram'
  | 'frost_scepter'
  | 'gravity_railgun';

export const WEAPON_PALETTE = {
  KNIGHT_SWORD_COLOR: 0xffd54f,
  KNIGHT_SWORD_ACCENT: 0xffffff,
  WAR_HAMMER_COLOR: 0xffab40,
  WAR_HAMMER_ACCENT: 0xffe0b2,
  LONG_SPEAR_COLOR: 0x80deea,
  LONG_SPEAR_ACCENT: 0xffffff,
  FRYING_PAN_COLOR: 0xcfd8dc,
  FRYING_PAN_ACCENT: 0xff8a65,
  LASER_SWORD_COLOR: 0x7c4dff,
  LASER_SWORD_ACCENT: 0xe1bee7,
  GRENADE_LAUNCHER_COLOR: 0x78909c,
  GRENADE_LAUNCHER_ACCENT: 0xffb300,
  SHADOW_SCYTHE_COLOR: 0xb388ff,
  SHADOW_SCYTHE_ACCENT: 0xff6ad5,
  ROCKET_GAUNTLET_COLOR: 0xff7043,
  ROCKET_GAUNTLET_ACCENT: 0xffd54f,
  TESLA_STAFF_COLOR: 0xffee58,
  TESLA_STAFF_ACCENT: 0x80ffff,
  STORM_CHAKRAM_COLOR: 0x26e0c8,
  STORM_CHAKRAM_ACCENT: 0xe0f7fa,
  FROST_SCEPTER_COLOR: 0x81d4fa,
  FROST_SCEPTER_ACCENT: 0xe1f5fe,
  GRAVITY_RAILGUN_COLOR: 0x9c6ade,
  GRAVITY_RAILGUN_ACCENT: 0xea80fc,
} as const;

export const HAZARD_PALETTE = {
  SPIKE_PIT_BASE: 0x37474f,
  SPIKE_PIT_STEEL: 0x90a4ae,
  SPIKE_PIT_CAUTION: 0xffb300,
  BOUNCE_PAD_PRIMARY: 0x00bcd4,
  BOUNCE_PAD_ACCENT: 0xe0f7fa,
  BARREL_PRIMARY: 0xff9800,
  BARREL_ACCENT: 0x6a1b9a,
  BARREL_OUTLINE: 0xffe0b2,
} as const;

// Pooled projectiles (shared capacity for grenades + weapon skills).
export const MAX_ACTIVE_PROJECTILES = 32;
