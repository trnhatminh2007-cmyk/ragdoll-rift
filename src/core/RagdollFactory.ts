import * as planck from 'planck';
import {
  ARM_HEIGHT_M,
  ARM_MASS_KG,
  ARM_WIDTH_M,
  BASE_LEG_MOTOR_TORQUE,
  BOSS_INITIAL_COOLDOWN_SEC,
  COLLISION_CATEGORY,
  COLLISION_MASK,
  ENEMY_ARCHETYPES,
  type EnemyArchetypeId,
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
  WEAPON_HEIGHT_M,
  WEAPON_MASS_KG,
  WEAPON_WIDTH_M,
} from '../config/constants';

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
  part: RagdollPartName | 'weapon' | WorldFixturePart;
  hazardId?: string;
}

export function isFixtureTag(value: unknown): value is FixtureTag {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const obj = value as Record<string, unknown>;
  const kind = obj.kind;
  const fighterId = obj.fighterId;
  const part = obj.part;
  const hazardId = obj.hazardId;

  if (kind !== 'fighter' && kind !== 'weapon' && kind !== 'world') {
    return false;
  }
  if (typeof fighterId !== 'number' || !Number.isFinite(fighterId)) {
    return false;
  }
  if (hazardId !== undefined && typeof hazardId !== 'string') {
    return false;
  }
  return (
    part === 'head' ||
    part === 'torso' ||
    part === 'leftArm' ||
    part === 'rightArm' ||
    part === 'leftLeg' ||
    part === 'rightLeg' ||
    part === 'weapon' ||
    part === 'ground' ||
    part === 'wall' ||
    part === 'spike_pit' ||
    part === 'bounce_pad' ||
    part === 'explosive_barrel'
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

export type BossActionState = 'idle' | 'telegraph' | 'attack';
export type BossActionKind =
  | 'none'
  | 'slam'
  | 'charge'
  | 'fireball'
  | 'dive'
  | 'roar';

export interface RagdollFighter {
  fighterId: number;
  isPlayer: boolean;
  archetype: EnemyArchetypeId | null;
  scale: number;
  massScale: number;
  spawnX: number;
  spawnY: number;
  bodies: Record<RagdollPartName, planck.Body>;
  joints: RagdollJoints;
  weaponBody: planck.Body | null;
  hp: number;
  maxHp: number;
  dead: boolean;
  destroyed: boolean;
  deathTimerSec: number;
  invulnTimerSec: number;
  attackCooldownSec: number;
  bounceCooldownSec: number;
  hopTimerSec: number;
  diveTimerSec: number;
  aiPhase: number;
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
  stunTimerSec: number;
  airJumpsRemaining: number;
  bossActionState: BossActionState;
  bossActionKind: BossActionKind;
  bossActionTimerSec: number;
  bossCooldownSec: number;
  bossAttackCursor: number;
  bossChargeDir: number;
  /** -1/1 while committed to walking off a platform edge, 0 otherwise. */
  platformDropDir: number;
  /** Week 7 hotfix: detect an enemy that is not moving and nudge it loose. */
  aiStuckTimerSec: number;
  aiStuckAnchorX: number;
  aiStuckAnchorY: number;
}

export interface CreateRagdollOptions {
  fighterId: number;
  isPlayer: boolean;
  spawnX: number;
  spawnY: number;
  withWeapon: boolean;
  archetype?: EnemyArchetypeId;
  scale?: number;
  massScale?: number;
  maxHp?: number;
  weaponSpec?: {
    reachM: number;
    widthM: number;
    massKg: number;
  };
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
const WEAPON_OFFSET_Y = -0.8;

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
  const archetype = options.archetype ?? null;
  const isBoss = archetype !== null && ENEMY_ARCHETYPES[archetype].isBoss;
  const maxHp =
    options.maxHp !== undefined && Number.isFinite(options.maxHp)
      ? options.maxHp
      : isPlayer
        ? PLAYER_MAX_HP
        : 10;

  const groupIndex = -fighterId;
  const categoryBits = isPlayer
    ? COLLISION_CATEGORY.PLAYER
    : COLLISION_CATEGORY.ENEMY;
  const maskBits = isPlayer ? COLLISION_MASK.PLAYER : COLLISION_MASK.ENEMY;

  const linearDamping = 0.35;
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
    friction: 0.45,
    restitution: 0.05,
    filterGroupIndex: groupIndex,
    filterCategoryBits: categoryBits,
    filterMaskBits: maskBits,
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
    filterCategoryBits: categoryBits,
    filterMaskBits: maskBits,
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
    filterCategoryBits: categoryBits,
    filterMaskBits: maskBits,
    userData: { kind: 'fighter', fighterId, part: 'leftArm' } satisfies FixtureTag,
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
    filterCategoryBits: categoryBits,
    filterMaskBits: maskBits,
    userData: { kind: 'fighter', fighterId, part: 'rightArm' } satisfies FixtureTag,
  });

  const legDensity = (LEG_MASS_KG * massScale) / (legW * legH);

  // Left Leg
  const leftLeg = world.createDynamicBody({
    position: new planck.Vec2(
      spawnX - LEG_OFFSET_X * scale,
      spawnY + LEG_OFFSET_Y * scale,
    ),
    linearDamping,
    angularDamping: 1.8,
    allowSleep: false,
  });
  leftLeg.createFixture(new planck.Box(legW * 0.5, legH * 0.5), {
    density: legDensity,
    friction: 0.45,
    restitution: 0.02,
    filterGroupIndex: groupIndex,
    filterCategoryBits: categoryBits,
    filterMaskBits: maskBits,
    userData: { kind: 'fighter', fighterId, part: 'leftLeg' } satisfies FixtureTag,
  });

  // Right Leg
  const rightLeg = world.createDynamicBody({
    position: new planck.Vec2(
      spawnX + LEG_OFFSET_X * scale,
      spawnY + LEG_OFFSET_Y * scale,
    ),
    linearDamping,
    angularDamping: 1.8,
    allowSleep: false,
  });
  rightLeg.createFixture(new planck.Box(legW * 0.5, legH * 0.5), {
    density: legDensity,
    friction: 0.45,
    restitution: 0.02,
    filterGroupIndex: groupIndex,
    filterCategoryBits: categoryBits,
    filterMaskBits: maskBits,
    userData: { kind: 'fighter', fighterId, part: 'rightLeg' } satisfies FixtureTag,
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
    const weaponW = options.weaponSpec?.widthM ?? WEAPON_WIDTH_M;
    const weaponH = options.weaponSpec?.reachM ?? WEAPON_HEIGHT_M;
    const weaponMass = options.weaponSpec?.massKg ?? WEAPON_MASS_KG;
    const weaponOffsetY =
      options.weaponSpec !== undefined
        ? -(0.32 * scale + weaponH * 0.42)
        : WEAPON_OFFSET_Y * scale;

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
    archetype,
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
    hp: maxHp,
    maxHp,
    dead: false,
    destroyed: false,
    deathTimerSec: 0,
    invulnTimerSec: 0,
    attackCooldownSec: 0,
    bounceCooldownSec: 0,
    hopTimerSec: 0,
    diveTimerSec: 0,
    aiPhase: fighterId * 0.85,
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
    stunTimerSec: 0,
    airJumpsRemaining: 0,
    bossActionState: 'idle',
    bossActionKind: 'none',
    bossActionTimerSec: 0,
    bossCooldownSec: isBoss ? BOSS_INITIAL_COOLDOWN_SEC : 0,
    bossAttackCursor: 0,
    bossChargeDir: 1,
    platformDropDir: 0,
    aiStuckTimerSec: 0,
    aiStuckAnchorX: spawnX,
    aiStuckAnchorY: spawnY,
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

export function reconfigureFighterWeapon(
  world: planck.World,
  fighter: RagdollFighter,
  reachM: number,
  widthM: number,
  massKg: number,
): void {
  if (fighter.destroyed || fighter.weaponBody === null) {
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
  const offsetAlongArm = 0.32 * fighter.scale + reachM * 0.42;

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

  const weaponDensity = massKg / (widthM * reachM);
  weaponBody.createFixture(new planck.Box(widthM * 0.5, reachM * 0.5), {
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
  });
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
