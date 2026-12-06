export const PIXELS_PER_METER = 40;
export const FIXED_DT = 1000 / 60; // 16.6666667 ms
export const FIXED_DT_SEC = FIXED_DT / 1000;
export const MAX_FRAME_DELTA_MS = 100;
export const VELOCITY_ITERATIONS = 8;
export const POSITION_ITERATIONS = 3;

// Week 6 mobile touch: drag-aim snaps onto the nearest enemy inside this cone.
export const AIM_ASSIST_MAX_RAD = (12 * Math.PI) / 180;

export const GRAVITY_Y = -10; // Y-up meters/s^2

export const ARENA_WIDTH_M = 30;   // 1200 px (x in [0, 30])
export const ARENA_HEIGHT_M = 16;  // 640 px (y in [0, 16])
export const WALL_THICKNESS_M = 1.0;

// Static arena bounds (interior playable space: x in [1.0, 29.0], y in [1.0, 15.0])
export const ARENA_FLOOR_Y_M = 1.0;
export const ARENA_CEILING_Y_M = 15.0;
export const ARENA_LEFT_WALL_X_M = 1.0;
export const ARENA_RIGHT_WALL_X_M = 29.0;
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
  { id: 'left', centerX: 7.5, centerY: 4.05, width: 6.0, height: 0.5 },
  { id: 'right', centerX: 22.5, centerY: 4.05, width: 6.0, height: 0.5 },
] as const;

export const MAX_ACTIVE_RAGDOLLS = 10;
export const DEFAULT_DUMMY_COUNT = 3;
export const STRESS_DUMMY_COUNT = MAX_ACTIVE_RAGDOLLS - 1;

export const PLAYER_SPAWN_X_M = 4.0;
export const PLAYER_SPAWN_Y_M = 2.6;
export const PLAYER2_COOP_SPAWN_X_M = 2.0;
export const PLAYER2_VERSUS_SPAWN_X_M = 26.0;
export const PLAYER2_SPAWN_Y_M = 2.6;
export const DUMMY_SPAWN_XS_M = [18.0, 22.0, 26.0] as const;
export const DUMMY_SPAWN_Y_M = 2.6;

export const STRESS_DUMMY_SPAWNS: readonly { readonly x: number; readonly y: number }[] = [
  { x: 10.5, y: 2.6 },
  { x: 13.0, y: 2.6 },
  { x: 15.5, y: 2.6 },
  { x: 18.0, y: 2.6 },
  { x: 20.5, y: 2.6 },
  { x: 23.0, y: 2.6 },
  { x: 25.5, y: 2.6 },
  { x: 7.5, y: 5.9 },
  { x: 22.5, y: 5.9 },
] as const;

export const COLLISION_CATEGORY = {
  WORLD: 0x0001,
  PLAYER: 0x0002,
  ENEMY: 0x0004,
  WEAPON: 0x0008,
} as const;

