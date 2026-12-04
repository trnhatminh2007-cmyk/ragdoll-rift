export const PIXELS_PER_METER = 40;
export const FIXED_DT = 1000 / 60; // 16.6666667 ms
export const FIXED_DT_SEC = FIXED_DT / 1000;
export const MAX_FRAME_DELTA_MS = 100;
export const VELOCITY_ITERATIONS = 8;
export const POSITION_ITERATIONS = 3;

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

export const PLAYER_SPAWN_X_M = 6.0;
export const PLAYER_SPAWN_Y_M = 2.6;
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
  PLAYER: COLLISION_CATEGORY.WORLD | COLLISION_CATEGORY.ENEMY | COLLISION_CATEGORY.WEAPON,
  ENEMY: COLLISION_CATEGORY.WORLD | COLLISION_CATEGORY.PLAYER | COLLISION_CATEGORY.ENEMY | COLLISION_CATEGORY.WEAPON,
  WEAPON: COLLISION_CATEGORY.WORLD | COLLISION_CATEGORY.ENEMY | COLLISION_CATEGORY.WEAPON,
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
export const PLAYER_JUMP_IMPULSE = 84;
export const JUMP_COOLDOWN_SEC = 0.15;

// Weapon & Hit-Stop
export const HIT_STOP_DURATION_MS = 50;
export const HIT_COOLDOWN_SEC = 0.14;
export const MIN_WEAPON_IMPACT_SPEED = 2.0;
export const WEAPON_KNOCKBACK_IMPULSE = 14;
export const MAX_IMPACT_EVENTS_PER_STEP = 16;

// Colorblind-safe palette (Context.md §5.6)
export const PALETTE = {
  ARENA_BG: 0x1e2430,
  ARENA_SURFACE: 0x2b3344,
  ARENA_BORDER: 0x45526b,
  PLAYER_PRIMARY: 0x00e5ff,
  PLAYER_ACCENT: 0xffd54f,
  PLAYER_OUTLINE: 0xffffff,
  ENEMY_PRIMARY: 0xff5722,
  ENEMY_ACCENT: 0x9c27b0,
  ENEMY_OUTLINE: 0xffe0b2,
  WEAPON_COLOR: 0xffd54f,
  SPARK_COLOR: 0xfff176,
  SMOKE_COLOR: 0xeceff1,
} as const;
