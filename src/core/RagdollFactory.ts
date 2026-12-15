import * as planck from 'planck';
import {
  ARM_HEIGHT_M,
  ARM_MASS_KG,
  ARM_WIDTH_M,
  COLLISION_CATEGORY,
  COLLISION_MASK,
  HEAD_MASS_KG,
  HEAD_RADIUS_M,
  HIP_LIMIT_RAD,
  LEFT_ARM_MOTOR_TORQUE,
  LEG_HEIGHT_M,
  LEG_MASS_KG,
  LEG_WIDTH_M,
  NECK_LIMIT_RAD,
  NECK_MOTOR_TORQUE,
  PLAYER_MAX_HP,
  RIGHT_ARM_IDLE_TORQUE,
  SHOULDER_LIMIT_RAD,
  TORSO_HEIGHT_M,
  TORSO_MASS_KG,
  TORSO_WIDTH_M,
  BASE_LEG_MOTOR_TORQUE,
  HIT_COOLDOWN_SEC,
  WEAPON_HEIGHT_M,
  WEAPON_MASS_KG,
  WEAPON_WIDTH_M,
  type WeaponId,
} from '../config/constants';
import {
  DEFAULT_WEAPON_ID,
  WEAPONS,
  type WeaponDefinition,
  type WeaponSkillId,
  type WeaponUltimateId,
} from '../config/weapons';

export type RagdollPartName =
  | 'head'
  | 'torso'
  | 'leftArm'
  | 'rightArm'
  | 'leftLeg'
  | 'rightLeg';

export const RAGDOLL_PART_NAMES: readonly RagdollPartName[] = [
  'head',
  'torso',
  'leftArm',
  'rightArm',
  'leftLeg',
  'rightLeg',
] as const;

export type WorldFixturePart =
  | 'ground'
  | 'wall'
  | 'spike_pit'
  | 'bounce_pad'
  | 'explosive_barrel';

export interface FixtureTag {
  kind: 'fighter' | 'weapon' | 'world';
  fighterId: number;
  part?: RagdollPartName | 'weapon' | WorldFixturePart;
  hazardId?: string;
}

export function isFixtureTag(value: unknown): value is FixtureTag {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const tag = value as { kind?: unknown; fighterId?: unknown };
  return (
    (tag.kind === 'fighter' ||
      tag.kind === 'weapon' ||
      tag.kind === 'world') &&
    typeof tag.fighterId === 'number'
  );
}

export interface RagdollJoints {
  neck: planck.RevoluteJoint;
  leftShoulder: planck.RevoluteJoint;
  rightShoulder: planck.RevoluteJoint;
  leftHip: planck.RevoluteJoint;
  rightHip: planck.RevoluteJoint;
  weaponJoint: planck.WeldJoint | null;
}

export interface RagdollFighter {
  fighterId: number;
  isPlayer: boolean;
  scale: number;
  massScale: number;
  spawnX: number;
  spawnY: number;
  bodies: Record<RagdollPartName, planck.Body>;
  joints: RagdollJoints;
  weaponBody: planck.Body | null;

  /** Per-duelist weapon state (both fighters may hold different arms). */
  weaponId: WeaponId;
  weaponReachM: number;
  weaponWidthM: number;
  weaponMassKg: number;
  weaponDamage: number;
  weaponKnockbackMult: number;
  weaponSwingSpeedMult: number;
  weaponHitCooldownSec: number;
  weaponRanged: boolean;
  weaponSkillId: WeaponSkillId;
  weaponSkillCooldownSec: number;
  weaponSkillDamage: number;
  weaponSkillImpulse: number;
  weaponUltimateDamage: number;
  weaponUltimateImpulse: number;