export const COLLISION_MASK = {
  WORLD: COLLISION_CATEGORY.PLAYER | COLLISION_CATEGORY.ENEMY | COLLISION_CATEGORY.WEAPON,
  PLAYER:
    COLLISION_CATEGORY.WORLD |
    COLLISION_CATEGORY.PLAYER |
    COLLISION_CATEGORY.ENEMY |
    COLLISION_CATEGORY.WEAPON,
  ENEMY: COLLISION_CATEGORY.WORLD | COLLISION_CATEGORY.PLAYER | COLLISION_CATEGORY.ENEMY | COLLISION_CATEGORY.WEAPON,
  WEAPON:
    COLLISION_CATEGORY.WORLD |
    COLLISION_CATEGORY.PLAYER |
    COLLISION_CATEGORY.ENEMY |
    COLLISION_CATEGORY.WEAPON,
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

export const PLAYER_MOVE_SPEED_MPS = 7.5;
export const PLAYER_MOVE_IMPULSE = 1.9;
// Week 8 (B5): 84 felt too weak when mounting a side platform from the floor
// pocket. 88 gives a clearer hop while keeping the long-run sim and boss AI
// balance stable.
export const PLAYER_JUMP_IMPULSE = 88;
export const JUMP_COOLDOWN_SEC = 0.15;

// Weapon & Hit-Stop
export const HIT_STOP_DURATION_MS = 70;
export const CRIT_HIT_STOP_DURATION_MS = 105;
export const CRIT_IMPACT_SPEED_MPS = 8.0;
export const CRIT_WAR_HAMMER_SPEED_MPS = 6.5;
export const CRIT_DAMAGE_MULTIPLIER = 1.35;
export const BOSS_KILL_SLOW_MO_DURATION_SEC = 0.3;
export const BOSS_KILL_SLOW_MO_SCALE = 0.25;
export const HIT_COOLDOWN_SEC = 0.14;
export const MIN_WEAPON_IMPACT_SPEED = 2.0;
export const WEAPON_KNOCKBACK_IMPULSE = 14;
export const MAX_IMPACT_EVENTS_PER_STEP = 16;

// Week 6 playtest fixes: a swing that starts already touching a fighter keeps
// re-sampling the overlap for this long, so a blade stuck inside a mob still
// connects instead of only registering the first begin-contact event.
export const SWING_CONTACT_WINDOW_SEC = 0.22;
export const SWING_CONTACT_MIN_DAMAGE_MULT = 0.4;
export const SWING_CONTACT_KNOCKBACK_MULT = 0.4;

// Week 6 playtest fixes: walking into a crowd body-checks the enemies aside
// instead of letting them wall the player in. Impulses are applied per fixed
// step, so they stay small; the mass scale keeps big enemies heavier.
export const CROWD_SHOVE_RADIUS_M = 1.5;
export const CROWD_SHOVE_IMPULSE = 0.12;
export const CROWD_SHOVE_MAX_TARGETS = 3;
export const PLAYER_CROWD_BREAK_IMPULSE = 0.22;

// PvP duels use a short hit i-frame (the per-target weapon cooldown already
// prevents machine-gun hits) so traded blows stay responsive.
export const PVP_HIT_INVULN_SEC = 0.12;

// Week 4: VFX, Object Pooling & Physics LOD (PEGI 12, zero red blood)
export const MAX_VFX_PARTICLES = 300;
export const MAX_DEBRIS_ITEMS = 48;
export const MAX_DAMAGE_POPUPS = 48;
export const MAX_FROZEN_CORPSES = 16;
export const CORPSE_FADE_ALPHA_START = 0.65;
export const CORPSE_FADE_DURATION_SEC = 1.0;
export const OFFSCREEN_RECYCLE_MARGIN_PX = 100;
export const ARMOR_SHARD_COLORS: readonly number[] = [0xb0bec5, 0xffab40, 0xce93d8, 0xffe0b2] as const;

// Colorblind-safe palette (Context.md §5.6)
export const PALETTE = {
  ARENA_BG: 0x1e2430,
  ARENA_SURFACE: 0x2b3344,
  ARENA_BORDER: 0x45526b,
  PLAYER_PRIMARY: 0x00e5ff,
  PLAYER_ACCENT: 0xffd54f,
  PLAYER_OUTLINE: 0xffffff,
  // Local P2 stays in the colorblind-safe player family (lime + gold),
  // clearly apart from the orange/purple enemy palette.
  PLAYER2_PRIMARY: 0x76ff03,
  PLAYER2_ACCENT: 0xffd54f,
  PLAYER2_OUTLINE: 0xffffff,
  ENEMY_PRIMARY: 0xff5722,
  ENEMY_ACCENT: 0x9c27b0,
  ENEMY_OUTLINE: 0xffe0b2,
  WEAPON_COLOR: 0xffd54f,
  SPARK_COLOR: 0xfff176,
  SMOKE_COLOR: 0xeceff1,
} as const;

/**
 * Week 8 accessibility: alternate palettes on top of the colorblind-safe
 * default. Player stays Cyan/Gold; only the enemy team is re-hued so the two
 * teams remain separable under the two most common color-vision deficiencies.
 */
export type ColorblindMode = 'default' | 'deuteranopia' | 'tritanopia';

export interface FighterColorSet {
  readonly primary: number;
  readonly accent: number;
  readonly outline: number;
}

export const COLORBLIND_MODE_PALETTES: Readonly<
  Record<Exclude<ColorblindMode, 'default'>, FighterColorSet>
> = {
  // Red-green: shift enemies to blue + amber (never orange/purple).
  deuteranopia: { primary: 0x1e88e5, accent: 0xffd54f, outline: 0xffffff },
  // Blue-yellow: shift enemies to red + yellow.
  tritanopia: { primary: 0xff5252, accent: 0xffeb3b, outline: 0xffffff },
};

export function resolveEnemyColors(
  mode: ColorblindMode,
  base: FighterColorSet,
): FighterColorSet {
  if (mode === 'default') {
    return base;
  }
  return COLORBLIND_MODE_PALETTES[mode];
}

// Week 3: Enemy & Boss Archetypes
export type EnemyArchetypeId =
  | 'slime'
  | 'bat'
  | 'mummy'
  | 'golem_small'
  | 'boss_golem'
  | 'boss_dragon';

export type OverheadIconKind =
  | 'circle'
  | 'wings'
  | 'diamond'
  | 'square'
  | 'crown'
  | 'star';

export interface EnemyArchetypeConfig {
  readonly id: EnemyArchetypeId;
  readonly isBoss: boolean;
  readonly isFlying: boolean;
  readonly baseHp: number;
  readonly baseDamage: number;
  readonly scale: number;
  readonly massScale: number;
  readonly moveSpeedMps: number;
  readonly hopIntervalSec: number;
  readonly hopImpulse: number;
  readonly hoverHeightM: number;
  readonly bobAmplitudeM: number;
  readonly bobSpeedRad: number;
  readonly diveIntervalSec: number;
  readonly attackRangeM: number;
  readonly attackCooldownSec: number;
  readonly attackKnockbackImpulse: number;
  readonly knockbackMultiplier: number; // < 1.0 = knockback resistant
  readonly primaryColor: number;
  readonly accentColor: number;
  readonly outlineColor: number;
  readonly overheadIcon: OverheadIconKind;
}

export const ENEMY_ARCHETYPES: Record<EnemyArchetypeId, EnemyArchetypeConfig> = {
  slime: {
    id: 'slime',
    isBoss: false,
    isFlying: false,
    baseHp: 10,
    baseDamage: 2,
    scale: 0.78,
    massScale: 0.72,
    moveSpeedMps: 2.8,
    hopIntervalSec: 1.3,
    hopImpulse: 22.0,
    hoverHeightM: 0,
    bobAmplitudeM: 0,
    bobSpeedRad: 0,
    diveIntervalSec: 0,
    attackRangeM: 1.25,
    attackCooldownSec: 1.1,
    attackKnockbackImpulse: 8.5,
    knockbackMultiplier: 1.15,
    primaryColor: 0xff7043,
    accentColor: 0xab47bc,
    outlineColor: PALETTE.ENEMY_OUTLINE,
    overheadIcon: 'circle',
  },
  bat: {
    id: 'bat',
    isBoss: false,
    isFlying: true,
    baseHp: 5,
    baseDamage: 3,
    scale: 0.7,
    massScale: 0.55,
    moveSpeedMps: 4.4,
    hopIntervalSec: 0,
    hopImpulse: 0,
    hoverHeightM: 2.2,
    bobAmplitudeM: 0.65,
    bobSpeedRad: 4.5,
    diveIntervalSec: 0,
    attackRangeM: 1.3,
    attackCooldownSec: 0.95,
    attackKnockbackImpulse: 7.5,
    knockbackMultiplier: 1.25,
    primaryColor: 0x9c27b0,
    accentColor: 0xff5722,
    outlineColor: PALETTE.ENEMY_OUTLINE,
    overheadIcon: 'wings',
  },
  mummy: {
    id: 'mummy',
    isBoss: false,
    isFlying: false,
    baseHp: 30,
    baseDamage: 5,
    scale: 1.0,
    massScale: 1.45,
    moveSpeedMps: 2.4,
    hopIntervalSec: 0,
    hopImpulse: 0,
    hoverHeightM: 0,
    bobAmplitudeM: 0,
    bobSpeedRad: 0,
    diveIntervalSec: 0,
    attackRangeM: 1.45,
    attackCooldownSec: 1.25,
    attackKnockbackImpulse: 11.5,
    knockbackMultiplier: 0.55,
    primaryColor: 0xe64a19,
    accentColor: 0x7b1fa2,
    outlineColor: PALETTE.ENEMY_OUTLINE,
    overheadIcon: 'diamond',
  },
  golem_small: {
    id: 'golem_small',
    isBoss: false,
    isFlying: false,
    baseHp: 50,
    baseDamage: 8,
    scale: 1.25,
    massScale: 2.2,
    moveSpeedMps: 2.9,
    hopIntervalSec: 0,
    hopImpulse: 0,
    hoverHeightM: 0,
    bobAmplitudeM: 0,
    bobSpeedRad: 0,
    diveIntervalSec: 0,
    attackRangeM: 1.7,
    attackCooldownSec: 1.45,
    attackKnockbackImpulse: 18.0,
    knockbackMultiplier: 0.45,
    primaryColor: 0xd84315,
    accentColor: 0x6a1b9a,
    outlineColor: PALETTE.ENEMY_OUTLINE,
    overheadIcon: 'square',
  },
  boss_golem: {
    id: 'boss_golem',
    isBoss: true,
    isFlying: false,
    baseHp: 180,
    baseDamage: 14,
    scale: 1.65,
    massScale: 5.0,
    moveSpeedMps: 2.6,
    hopIntervalSec: 0,
    hopImpulse: 0,
    hoverHeightM: 0,
    bobAmplitudeM: 0,
    bobSpeedRad: 0,
    diveIntervalSec: 0,
    attackRangeM: 2.25,
    attackCooldownSec: 1.55,
    attackKnockbackImpulse: 24.0,
    knockbackMultiplier: 0.35,
    primaryColor: 0xff5722,
    accentColor: 0x4a148c,
    outlineColor: PALETTE.ENEMY_OUTLINE,
    overheadIcon: 'crown',
  },
  boss_dragon: {
    id: 'boss_dragon',
    isBoss: true,
    isFlying: true,
    baseHp: 320,
    baseDamage: 18,
    scale: 1.55,
    massScale: 3.0,
    moveSpeedMps: 4.8,
    hopIntervalSec: 0,
    hopImpulse: 0,
    hoverHeightM: 2.8,
    bobAmplitudeM: 0.55,
    bobSpeedRad: 3.4,
    diveIntervalSec: 3.2,
    attackRangeM: 2.15,
    attackCooldownSec: 1.35,
    attackKnockbackImpulse: 22.0,
    knockbackMultiplier: 0.45,
    primaryColor: 0x8e24aa,
    accentColor: 0xff6e40,
    outlineColor: PALETTE.ENEMY_OUTLINE,
    overheadIcon: 'star',
  },
};

export const BARREL_TRIGGER_IMPACT_SPEED = 2.0;

export const PLAYER_MAX_HP = 100;
export const PLAYER_INVULN_DURATION_SEC = 0.45;
/** Week 7 playtest: damage-free window at the start of every run. */
export const PLAYER_SPAWN_GRACE_SEC = 3;
export const DUEL_ROUND_END_SEC = 1.4;
export const DUEL_WINS_NEEDED = 2;
export const COOP_REVIVE_HP_FRACTION = 0.5;
export const CORPSE_DESPAWN_SEC = 1.5;
export const WAVE_HP_SCALE_BASE = 1.2;
export const MAX_ACTIVE_ENEMIES = MAX_ACTIVE_RAGDOLLS - 1;

// Week 3: Arena Hazards (mode === 'combat')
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
  centerX: 15.0,
  centerY: 1.25,
  width: 3.6,
  height: 0.5,
};

