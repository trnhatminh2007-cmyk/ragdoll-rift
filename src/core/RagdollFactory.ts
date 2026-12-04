import * as planck from 'planck';
import {
  ARM_HEIGHT_M,
  ARM_MASS_KG,
  ARM_WIDTH_M,
  BASE_LEG_MOTOR_TORQUE,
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

export interface FixtureTag {
  kind: 'fighter' | 'weapon' | 'world';
  fighterId: number;
  part: RagdollPartName | 'weapon' | 'ground' | 'wall';
}

export function isFixtureTag(value: unknown): value is FixtureTag {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const obj = value as Record<string, unknown>;
  const kind = obj.kind;
  const fighterId = obj.fighterId;
  const part = obj.part;

  if (kind !== 'fighter' && kind !== 'weapon' && kind !== 'world') {
    return false;
  }
  if (typeof fighterId !== 'number' || !Number.isFinite(fighterId)) {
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
    part === 'wall'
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
  spawnX: number;
  spawnY: number;
  bodies: Record<RagdollPartName, planck.Body>;
  joints: RagdollJoints;
  weaponBody: planck.Body | null;
  cheatStiffnessTimerSec: number;
  hitCooldownSec: number;
  jumpCooldownSec: number;
  grounded: boolean;
  knockCount: number;
  walkPhase: number;
  swingBoostTimerSec: number;
  swingDir: number;
  smoothedAimAngleRad: number;
  aimInitialized: boolean;
}

export interface CreateRagdollOptions {
  fighterId: number;
  isPlayer: boolean;
  spawnX: number;
  spawnY: number;
  withWeapon: boolean;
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
  const groupIndex = -fighterId;
  const categoryBits = isPlayer
    ? COLLISION_CATEGORY.PLAYER
    : COLLISION_CATEGORY.ENEMY;
  const maskBits = isPlayer ? COLLISION_MASK.PLAYER : COLLISION_MASK.ENEMY;

  const linearDamping = 0.35;
  const angularDamping = 1.6;

  // Torso
  const torso = world.createDynamicBody({
    position: new planck.Vec2(spawnX, spawnY),
    bullet: true,
    linearDamping,
    angularDamping,
    allowSleep: false,
  });
  const torsoDensity = TORSO_MASS_KG / (TORSO_WIDTH_M * TORSO_HEIGHT_M);
  torso.createFixture(
    new planck.Box(TORSO_WIDTH_M * 0.5, TORSO_HEIGHT_M * 0.5),
    {
      density: torsoDensity,
      friction: 0.45,
      restitution: 0.05,
      filterGroupIndex: groupIndex,
      filterCategoryBits: categoryBits,
      filterMaskBits: maskBits,
      userData: { kind: 'fighter', fighterId, part: 'torso' } satisfies FixtureTag,
    },
  );

  // Head
  const head = world.createDynamicBody({
    position: new planck.Vec2(spawnX, spawnY + HEAD_OFFSET_Y),
    linearDamping,
    angularDamping,
    allowSleep: false,
  });
  const headDensity = HEAD_MASS_KG / (Math.PI * HEAD_RADIUS_M * HEAD_RADIUS_M);
  head.createFixture(new planck.Circle(HEAD_RADIUS_M), {
    density: headDensity,
    friction: 0.35,
    restitution: 0.1,
    filterGroupIndex: groupIndex,
    filterCategoryBits: categoryBits,
    filterMaskBits: maskBits,
    userData: { kind: 'fighter', fighterId, part: 'head' } satisfies FixtureTag,
  });

  const armDensity = ARM_MASS_KG / (ARM_WIDTH_M * ARM_HEIGHT_M);

  // Left Arm
  const leftArm = world.createDynamicBody({
    position: new planck.Vec2(spawnX - ARM_OFFSET_X, spawnY + ARM_OFFSET_Y),
    linearDamping: 0.25,
    angularDamping: 1.0,
    allowSleep: false,
  });
  leftArm.createFixture(
    new planck.Box(ARM_WIDTH_M * 0.5, ARM_HEIGHT_M * 0.5),
    {
      density: armDensity,
      friction: 0.3,
      restitution: 0.05,
      filterGroupIndex: groupIndex,
      filterCategoryBits: categoryBits,
      filterMaskBits: maskBits,
      userData: { kind: 'fighter', fighterId, part: 'leftArm' } satisfies FixtureTag,
    },
  );

  // Right Arm (weapon hand)
  const rightArm = world.createDynamicBody({
    position: new planck.Vec2(spawnX + ARM_OFFSET_X, spawnY + ARM_OFFSET_Y),
    linearDamping: 0.25,
    angularDamping: 0.9,
    allowSleep: false,
  });
  rightArm.createFixture(
    new planck.Box(ARM_WIDTH_M * 0.5, ARM_HEIGHT_M * 0.5),
    {
      density: armDensity,
      friction: 0.3,
      restitution: 0.05,
      filterGroupIndex: groupIndex,
      filterCategoryBits: categoryBits,
      filterMaskBits: maskBits,
      userData: { kind: 'fighter', fighterId, part: 'rightArm' } satisfies FixtureTag,
    },
  );

  const legDensity = LEG_MASS_KG / (LEG_WIDTH_M * LEG_HEIGHT_M);

  // Left Leg
  const leftLeg = world.createDynamicBody({
    position: new planck.Vec2(spawnX - LEG_OFFSET_X, spawnY + LEG_OFFSET_Y),
    linearDamping,
    angularDamping: 1.8,
    allowSleep: false,
  });
  leftLeg.createFixture(
    new planck.Box(LEG_WIDTH_M * 0.5, LEG_HEIGHT_M * 0.5),
    {
      density: legDensity,
      friction: 0.45,
      restitution: 0.02,
      filterGroupIndex: groupIndex,
      filterCategoryBits: categoryBits,
      filterMaskBits: maskBits,
      userData: { kind: 'fighter', fighterId, part: 'leftLeg' } satisfies FixtureTag,
    },
  );

  // Right Leg
  const rightLeg = world.createDynamicBody({
    position: new planck.Vec2(spawnX + LEG_OFFSET_X, spawnY + LEG_OFFSET_Y),
    linearDamping,
    angularDamping: 1.8,
    allowSleep: false,
  });
  rightLeg.createFixture(
    new planck.Box(LEG_WIDTH_M * 0.5, LEG_HEIGHT_M * 0.5),
    {
      density: legDensity,
      friction: 0.45,
      restitution: 0.02,
      filterGroupIndex: groupIndex,
      filterCategoryBits: categoryBits,
      filterMaskBits: maskBits,
      userData: { kind: 'fighter', fighterId, part: 'rightLeg' } satisfies FixtureTag,
    },
  );

  // RevoluteJoints
  const neck = mustCreateJoint(
    world,
    new planck.RevoluteJoint(
      {
        enableLimit: true,
        lowerAngle: -NECK_LIMIT_RAD,
        upperAngle: NECK_LIMIT_RAD,
        enableMotor: true,
        maxMotorTorque: NECK_MOTOR_TORQUE,
        motorSpeed: 0,
      },
      torso,
      head,
      new planck.Vec2(spawnX, spawnY + NECK_TORSO_LOCAL_Y),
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
        maxMotorTorque: LEFT_ARM_MOTOR_TORQUE,
        motorSpeed: 0,
      },
      torso,
      leftArm,
      new planck.Vec2(
        spawnX + LEFT_SHOULDER_TORSO_LOCAL_X,
        spawnY + LEFT_SHOULDER_TORSO_LOCAL_Y,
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
        maxMotorTorque: RIGHT_ARM_IDLE_TORQUE,
        motorSpeed: 0,
      },
      torso,
      rightArm,
      new planck.Vec2(
        spawnX + RIGHT_SHOULDER_TORSO_LOCAL_X,
        spawnY + RIGHT_SHOULDER_TORSO_LOCAL_Y,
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
        maxMotorTorque: BASE_LEG_MOTOR_TORQUE,
        motorSpeed: 0,
      },
      torso,
      leftLeg,
      new planck.Vec2(spawnX - HIP_TORSO_LOCAL_X, spawnY + HIP_TORSO_LOCAL_Y),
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
        maxMotorTorque: BASE_LEG_MOTOR_TORQUE,
        motorSpeed: 0,
      },
      torso,
      rightLeg,
      new planck.Vec2(spawnX + HIP_TORSO_LOCAL_X, spawnY + HIP_TORSO_LOCAL_Y),
    ),
  );

  // Optional weapon attached to RightArm
  let weaponBody: planck.Body | null = null;
  let weaponJoint: planck.WeldJoint | null = null;

  if (withWeapon) {
    weaponBody = world.createDynamicBody({
      position: new planck.Vec2(spawnX + ARM_OFFSET_X, spawnY + WEAPON_OFFSET_Y),
      bullet: true,
      linearDamping: 0.15,
      angularDamping: 0.35,
      allowSleep: false,
    });
    const weaponDensity = WEAPON_MASS_KG / (WEAPON_WIDTH_M * WEAPON_HEIGHT_M);
    weaponBody.createFixture(
      new planck.Box(WEAPON_WIDTH_M * 0.5, WEAPON_HEIGHT_M * 0.5),
      {
        density: weaponDensity,
        friction: 0.2,
        restitution: 0.25,
        filterGroupIndex: groupIndex,
        filterCategoryBits: COLLISION_CATEGORY.WEAPON,
        filterMaskBits: COLLISION_MASK.WEAPON,
        userData: { kind: 'weapon', fighterId, part: 'weapon' } satisfies FixtureTag,
      },
    );

    weaponJoint = mustCreateJoint(
      world,
      new planck.WeldJoint(
        {
          frequencyHz: 0,
          dampingRatio: 0,
        },
        rightArm,
        weaponBody,
        new planck.Vec2(spawnX + ARM_OFFSET_X, spawnY - 0.32),
      ),
    );
  }

  return {
    fighterId,
    isPlayer,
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
    cheatStiffnessTimerSec: 0,
    hitCooldownSec: 0,
    jumpCooldownSec: 0,
    grounded: false,
    knockCount: 0,
    walkPhase: 0,
    swingBoostTimerSec: 0,
    swingDir: 1,
    smoothedAimAngleRad: 0,
    aimInitialized: false,
  };
}