  hp: number;
  maxHp: number;
  dead: boolean;
  destroyed: boolean;
  invulnTimerSec: number;
  bounceCooldownSec: number;
  cheatStiffnessTimerSec: number;
  hitCooldownSec: number;
  jumpCooldownSec: number;
  grounded: boolean;
  knockCount: number;
  walkPhase: number;
  swingBoostTimerSec: number;
  swingContactTimerSec: number;
  swingDir: number;
  smoothedAimAngleRad: number;
  aimInitialized: boolean;
  aimWobblePhase: number;
  worldAimAngleRad: number;
  manualAimActive: boolean;
  stunTimerSec: number;
  /** Movement slow: seconds remaining and multiplier while active. */
  slowTimerSec: number;
  slowFactor: number;
  /** Advanced mobility state. */
  airJumpsUsed: number;
  dashCooldownSec: number;
  wallKickCooldownSec: number;
  /** Pickup buffs. */
  furyTimerSec: number;
  shieldHp: number;
  hasteTimerSec: number;
  /** Map hazard cooldowns (teleporter, saw, bumper, lava). */
  teleportCooldownSec: number;
  sawCooldownSec: number;
  bumperCooldownSec: number;
  lavaCooldownSec: number;
  laserCooldownSec: number;
  /** Skill choreography state machine (windup -> active -> impact). */
  skillActId: number;
  skillActPhase: number;
  skillActTimerSec: number;
  skillActDirX: number;
  /** Bitmask of fighters already hit during the current active window. */
  skillActHitMask: number;
  /** Arc Tether: link target and remaining duration / tick timer. */
  tetherTimerSec: number;
  tetherTickSec: number;
  tetherTargetFighterId: number;
  /** Glacial Wall: ice pillar lifetime and world position. */
  glacialWallSec: number;
  glacialWallX: number;
  glacialWallY: number;
  /** Orbital Strike lock-on point stored at cast time. */
  ultimateAimX: number;
  ultimateAimY: number;

  /** Active weapon skill cooldown (seconds remaining / total). */
  skillCooldownSec: number;
  skillCooldownMaxSec: number;
  /** Knight sword Parry Dash window: incoming melee is reflected. */
  parryTimerSec: number;
  /** Frying pan Mega Bonk buff: the next landed hit stuns and pops up. */
  megaBonkTimerSec: number;
  /** After taking a launch, brief window where a hard floor/wall hit slams. */
  slamWindowSec: number;
  slamCooldownSec: number;
  /** Fighter who landed the last hit (for parry / slam attribution). */
  lastAttackerFighterId: number;

  /** Ultimate meter 0..100 and the currently resolving ultimate. */
  ultimateGauge: number;
  activeUltimate: WeaponUltimateId | null;
  ultimateDelaySec: number;
  ultimateActiveSec: number;
  ultimateTickSec: number;
}

export interface CreateRagdollOptions {
  fighterId: number;
  isPlayer: boolean;
  spawnX: number;
  spawnY: number;
  withWeapon: boolean;
  scale?: number;
  massScale?: number;
  maxHp?: number;
  weapon?: WeaponDefinition;
}

export const RIGHT_SHOULDER_TORSO_LOCAL_X = 0.36;
export const RIGHT_SHOULDER_TORSO_LOCAL_Y = 0.34;
const LEFT_SHOULDER_TORSO_LOCAL_X = -0.36;
const LEFT_SHOULDER_TORSO_LOCAL_Y = 0.34;
const HIP_TORSO_LOCAL_X = 0.18;
const HIP_TORSO_LOCAL_Y = -0.46;
const NECK_TORSO_LOCAL_Y = 0.52;

const HEAD_OFFSET_Y = 0.84;
const ARM_OFFSET_X = 0.36;
const ARM_OFFSET_Y = 0.0;
const LEG_OFFSET_X = 0.18;
const LEG_OFFSET_Y = -0.86;

function mustCreateJoint<T extends planck.Joint>(
  world: planck.World,
  joint: T,
): T {
  const created = world.createJoint(joint);
  if (created === null) {
    throw new Error('Failed to create Planck joint');
  }
  return created;
}