export const BOUNCE_PAD_DEFS: readonly IdentifiedHazardBoxDef[] = [
  { id: 'left', centerX: 11.8, centerY: 1.18, width: 1.6, height: 0.36 },
  { id: 'right', centerX: 18.2, centerY: 1.18, width: 1.6, height: 0.36 },
] as const;

export const BOUNCE_PAD_LAUNCH_VY_MPS = 14.0;
export const BOUNCE_PAD_COOLDOWN_SEC = 0.25;

export const EXPLOSIVE_BARREL_DEFS: readonly IdentifiedHazardBoxDef[] = [
  { id: 'left', centerX: 9.6, centerY: 1.45, width: 0.72, height: 0.9 },
  { id: 'right', centerX: 20.4, centerY: 1.45, width: 0.72, height: 0.9 },
] as const;

export const BARREL_BLAST_RADIUS_M = 5.0;
export const BARREL_BLAST_DAMAGE = 45;
export const BARREL_BLAST_IMPULSE = 36;
export const BARREL_HIT_STOP_MS = 60;

// Week 3: Supply Drops
export const SUPPLY_DROP_MIN_INTERVAL_SEC = 12.0;
export const SUPPLY_DROP_MAX_INTERVAL_SEC = 15.0;
export const SUPPLY_HEAL_FRACTION = 0.25;
export const SHOCKWAVE_BOMB_RADIUS_M = 6.5;
export const SHOCKWAVE_BOMB_DAMAGE = 35;
export const SHOCKWAVE_BOMB_IMPULSE = 32;
export const SHOCKWAVE_BOMB_HIT_STOP_MS = 55;
export const SUPPLY_PICKUP_RADIUS_M = 1.25;
export const MAX_ACTIVE_SUPPLY_DROPS = 3;