export function createRagdoll(
  world: planck.World,
  options: CreateRagdollOptions,
): RagdollFighter {
  const { fighterId, isPlayer, spawnX, spawnY, withWeapon } = options;
  const scale =
    options.scale !== undefined &&
    Number.isFinite(options.scale) &&
    options.scale > 0
      ? options.scale
      : 1.0;
  const massScale =
    options.massScale !== undefined &&
    Number.isFinite(options.massScale) &&
    options.massScale > 0
      ? options.massScale
      : 1.0;
  const torqueScale = Math.max(0.6, massScale * scale);
  const maxHp =
    options.maxHp !== undefined && Number.isFinite(options.maxHp)
      ? options.maxHp
      : PLAYER_MAX_HP;
  const weapon = options.weapon ?? WEAPONS[DEFAULT_WEAPON_ID];

  const groupIndex = -fighterId;
  const linearDamping = 0.2;
  const angularDamping = 1.6;

  const torsoW = TORSO_WIDTH_M * scale;
  const torsoH = TORSO_HEIGHT_M * scale;
  const headR = HEAD_RADIUS_M * scale;
  const armW = ARM_WIDTH_M * scale;
  const armH = ARM_HEIGHT_M * scale;
  const legW = LEG_WIDTH_M * scale;
  const legH = LEG_HEIGHT_M * scale;

  // Torso
  const torso = world.createDynamicBody({
    position: new planck.Vec2(spawnX, spawnY),
    bullet: true,
    linearDamping,
    angularDamping,
    allowSleep: false,
  });
  const torsoDensity = (TORSO_MASS_KG * massScale) / (torsoW * torsoH);
  torso.createFixture(new planck.Box(torsoW * 0.5, torsoH * 0.5), {
    density: torsoDensity,
    friction: 0.2,
    restitution: 0.05,
    filterGroupIndex: groupIndex,
    filterCategoryBits: COLLISION_CATEGORY.PLAYER,
    filterMaskBits: COLLISION_MASK.PLAYER,
    userData: { kind: 'fighter', fighterId, part: 'torso' } satisfies FixtureTag,
  });

  // Head
  const head = world.createDynamicBody({
    position: new planck.Vec2(spawnX, spawnY + HEAD_OFFSET_Y * scale),
    linearDamping,
    angularDamping,
    allowSleep: false,
  });
  const headDensity = (HEAD_MASS_KG * massScale) / (Math.PI * headR * headR);
  head.createFixture(new planck.Circle(headR), {
    density: headDensity,
    friction: 0.35,
    restitution: 0.1,
    filterGroupIndex: groupIndex,
    filterCategoryBits: COLLISION_CATEGORY.PLAYER,
    filterMaskBits: COLLISION_MASK.PLAYER,
    userData: { kind: 'fighter', fighterId, part: 'head' } satisfies FixtureTag,
  });

  const armDensity = (ARM_MASS_KG * massScale) / (armW * armH);

  // Left Arm
  const leftArm = world.createDynamicBody({
    position: new planck.Vec2(
      spawnX - ARM_OFFSET_X * scale,
      spawnY + ARM_OFFSET_Y * scale,
    ),
    linearDamping: 0.25,
    angularDamping: 1.0,
    allowSleep: false,
  });
  leftArm.createFixture(new planck.Box(armW * 0.5, armH * 0.5), {
    density: armDensity,
    friction: 0.3,
    restitution: 0.05,
    filterGroupIndex: groupIndex,
    filterCategoryBits: COLLISION_CATEGORY.PLAYER,
    filterMaskBits: COLLISION_MASK.PLAYER,
    userData: {
      kind: 'fighter',
      fighterId,
      part: 'leftArm',
    } satisfies FixtureTag,
  });

  // Right Arm (weapon hand)
  const rightArm = world.createDynamicBody({
    position: new planck.Vec2(
      spawnX + ARM_OFFSET_X * scale,
      spawnY + ARM_OFFSET_Y * scale,
    ),
    linearDamping: 0.25,
    angularDamping: 0.9,
    allowSleep: false,
  });
  rightArm.createFixture(new planck.Box(armW * 0.5, armH * 0.5), {
    density: armDensity,
    friction: 0.3,
    restitution: 0.05,
    filterGroupIndex: groupIndex,
    filterCategoryBits: COLLISION_CATEGORY.PLAYER,
    filterMaskBits: COLLISION_MASK.PLAYER,
    userData: {
      kind: 'fighter',
      fighterId,
      part: 'rightArm',
    } satisfies FixtureTag,
  });

  const legDensity = (LEG_MASS_KG * massScale) / (legW * legH);

  // Left Leg
  const leftLeg = world.createDynamicBody({
    position: new planck.Vec2(
      spawnX - LEG_OFFSET_X * scale,
      spawnY + LEG_OFFSET_Y * scale,
    ),
    linearDamping: 0.15,
    angularDamping: 1.8,
    allowSleep: false,
  });
  leftLeg.createFixture(new planck.Box(legW * 0.5, legH * 0.5), {
    density: legDensity,
    friction: 0.12,
    restitution: 0.02,
    filterGroupIndex: groupIndex,
    filterCategoryBits: COLLISION_CATEGORY.PLAYER,
    filterMaskBits: COLLISION_MASK.PLAYER,
    userData: {
      kind: 'fighter',
      fighterId,
      part: 'leftLeg',
    } satisfies FixtureTag,
  });

  // Right Leg
  const rightLeg = world.createDynamicBody({
    position: new planck.Vec2(
      spawnX + LEG_OFFSET_X * scale,
      spawnY + LEG_OFFSET_Y * scale,
    ),
    linearDamping: 0.15,
    angularDamping: 1.8,
    allowSleep: false,
  });
  rightLeg.createFixture(new planck.Box(legW * 0.5, legH * 0.5), {
    density: legDensity,
    friction: 0.12,
    restitution: 0.02,
    filterGroupIndex: groupIndex,
    filterCategoryBits: COLLISION_CATEGORY.PLAYER,
    filterMaskBits: COLLISION_MASK.PLAYER,
    userData: {
      kind: 'fighter',
      fighterId,
      part: 'rightLeg',
    } satisfies FixtureTag,
  });

  // RevoluteJoints
  const neck = mustCreateJoint(
    world,
    new planck.RevoluteJoint(
      {
        enableLimit: true,
        lowerAngle: -NECK_LIMIT_RAD,
        upperAngle: NECK_LIMIT_RAD,
        enableMotor: true,
        maxMotorTorque: NECK_MOTOR_TORQUE * torqueScale,
        motorSpeed: 0,
      },
      torso,
      head,
      new planck.Vec2(spawnX, spawnY + NECK_TORSO_LOCAL_Y * scale),
    ),
  );

  const leftShoulder = mustCreateJoint(
    world,
    new planck.RevoluteJoint(
      {
        enableLimit: true,
        lowerAngle: -SHOULDER_LIMIT_RAD,
        upperAngle: SHOULDER_LIMIT_RAD,
        enableMotor: true,
        maxMotorTorque: LEFT_ARM_MOTOR_TORQUE * torqueScale,
        motorSpeed: 0,
      },
      torso,
      leftArm,
      new planck.Vec2(
        spawnX + LEFT_SHOULDER_TORSO_LOCAL_X * scale,
        spawnY + LEFT_SHOULDER_TORSO_LOCAL_Y * scale,
      ),
    ),
  );

  const rightShoulder = mustCreateJoint(
    world,
    new planck.RevoluteJoint(
      {
        enableLimit: !withWeapon,
        lowerAngle: -SHOULDER_LIMIT_RAD,
        upperAngle: SHOULDER_LIMIT_RAD,
        enableMotor: true,
        maxMotorTorque: RIGHT_ARM_IDLE_TORQUE * torqueScale,
        motorSpeed: 0,
      },
      torso,
      rightArm,
      new planck.Vec2(
        spawnX + RIGHT_SHOULDER_TORSO_LOCAL_X * scale,
        spawnY + RIGHT_SHOULDER_TORSO_LOCAL_Y * scale,
      ),
    ),
  );

  const leftHip = mustCreateJoint(
    world,
    new planck.RevoluteJoint(
      {
        enableLimit: true,
        lowerAngle: -HIP_LIMIT_RAD,
        upperAngle: HIP_LIMIT_RAD,
        enableMotor: true,
        maxMotorTorque: BASE_LEG_MOTOR_TORQUE * torqueScale,
        motorSpeed: 0,
      },
      torso,
      leftLeg,
      new planck.Vec2(
        spawnX - HIP_TORSO_LOCAL_X * scale,
        spawnY + HIP_TORSO_LOCAL_Y * scale,
      ),
    ),
  );

  const rightHip = mustCreateJoint(
    world,
    new planck.RevoluteJoint(
      {
        enableLimit: true,
        lowerAngle: -HIP_LIMIT_RAD,
        upperAngle: HIP_LIMIT_RAD,
        enableMotor: true,
        maxMotorTorque: BASE_LEG_MOTOR_TORQUE * torqueScale,
        motorSpeed: 0,
      },
      torso,
      rightLeg,
      new planck.Vec2(
        spawnX + HIP_TORSO_LOCAL_X * scale,
        spawnY + HIP_TORSO_LOCAL_Y * scale,
      ),
    ),
  );

  // Optional weapon attached to RightArm
  let weaponBody: planck.Body | null = null;
  let weaponJoint: planck.WeldJoint | null = null;

  if (withWeapon) {
    const weaponW = weapon.widthM > 0 ? weapon.widthM : WEAPON_WIDTH_M;
    const weaponH = weapon.reachM > 0 ? weapon.reachM : WEAPON_HEIGHT_M;
    const weaponMass = weapon.massKg > 0 ? weapon.massKg : WEAPON_MASS_KG;
    const weaponOffsetY = -(0.32 * scale + weaponH * 0.42);

    weaponBody = world.createDynamicBody({
      position: new planck.Vec2(
        spawnX + ARM_OFFSET_X * scale,
        spawnY + weaponOffsetY,
      ),
      bullet: true,
      linearDamping: 0.15,
      angularDamping: 0.35,
      allowSleep: false,
    });
    const weaponDensity = weaponMass / (weaponW * weaponH);
    weaponBody.createFixture(new planck.Box(weaponW * 0.5, weaponH * 0.5), {
      density: weaponDensity,
      friction: 0.2,
      restitution: 0.25,
      filterGroupIndex: groupIndex,
      filterCategoryBits: COLLISION_CATEGORY.WEAPON,
      filterMaskBits: COLLISION_MASK.WEAPON,
      userData: { kind: 'weapon', fighterId, part: 'weapon' } satisfies FixtureTag,
    });

    weaponJoint = mustCreateJoint(
      world,
      new planck.WeldJoint(
        {
          frequencyHz: 0,
          dampingRatio: 0,
        },
        rightArm,
        weaponBody,
        new planck.Vec2(spawnX + ARM_OFFSET_X * scale, spawnY - 0.32 * scale),
      ),
    );
  }

  return {
    fighterId,
    isPlayer,
    scale,
    massScale,
    spawnX,
    spawnY,
    bodies: {
      head,
      torso,
      leftArm,
      rightArm,
      leftLeg,
      rightLeg,
    },
    joints: {
      neck,
      leftShoulder,
      rightShoulder,
      leftHip,
      rightHip,
      weaponJoint,
    },
    weaponBody,
    weaponId: weapon.id,
    weaponReachM: weapon.reachM,
    weaponWidthM: weapon.widthM,
    weaponMassKg: weapon.massKg,
    weaponDamage: weapon.damage,
    weaponKnockbackMult: weapon.knockbackMultiplier,
    weaponSwingSpeedMult: weapon.swingSpeedMultiplier,
    weaponHitCooldownSec: weapon.hitCooldownSec || HIT_COOLDOWN_SEC,
    weaponRanged: weapon.ranged,
    weaponSkillId: weapon.skill,
    weaponSkillCooldownSec: weapon.skillCooldownSec,
    weaponSkillDamage: weapon.skillDamage,
    weaponSkillImpulse: weapon.skillImpulse,
    weaponUltimateDamage: weapon.ultimateDamage,
    weaponUltimateImpulse: weapon.ultimateImpulse,
    hp: maxHp,
    maxHp,
    dead: false,
    destroyed: false,
    invulnTimerSec: 0,
    bounceCooldownSec: 0,
    cheatStiffnessTimerSec: 0,
    hitCooldownSec: 0,
    jumpCooldownSec: 0,
    grounded: false,
    knockCount: 0,
    walkPhase: 0,
    swingBoostTimerSec: 0,
    swingContactTimerSec: 0,
    swingDir: 1,
    smoothedAimAngleRad: 0,
    aimInitialized: false,
    aimWobblePhase: options.fighterId * 1.7,
    worldAimAngleRad: options.fighterId === 1 ? 0 : Math.PI,
    manualAimActive: false,
    stunTimerSec: 0,
    slowTimerSec: 0,
    slowFactor: 1,
    airJumpsUsed: 0,
    dashCooldownSec: 0,
    wallKickCooldownSec: 0,
    furyTimerSec: 0,
    shieldHp: 0,
    hasteTimerSec: 0,
    teleportCooldownSec: 0,
    sawCooldownSec: 0,
    bumperCooldownSec: 0,
    lavaCooldownSec: 0,
    laserCooldownSec: 0,
    skillActId: 0,
    skillActPhase: 0,
    skillActTimerSec: 0,
    skillActDirX: 1,
    skillActHitMask: 0,
    tetherTimerSec: 0,
    tetherTickSec: 0,
    tetherTargetFighterId: 0,
    glacialWallSec: 0,
    glacialWallX: 0,
    glacialWallY: 0,
    ultimateAimX: 0,
    ultimateAimY: 0,
    skillCooldownSec: 0,
    skillCooldownMaxSec: weapon.skillCooldownSec,
    parryTimerSec: 0,
    megaBonkTimerSec: 0,
    slamWindowSec: 0,
    slamCooldownSec: 0,
    lastAttackerFighterId: 0,
    ultimateGauge: 0,
    activeUltimate: null,
    ultimateDelaySec: 0,
    ultimateActiveSec: 0,
    ultimateTickSec: 0,
  };
}