// Week 3: Weapons & Hazard Palettes (PEGI 12, colorblind-safe, zero red blood)
export type WeaponId =
  | 'knight_sword'
  | 'war_hammer'
  | 'long_spear'
  | 'frying_pan'
  | 'laser_sword'
  | 'grenade_launcher';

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
  SUPPLY_APPLE_PRIMARY: 0x66bb6a,
  SUPPLY_APPLE_ACCENT: 0xdcedc8,
  SUPPLY_BOMB_PRIMARY: 0x00e5ff,
  SUPPLY_BOMB_ACCENT: 0xfff176,
} as const;

// Week 5: Roguelite Upgrade Cards & Draft Core
export const MAX_UPGRADE_CARDS = 16;
export const MAX_CARD_STACKS = 3;
// Phase 3 pulls the first draft forward to the wave-1 clear so a run has a
// build identity before the first boss, then keeps the same 4-pick cadence.
export const DRAFT_TRIGGER_WAVES: readonly number[] = [1, 3, 5, 7] as const;
export const DRAFT_CARDS_OFFERED = 3;
export const DEFENSE_PITY_THRESHOLD = 3;
export const MAX_REROLLS_PER_DRAFT = 1;
export const MAX_DAMAGE_REDUCTION = 0.6;

export const GIANT_WEAPON_SCALE_MULT_BY_STACK: readonly number[] = [1.0, 1.45, 1.9, 2.35] as const;
export const SPLIT_STRIKE_DMG_RATIO_BY_STACK: readonly number[] = [0, 0.45, 0.6, 0.75] as const;
export const CRIT_LIFESTEAL_RATIO_BY_STACK: readonly number[] = [0, 0.15, 0.3, 0.45] as const;
export const CRIT_LIFESTEAL_MIN_HEAL_BY_STACK: readonly number[] = [0, 2, 4, 6] as const;
export const CHAIN_LIGHTNING_TARGETS_BY_STACK: readonly number[] = [0, 1, 2, 3] as const;
export const CHAIN_LIGHTNING_DAMAGE_BY_STACK: readonly number[] = [0, 10, 18, 26] as const;
export const CHAIN_LIGHTNING_RANGE_BY_STACK: readonly number[] = [0, 4.5, 5.5, 6.5] as const;
export const CRIT_RATE_BONUS_BY_STACK: readonly number[] = [0, 0.15, 0.3, 0.45] as const;
export const EXPLOSIVE_KILL_DAMAGE_BY_STACK: readonly number[] = [0, 18, 30, 42] as const;
export const EXPLOSIVE_KILL_RADIUS_BY_STACK: readonly number[] = [0, 3.2, 4.0, 4.8] as const;
export const EXPLOSIVE_KILL_IMPULSE_BY_STACK: readonly number[] = [0, 16, 22, 28] as const;

export const KINETIC_SHIELD_COOLDOWN_BY_STACK: readonly number[] = [0, 8.0, 6.0, 4.5] as const;
export const KINETIC_SHIELD_REFLECT_IMPULSE_BY_STACK: readonly number[] = [0, 18, 24, 30] as const;
export const KINETIC_SHIELD_REFLECT_RADIUS_M = 3.5;
export const MAX_HP_BONUS_FRACTION_BY_STACK: readonly number[] = [0, 0.3, 0.6, 0.9] as const;
export const HP_REGEN_PER_SEC_BY_STACK: readonly number[] = [0, 2.0, 4.0, 6.0] as const;
export const DAMAGE_REDUCTION_BY_STACK: readonly number[] = [0, 0.15, 0.3, 0.45] as const;
export const REVIVE_HP_FRACTION_BY_STACK: readonly number[] = [0, 0.35, 0.55, 0.75] as const;
export const REVIVE_INVULN_DURATION_SEC = 1.5;
export const REVIVE_SHOCKWAVE_RADIUS_M = 6.0;
export const REVIVE_SHOCKWAVE_DAMAGE = 30;
export const REVIVE_SHOCKWAVE_IMPULSE = 30;

export const LOW_GRAVITY_SCALE_BY_STACK: readonly number[] = [1.0, 0.8, 0.65, 0.5] as const;
export const COOLDOWN_MULT_BY_STACK: readonly number[] = [1.0, 0.8, 0.64, 0.512] as const;
export const SWING_SPEED_MULT_BY_STACK: readonly number[] = [1.0, 1.12, 1.24, 1.36] as const;
export const MAGNET_RADIUS_BY_STACK: readonly number[] = [0, 5.5, 8.5, 12.0] as const;
export const MAGNET_SPEED_BY_STACK: readonly number[] = [0, 6.0, 9.0, 12.0] as const;
export const XP_GOLD_MULT_BY_STACK: readonly number[] = [1.0, 1.5, 2.0, 2.5] as const;