export function destroyRagdoll(
  world: planck.World,
  fighter: RagdollFighter,
): void {
  if (fighter.destroyed) {
    return;
  }
  fighter.destroyed = true;

  if (fighter.joints.weaponJoint !== null) {
    world.destroyJoint(fighter.joints.weaponJoint);
    fighter.joints.weaponJoint = null;
  }
  world.destroyJoint(fighter.joints.neck);
  world.destroyJoint(fighter.joints.leftShoulder);
  world.destroyJoint(fighter.joints.rightShoulder);
  world.destroyJoint(fighter.joints.leftHip);
  world.destroyJoint(fighter.joints.rightHip);

  if (fighter.weaponBody !== null) {
    world.destroyBody(fighter.weaponBody);
    fighter.weaponBody = null;
  }
  for (let i = 0; i < RAGDOLL_PART_NAMES.length; i++) {
    world.destroyBody(fighter.bodies[RAGDOLL_PART_NAMES[i]]);
  }
}

/**
 * Rebuild the Planck weapon body (dimensions, mass, weld joint) when a duelist
 * cycles to a different arm. Never call inside `world.step()`.
 */
export function reconfigureFighterWeapon(
  world: planck.World,
  fighter: RagdollFighter,
  def: WeaponDefinition,
): void {
  if (fighter.destroyed) {
    return;
  }

  fighter.weaponId = def.id;
  fighter.weaponReachM = def.reachM;
  fighter.weaponWidthM = def.widthM;
  fighter.weaponMassKg = def.massKg;
  fighter.weaponDamage = def.damage;
  fighter.weaponKnockbackMult = def.knockbackMultiplier;
  fighter.weaponSwingSpeedMult = def.swingSpeedMultiplier;
  fighter.weaponHitCooldownSec = def.hitCooldownSec;
  fighter.weaponRanged = def.ranged;
  fighter.weaponSkillId = def.skill;
  fighter.weaponSkillCooldownSec = def.skillCooldownSec;
  fighter.weaponSkillDamage = def.skillDamage;
  fighter.weaponSkillImpulse = def.skillImpulse;
  fighter.weaponUltimateDamage = def.ultimateDamage;
  fighter.weaponUltimateImpulse = def.ultimateImpulse;
  fighter.skillCooldownMaxSec = def.skillCooldownSec;
  // Keep the remaining cooldown across weapon swaps so cycling cannot reset it.
  fighter.skillCooldownSec = Math.min(
    fighter.skillCooldownSec,
    def.skillCooldownSec,
  );
  fighter.parryTimerSec = 0;
  fighter.megaBonkTimerSec = 0;
  fighter.slowTimerSec = 0;
  fighter.slowFactor = 1;
  fighter.airJumpsUsed = 0;
  fighter.dashCooldownSec = 0;
  fighter.wallKickCooldownSec = 0;
  fighter.tetherTimerSec = 0;
  fighter.tetherTickSec = 0;
  fighter.tetherTargetFighterId = 0;
  fighter.glacialWallSec = 0;
  fighter.glacialWallX = 0;
  fighter.glacialWallY = 0;
  fighter.ultimateAimX = 0;
  fighter.ultimateAimY = 0;

  if (fighter.weaponBody === null) {
    return;
  }

  if (fighter.joints.weaponJoint !== null) {
    world.destroyJoint(fighter.joints.weaponJoint);
    fighter.joints.weaponJoint = null;
  }

  const rightArm = fighter.bodies.rightArm;
  const armPos = rightArm.getPosition();
  const a = rightArm.getAngle();
  const sinA = Math.sin(a);
  const cosA = Math.cos(a);
  const offsetAlongArm = 0.32 * fighter.scale + def.reachM * 0.42;

  const weaponBody = fighter.weaponBody;
  weaponBody.setTransform(
    new planck.Vec2(
      armPos.x + sinA * offsetAlongArm,
      armPos.y - cosA * offsetAlongArm,
    ),
    a,
  );
  weaponBody.setLinearVelocity(rightArm.getLinearVelocity());
  weaponBody.setAngularVelocity(rightArm.getAngularVelocity());

  for (let f = weaponBody.getFixtureList(); f !== null; ) {
    const next = f.getNext();
    weaponBody.destroyFixture(f);
    f = next;
  }

  const weaponDensity = def.massKg / (def.widthM * def.reachM);
  weaponBody.createFixture(
    new planck.Box(def.widthM * 0.5, def.reachM * 0.5),
    {
      density: weaponDensity,
      friction: 0.2,
      restitution: 0.25,
      filterGroupIndex: -fighter.fighterId,
      filterCategoryBits: COLLISION_CATEGORY.WEAPON,
      filterMaskBits: COLLISION_MASK.WEAPON,
      userData: {
        kind: 'weapon',
        fighterId: fighter.fighterId,
        part: 'weapon',
      } satisfies FixtureTag,
    },
  );
  weaponBody.resetMassData();
  weaponBody.setAwake(true);

  const gripX = armPos.x + sinA * (0.32 * fighter.scale);
  const gripY = armPos.y - cosA * (0.32 * fighter.scale);

  fighter.joints.weaponJoint = mustCreateJoint(
    world,
    new planck.WeldJoint(
      {
        frequencyHz: 0,
        dampingRatio: 0,
      },
      rightArm,
      weaponBody,
      new planck.Vec2(gripX, gripY),
    ),
  );
}