// Week 5: Pooled Projectiles
export const MAX_ACTIVE_PROJECTILES = 32;
export const SLASH_PROJECTILE_SPEED_MPS = 14.0;
export const SLASH_PROJECTILE_RADIUS_M = 0.42;
export const SLASH_PROJECTILE_IMPULSE = 12.0;
export const SLASH_PROJECTILE_LIFE_SEC = 0.85;
export const SLASH_PROJECTILE_FAN_RAD = 0.16;
export const FIREBALL_PROJECTILE_SPEED_MPS = 8.5;
export const FIREBALL_PROJECTILE_RADIUS_M = 0.35;
export const FIREBALL_PROJECTILE_DAMAGE = 5;
export const FIREBALL_PROJECTILE_IMPULSE = 8.0;
export const FIREBALL_PROJECTILE_LIFE_SEC = 3.5;

// Week 5: Boss Scaling, Telegraphs & Special Attacks
export const ROGUELITE_BOSS_HP = {
  boss_golem: 500,
  boss_dragon: 1500,
} as const;

export const BOSS_TELEGRAPH_DURATION_SEC = 0.5;
export const BOSS_INITIAL_COOLDOWN_SEC = 1.4;

export const GOLEM_SPECIAL_COOLDOWN_SEC = 5.6;
export const GOLEM_TELEGRAPH_MOVE_MULT = 0.25;
export const GOLEM_SLAM_TRIGGER_RANGE_M = 4.2;
export const GOLEM_SLAM_RADIUS_M = 3.2;
export const GOLEM_SLAM_DAMAGE = 5;
export const GOLEM_SLAM_KNOCKBACK_X = 13;
export const GOLEM_SLAM_KNOCKBACK_Y = 10;
export const GOLEM_SLAM_HIT_STOP_MS = 45;
export const GOLEM_CHARGE_DURATION_SEC = 0.65;
export const GOLEM_CHARGE_SPEED_MPS = 8.5;
export const GOLEM_CHARGE_HIT_RANGE_M = 1.95;
export const GOLEM_CHARGE_DAMAGE = 6;
export const GOLEM_CHARGE_KNOCKBACK_X = 16;
export const GOLEM_CHARGE_KNOCKBACK_Y = 7;
export const GOLEM_CHARGE_LEAP_VX = 11.5;
export const GOLEM_CHARGE_LEAP_VY = 11.5;
export const GOLEM_PIT_LEAP_MARGIN_M = 1.4;

export const DRAGON_DIVE_DURATION_SEC = 0.85;
export const DRAGON_SPECIAL_COOLDOWN_SEC = 5.4;
export const DRAGON_DIVE_SAFE_GUARD_SEC = 1.1;
export const DRAGON_FIREBALL_COUNT = 2;
export const DRAGON_FIREBALL_SPREAD_RAD = 0.18;
export const DRAGON_ROAR_RADIUS_M = 5.8;
export const DRAGON_ROAR_STUN_SEC = 0.8;
export const DRAGON_ROAR_KNOCKBACK_IMPULSE = 6;

// Week 5: Economy & Meta Tracking
export const WAVE_CLEAR_BASE_GOLD = 25;
export const WAVE_CLEAR_BASE_XP = 40;
export const ENEMY_KILL_BASE_GOLD = 5;
export const ENEMY_KILL_BASE_XP = 10;

export function getWaveScaledHp(
  archetype: EnemyArchetypeId,
  wave: number,
  rogueliteBossScaling = false,
): number {
  const cfg = ENEMY_ARCHETYPES[archetype];
  if (cfg.isBoss) {
    if (rogueliteBossScaling) {
      return archetype === 'boss_golem'
        ? ROGUELITE_BOSS_HP.boss_golem
        : ROGUELITE_BOSS_HP.boss_dragon;
    }
    return cfg.baseHp;
  }
  const safeWave = Number.isFinite(wave) ? Math.max(1, Math.trunc(wave)) : 1;
  return Math.round(cfg.baseHp * Math.pow(WAVE_HP_SCALE_BASE, safeWave - 1));
}
