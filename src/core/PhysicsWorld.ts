import * as planck from 'planck';
import {
  AIM_SMOOTHING_RATE,
  ARENA_CEILING_Y_M,
  ARENA_FLOOR_Y_M,
  ARENA_HEIGHT_M,
  ARENA_LEFT_WALL_X_M,
  ARENA_PLATFORMS,
  ARENA_RIGHT_WALL_X_M,
  ARENA_WIDTH_M,
  ARM_MASS_KG,
  AUTO_STANDUP_ANGLE_RAD,
  AUTO_STANDUP_TORQUE_MULT,
  BASE_LEG_MOTOR_TORQUE,
  CHEAT_STIFFNESS_DURATION_SEC,
  CHEAT_STIFFNESS_TORQUE_MULT,
  COLLISION_CATEGORY,
  COLLISION_MASK,
  DEFAULT_DUMMY_COUNT,
  DUMMY_SPAWN_XS_M,
  DUMMY_SPAWN_Y_M,
  GRAVITY_Y,
  GROUND_CONTACT_MIN_NORMAL_Y,
  HIP_LIMIT_RAD,
  HIT_COOLDOWN_SEC,
  HIT_STOP_DURATION_MS,
  JUMP_COOLDOWN_SEC,
  LEFT_ARM_MOTOR_TORQUE,
  LEG_HEIGHT_M,
  MAX_ACTIVE_RAGDOLLS,
  MAX_BODY_SPEED_MPS,
  MAX_IMPACT_EVENTS_PER_STEP,
  MIN_WEAPON_IMPACT_SPEED,
  NECK_MOTOR_TORQUE,
  OUTER_WALL_EXTENT_M,
  PLAYER_JUMP_IMPULSE,
  PLAYER_MOVE_IMPULSE,
  PLAYER_MOVE_SPEED_MPS,
  PLAYER_SPAWN_X_M,
  PLAYER_SPAWN_Y_M,
  RIGHT_ARM_AIM_TORQUE,
  RIGHT_ARM_IDLE_TORQUE,
  STRESS_DUMMY_SPAWNS,
  WEAPON_KNOCKBACK_IMPULSE,
  WEAPON_MAX_MOTOR_SPEED,
  WEAPON_PD_KD,
  WEAPON_PD_KP,
} from '../config/constants';
import { createEmptyInputState, InputState } from './InputManager';
import {
  createRagdoll,
  FixtureTag,
  isFixtureTag,
  RagdollFighter,
  RIGHT_SHOULDER_TORSO_LOCAL_X,
  RIGHT_SHOULDER_TORSO_LOCAL_Y,
} from './RagdollFactory';

export interface ImpactEvent {
  worldX: number;
  worldY: number;
  intensity: number;
  targetFighterId: number;
}

export interface PhysicsStepOutput {
  hitStopTriggeredMs: number;
  impactCount: number;
  impacts: readonly ImpactEvent[];
}

export interface PhysicsWorldOptions {
  dummyCount?: number;
  continuousCollision?: boolean;
}

interface PendingImpact {
  weaponBody: planck.Body | null;
  targetBody: planck.Body | null;
  targetFighterId: number;
  worldX: number;
  worldY: number;
}

interface PlanckBodySweep {
  m_sweep?: { a: number; a0: number };
}

function normalizeAngle(angleRad: number): number {
  return Math.atan2(Math.sin(angleRad), Math.cos(angleRad));
}

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

export class PhysicsWorld {
  readonly world: planck.World;
  readonly player: RagdollFighter;
  readonly maxActiveRagdolls = MAX_ACTIVE_RAGDOLLS;
  readonly isStressMode: boolean;

  private readonly _dummies: RagdollFighter[] = [];
  private readonly _fighters: RagdollFighter[] = [];
  readonly dummies: readonly RagdollFighter[] = this._dummies;
  readonly allFighters: readonly RagdollFighter[] = this._fighters;
  private nextFighterId = 2;

  private readonly _input: InputState = createEmptyInputState();
  private readonly _scratchVecA = new planck.Vec2(0, 0);
  private readonly _scratchVecB = new planck.Vec2(0, 0);
  private readonly _scratchManifold = new planck.WorldManifold();

  private readonly _impacts: ImpactEvent[];
  private readonly _pendingImpacts: PendingImpact[];
  private _pendingImpactCount = 0;

  private readonly _stepOutput: PhysicsStepOutput;

  private readonly handleBeginContact = (contact: planck.Contact): void => {
    if (this._pendingImpactCount >= MAX_IMPACT_EVENTS_PER_STEP) {
      return;
    }

    const fixtureA = contact.getFixtureA();
    const fixtureB = contact.getFixtureB();
    const tagA = fixtureA.getUserData();
    const tagB = fixtureB.getUserData();

    if (!isFixtureTag(tagA) || !isFixtureTag(tagB)) {
      return;
    }

    let weaponFixture: planck.Fixture | null = null;
    let targetFixture: planck.Fixture | null = null;
    let targetFighterId = 0;

    if (
      tagA.kind === 'weapon' &&
      tagB.kind === 'fighter' &&
      tagA.fighterId !== tagB.fighterId
    ) {
      weaponFixture = fixtureA;
      targetFixture = fixtureB;
      targetFighterId = tagB.fighterId;
    } else if (
      tagB.kind === 'weapon' &&
      tagA.kind === 'fighter' &&
      tagB.fighterId !== tagA.fighterId
    ) {
      weaponFixture = fixtureB;
      targetFixture = fixtureA;
      targetFighterId = tagA.fighterId;
    }

    if (weaponFixture === null || targetFixture === null) {
      return;
    }

    const weaponBody = weaponFixture.getBody();
    const targetBody = targetFixture.getBody();

    let worldX = 0;
    let worldY = 0;
    const localManifold = contact.getManifold();
    if (localManifold.pointCount > 0) {
      contact.getWorldManifold(this._scratchManifold);
      const pt = this._scratchManifold.points[0];
      if (pt !== undefined) {
        worldX = pt.x;
        worldY = pt.y;
      } else {
        const pA = weaponBody.getPosition();
        const pB = targetBody.getPosition();
        worldX = (pA.x + pB.x) * 0.5;
        worldY = (pA.y + pB.y) * 0.5;
      }
    } else {
      const pA = weaponBody.getPosition();
      const pB = targetBody.getPosition();
      worldX = (pA.x + pB.x) * 0.5;
      worldY = (pA.y + pB.y) * 0.5;
    }

    const slot = this._pendingImpacts[this._pendingImpactCount];
    slot.weaponBody = weaponBody;
    slot.targetBody = targetBody;
    slot.targetFighterId = targetFighterId;
    slot.worldX = worldX;
    slot.worldY = worldY;
    this._pendingImpactCount += 1;
  };

  constructor(options: PhysicsWorldOptions = {}) {
    this.isStressMode = options.continuousCollision === true;

    this.world = new planck.World({
      gravity: new planck.Vec2(0, GRAVITY_Y),
    });

    this._impacts = [];
    this._pendingImpacts = [];
    for (let i = 0; i < MAX_IMPACT_EVENTS_PER_STEP; i++) {
      this._impacts.push({
        worldX: 0,
        worldY: 0,
        intensity: 0,
        targetFighterId: 0,
      });
      this._pendingImpacts.push({
        weaponBody: null,
        targetBody: null,
        targetFighterId: 0,
        worldX: 0,
        worldY: 0,
      });
    }

    this._stepOutput = {
      hitStopTriggeredMs: 0,
      impactCount: 0,
      impacts: this._impacts,
    };

    this.createArenaBounds();

    this.player = createRagdoll(this.world, {
      fighterId: 1,
      isPlayer: true,
      spawnX: PLAYER_SPAWN_X_M,
      spawnY: PLAYER_SPAWN_Y_M,
      withWeapon: true,
    });
    this._fighters.push(this.player);

    const rawDummyCount = options.dummyCount ?? DEFAULT_DUMMY_COUNT;
    const finiteDummyCount = Number.isFinite(rawDummyCount)
      ? Math.trunc(rawDummyCount)
      : DEFAULT_DUMMY_COUNT;
    const requestedDummies = clamp(finiteDummyCount, 0, MAX_ACTIVE_RAGDOLLS - 1);

    const useStressSpawns = requestedDummies > DUMMY_SPAWN_XS_M.length;
    for (let i = 0; i < requestedDummies; i++) {
      const spawnX = useStressSpawns
        ? STRESS_DUMMY_SPAWNS[i].x
        : DUMMY_SPAWN_XS_M[i];
      const spawnY = useStressSpawns
        ? STRESS_DUMMY_SPAWNS[i].y
        : DUMMY_SPAWN_Y_M;
      this.spawnDummy(spawnX, spawnY);
    }

    this.world.on('begin-contact', this.handleBeginContact);
  }

  spawnDummy(spawnX: number, spawnY: number): RagdollFighter | null {
    if (this._fighters.length >= MAX_ACTIVE_RAGDOLLS) {
      return null;
    }
    const fighter = createRagdoll(this.world, {
      fighterId: this.nextFighterId++,
      isPlayer: false,
      spawnX,
      spawnY,
      withWeapon: false,
    });
    this._dummies.push(fighter);
    this._fighters.push(fighter);
    return fighter;
  }

  private createArenaBounds(): void {
    const halfOuter = OUTER_WALL_EXTENT_M * 0.5;
    const halfArenaW = ARENA_WIDTH_M * 0.5;
    const halfSpanW = halfArenaW + OUTER_WALL_EXTENT_M;
    const centerArenaY = ARENA_HEIGHT_M * 0.5;
    const halfSpanH = centerArenaY + OUTER_WALL_EXTENT_M;

    // Floor: inner top surface at y = ARENA_FLOOR_Y_M (1.0), sealed outward by OUTER_WALL_EXTENT_M
    this.createStaticBox(
      halfArenaW,
      ARENA_FLOOR_Y_M - halfOuter,
      halfSpanW,
      halfOuter,
      'ground',
    );
    // Ceiling: inner bottom surface at y = ARENA_CEILING_Y_M (15.0)
    this.createStaticBox(
      halfArenaW,
      ARENA_CEILING_Y_M + halfOuter,
      halfSpanW,
      halfOuter,
      'wall',
    );
    // Left wall: inner right surface at x = ARENA_LEFT_WALL_X_M (1.0)
    this.createStaticBox(
      ARENA_LEFT_WALL_X_M - halfOuter,
      centerArenaY,
      halfOuter,
      halfSpanH,
      'wall',
    );
    // Right wall: inner left surface at x = ARENA_RIGHT_WALL_X_M (29.0)
    this.createStaticBox(
      ARENA_RIGHT_WALL_X_M + halfOuter,
      centerArenaY,
      halfOuter,
      halfSpanH,
      'wall',
    );

    // Jumpable static platforms tagged as ground
    for (let i = 0; i < ARENA_PLATFORMS.length; i++) {
      const p = ARENA_PLATFORMS[i];
      this.createStaticBox(p.centerX, p.centerY, p.width * 0.5, p.height * 0.5, 'ground');
    }
  }

  private createStaticBox(
    centerX: number,
    centerY: number,
    halfW: number,
    halfH: number,
    part: 'ground' | 'wall',
  ): void {
    const body = this.world.createBody({
      type: 'static',
      position: new planck.Vec2(centerX, centerY),
    });
    body.createFixture(new planck.Box(halfW, halfH), {
      friction: part === 'ground' ? 0.5 : 0.2,
      restitution: 0.05,
      filterGroupIndex: 0,
      filterCategoryBits: COLLISION_CATEGORY.WORLD,
      filterMaskBits: COLLISION_MASK.WORLD,
      userData: { kind: 'world', fighterId: 0, part } satisfies FixtureTag,
    });
  }

  applyInput(input: Readonly<InputState>): void {
    this._input.moveX = input.moveX;
    this._input.jumpPressed = input.jumpPressed;
    this._input.aimAngleRad = input.aimAngleRad;
    this._input.aimActive = input.aimActive;
    this._input.swingTriggered = input.swingTriggered;
    this._input.isTouchActive = input.isTouchActive;
    this._input.pointerWorldX = input.pointerWorldX;
    this._input.pointerWorldY = input.pointerWorldY;
  }

  step(
    dtSec: number,
    velocityIterations: number,
    positionIterations: number,
  ): Readonly<PhysicsStepOutput> {
    this._stepOutput.hitStopTriggeredMs = 0;
    this._stepOutput.impactCount = 0;
    this._pendingImpactCount = 0;

    for (let i = 0; i < this.allFighters.length; i++) {
      const fighter = this.allFighters[i];
      if (fighter.hitCooldownSec > 0) {
        fighter.hitCooldownSec = Math.max(0, fighter.hitCooldownSec - dtSec);
      }
      if (fighter.jumpCooldownSec > 0) {
        fighter.jumpCooldownSec = Math.max(0, fighter.jumpCooldownSec - dtSec);
      }
      if (fighter.cheatStiffnessTimerSec > 0) {
        fighter.cheatStiffnessTimerSec = Math.max(
          0,
          fighter.cheatStiffnessTimerSec - dtSec,
        );
      }
      if (fighter.swingBoostTimerSec > 0) {
        fighter.swingBoostTimerSec = Math.max(
          0,
          fighter.swingBoostTimerSec - dtSec,
        );
      }

      this.updateGrounded(fighter);

      if (fighter.isPlayer) {
        this.updatePlayerControls(fighter, dtSec);
      } else if (this.isStressMode) {
        this.updateStressDummyMovement(fighter, dtSec);
      } else {
        this.updateBalance(fighter, 0);
      }
    }

    // Consume one-shot input flags after applying to player
    this._input.jumpPressed = false;
    this._input.swingTriggered = false;

    this.world.step(dtSec, velocityIterations, positionIterations);

    this.resolvePendingImpacts();
    this.enforceBoundaryContainment();

    return this._stepOutput;
  }

  private hasWorldContact(body: planck.Body): boolean {
    for (let ce = body.getContactList(); ce !== null; ce = ce.next) {
      if (!ce.contact.isTouching()) {
        continue;
      }
      const tagA = ce.contact.getFixtureA().getUserData();
      const tagB = ce.contact.getFixtureB().getUserData();
      if (
        (isFixtureTag(tagA) && tagA.kind === 'world') ||
        (isFixtureTag(tagB) && tagB.kind === 'world')
      ) {
        return true;
      }
    }
    return false;
  }

  private hasGroundContact(body: planck.Body): boolean {
    if (body.getLinearVelocity().y > 1.5) {
      return false;
    }
    for (let ce = body.getContactList(); ce !== null; ce = ce.next) {
      if (!ce.contact.isTouching()) {
        continue;
      }
      const tagA = ce.contact.getFixtureA().getUserData();
      const tagB = ce.contact.getFixtureB().getUserData();
      const aIsGround =
        isFixtureTag(tagA) && tagA.kind === 'world' && tagA.part === 'ground';
      const bIsGround =
        isFixtureTag(tagB) && tagB.kind === 'world' && tagB.part === 'ground';
      if (!aIsGround && !bIsGround) {
        continue;
      }
      if (ce.contact.getManifold().pointCount <= 0) {
        continue;
      }
      ce.contact.getWorldManifold(this._scratchManifold);
      const normalY = this._scratchManifold.normal.y;
      if (aIsGround && !bIsGround && normalY > GROUND_CONTACT_MIN_NORMAL_Y) {
        return true;
      }
      if (bIsGround && !aIsGround && normalY < -GROUND_CONTACT_MIN_NORMAL_Y) {
        return true;
      }
    }
    return false;
  }

  private isLegOnPlatformTop(legBody: planck.Body): boolean {
    const pos = legBody.getPosition();
    const vel = legBody.getLinearVelocity();
    if (vel.y > 0.5) {
      return false;
    }
    const legBottomY = pos.y - LEG_HEIGHT_M * 0.5;
    for (let i = 0; i < ARENA_PLATFORMS.length; i++) {
      const p = ARENA_PLATFORMS[i];
      const halfW = p.width * 0.5;
      const topY = p.centerY + p.height * 0.5;
      if (
        pos.x >= p.centerX - halfW &&
        pos.x <= p.centerX + halfW &&
        legBottomY >= topY - 0.05 &&
        legBottomY <= topY + 0.08
      ) {
        return true;
      }
    }
    return false;
  }

  private updateGrounded(fighter: RagdollFighter): void {
    if (
      this.hasGroundContact(fighter.bodies.leftLeg) ||
      this.hasGroundContact(fighter.bodies.rightLeg) ||
      this.isLegOnPlatformTop(fighter.bodies.leftLeg) ||
      this.isLegOnPlatformTop(fighter.bodies.rightLeg)
    ) {
      fighter.grounded = true;
      return;
    }
    const leftY = fighter.bodies.leftLeg.getPosition().y;
    const rightY = fighter.bodies.rightLeg.getPosition().y;
    fighter.grounded =
      leftY <= ARENA_FLOOR_Y_M + 0.55 || rightY <= ARENA_FLOOR_Y_M + 0.55;
  }

  private updatePlayerControls(fighter: RagdollFighter, dtSec: number): void {
    const moveX = clamp(this._input.moveX, -1, 1);

    if (Math.abs(moveX) > 0.01) {
      fighter.cheatStiffnessTimerSec = CHEAT_STIFFNESS_DURATION_SEC;
      fighter.walkPhase += dtSec * 12 * Math.abs(moveX);

      const torso = fighter.bodies.torso;
      const vel = torso.getLinearVelocity();
      const targetVx = moveX * PLAYER_MOVE_SPEED_MPS;
      const deltaVx = targetVx - vel.x;
      const impulseX = clamp(deltaVx * 0.65, -PLAYER_MOVE_IMPULSE, PLAYER_MOVE_IMPULSE);

      torso.applyLinearImpulse(
        this._scratchVecA.set(impulseX, 0),
        torso.getWorldCenter(),
        true,
      );
    } else {
      fighter.walkPhase = 0;
    }

    if (
      this._input.jumpPressed &&
      fighter.grounded &&
      fighter.jumpCooldownSec <= 0
    ) {
      const torso = fighter.bodies.torso;
      torso.applyLinearImpulse(
        this._scratchVecA.set(0, PLAYER_JUMP_IMPULSE),
        torso.getWorldCenter(),
        true,
      );
      fighter.jumpCooldownSec = JUMP_COOLDOWN_SEC;
      fighter.grounded = false;
    }

    this.updateBalance(fighter, moveX);
    this.updateWeaponAim(fighter, dtSec);
  }

  private updateStressDummyMovement(fighter: RagdollFighter, dtSec: number): void {
    const torso = fighter.bodies.torso;
    const pos = torso.getPosition();
    const playerX = this.player.bodies.torso.getPosition().x;
    const dx = playerX - pos.x;

    const desiredOffset = ((fighter.fighterId % 3) - 1) * 0.7;
    const targetDx = dx + desiredOffset;
    const moveX =
      targetDx > 0.35
        ? 0.85
        : targetDx < -0.35
          ? -0.85
          : fighter.fighterId % 2 === 0
            ? 0.45
            : -0.45;

    fighter.cheatStiffnessTimerSec = CHEAT_STIFFNESS_DURATION_SEC;
    fighter.walkPhase += dtSec * 10;

    const vel = torso.getLinearVelocity();
    const targetVx = moveX * (PLAYER_MOVE_SPEED_MPS * 0.78);
    const deltaVx = targetVx - vel.x;
    const impulseX = clamp(
      deltaVx * 0.55,
      -PLAYER_MOVE_IMPULSE * 0.85,
      PLAYER_MOVE_IMPULSE * 0.85,
    );

    torso.applyLinearImpulse(
      this._scratchVecA.set(impulseX, 0),
      torso.getWorldCenter(),
      true,
    );

    if (
      fighter.grounded &&
      fighter.jumpCooldownSec <= 0 &&
      Math.sin(fighter.walkPhase * 0.25 + fighter.fighterId * 1.3) > 0.96
    ) {
      torso.applyLinearImpulse(
        this._scratchVecA.set(0, PLAYER_JUMP_IMPULSE * 0.75),
        torso.getWorldCenter(),
        true,
      );
      fighter.jumpCooldownSec = JUMP_COOLDOWN_SEC * 4;
      fighter.grounded = false;
    }

    this.updateBalance(fighter, moveX);
  }

  private updateBalance(fighter: RagdollFighter, moveX: number): void {
    const torso = fighter.bodies.torso;
    const torsoAngle = normalizeAngle(torso.getAngle());
    const torsoAngVel = torso.getAngularVelocity();
    const isNearUpright = Math.abs(torsoAngle) < AUTO_STANDUP_ANGLE_RAD;

    // Upright PD torque on Torso
    const kp = isNearUpright ? 115 : 125;
    const kd = isNearUpright ? 16 : 14;
    const rawTorque = -kp * torsoAngle - kd * torsoAngVel;
    const maxTorsoTorque = isNearUpright ? 85 : 120;
    torso.applyTorque(clamp(rawTorque, -maxTorsoTorque, maxTorsoTorque), true);

    // Leg hip motors (with Auto-Standup & Cheat-Stiffness multipliers)
    let legTorque = BASE_LEG_MOTOR_TORQUE;
    if (isNearUpright) {
      legTorque *= AUTO_STANDUP_TORQUE_MULT;
    }
    if (fighter.cheatStiffnessTimerSec > 0) {
      legTorque *= CHEAT_STIFFNESS_TORQUE_MULT;
    }

    const stride =
      Math.abs(moveX) > 0.05 ? Math.sin(fighter.walkPhase) * 0.42 : 0;
    const targetLeftHip = clamp(
      -torsoAngle * 0.35 + stride,
      -HIP_LIMIT_RAD,
      HIP_LIMIT_RAD,
    );
    const targetRightHip = clamp(
      -torsoAngle * 0.35 - stride,
      -HIP_LIMIT_RAD,
      HIP_LIMIT_RAD,
    );

    const leftHipErr = targetLeftHip - fighter.joints.leftHip.getJointAngle();
    const rightHipErr = targetRightHip - fighter.joints.rightHip.getJointAngle();

    fighter.joints.leftHip.setMaxMotorTorque(legTorque);
    fighter.joints.leftHip.setMotorSpeed(clamp(leftHipErr * 10, -10, 10));

    fighter.joints.rightHip.setMaxMotorTorque(legTorque);
    fighter.joints.rightHip.setMotorSpeed(clamp(rightHipErr * 10, -10, 10));

    // Neck motor keeps head upright with playful wobble
    const neckErr = -fighter.joints.neck.getJointAngle();
    fighter.joints.neck.setMaxMotorTorque(NECK_MOTOR_TORQUE);
    fighter.joints.neck.setMotorSpeed(clamp(neckErr * 8, -8, 8));

    // Left arm hangs naturally with light damping motor
    const leftArmErr = -fighter.joints.leftShoulder.getJointAngle();
    fighter.joints.leftShoulder.setMaxMotorTorque(LEFT_ARM_MOTOR_TORQUE);
    fighter.joints.leftShoulder.setMotorSpeed(clamp(leftArmErr * 6, -6, 6));

    // Non-player fighters (dummies) also return right arm to natural rest pose
    if (!fighter.isPlayer) {
      const rightArmErr = -fighter.joints.rightShoulder.getJointAngle();
      fighter.joints.rightShoulder.setMaxMotorTorque(LEFT_ARM_MOTOR_TORQUE);
      fighter.joints.rightShoulder.setMotorSpeed(clamp(rightArmErr * 6, -6, 6));
    }
  }

  private updateWeaponAim(fighter: RagdollFighter, dtSec: number): void {
    const torso = fighter.bodies.torso;
    const torsoPos = torso.getPosition();
    const torsoAngle = torso.getAngle();

    let aimAngleRad = this._input.aimAngleRad;
    if (!this._input.isTouchActive) {
      const cos = Math.cos(torsoAngle);
      const sin = Math.sin(torsoAngle);
      const shoulderWorldX =
        torsoPos.x +
        (RIGHT_SHOULDER_TORSO_LOCAL_X * cos - RIGHT_SHOULDER_TORSO_LOCAL_Y * sin);
      const shoulderWorldY =
        torsoPos.y +
        (RIGHT_SHOULDER_TORSO_LOCAL_X * sin + RIGHT_SHOULDER_TORSO_LOCAL_Y * cos);
      aimAngleRad = Math.atan2(
        this._input.pointerWorldY - shoulderWorldY,
        this._input.pointerWorldX - shoulderWorldX,
      );
    }

    const rawTarget = normalizeAngle(aimAngleRad + Math.PI * 0.5 - torsoAngle);
    if (!fighter.aimInitialized) {
      fighter.smoothedAimAngleRad = rawTarget;
      fighter.aimInitialized = true;
    } else {
      const alpha = 1 - Math.exp(-AIM_SMOOTHING_RATE * dtSec);
      fighter.smoothedAimAngleRad = normalizeAngle(
        fighter.smoothedAimAngleRad +
          normalizeAngle(rawTarget - fighter.smoothedAimAngleRad) * alpha,
      );
    }

    const currentJointAngle = normalizeAngle(
      fighter.joints.rightShoulder.getJointAngle(),
    );
    const err = normalizeAngle(fighter.smoothedAimAngleRad - currentJointAngle);
    const relAngVel =
      fighter.bodies.rightArm.getAngularVelocity() - torso.getAngularVelocity();

    if (this._input.swingTriggered) {
      fighter.swingDir =
        Math.abs(err) >= 0.08
          ? err >= 0
            ? 1
            : -1
          : relAngVel >= 0
            ? 1
            : -1;
      fighter.swingBoostTimerSec = 0.09;
      fighter.bodies.rightArm.applyAngularImpulse(
        fighter.swingDir * ARM_MASS_KG * 4.5,
        true,
      );
    }

    const isBoosted =
      this._input.aimActive ||
      this._input.swingTriggered ||
      fighter.swingBoostTimerSec > 0;

    if (isBoosted) {
      const boostAdd = fighter.swingBoostTimerSec > 0 ? fighter.swingDir * 6.0 : 0;
      const speed = clamp(
        err * (WEAPON_PD_KP * 1.35) - relAngVel * WEAPON_PD_KD + boostAdd,
        -WEAPON_MAX_MOTOR_SPEED,
        WEAPON_MAX_MOTOR_SPEED,
      );
      fighter.joints.rightShoulder.setMaxMotorTorque(RIGHT_ARM_AIM_TORQUE);
      fighter.joints.rightShoulder.setMotorSpeed(speed);
    } else {
      const speed = clamp(
        err * WEAPON_PD_KP - relAngVel * (WEAPON_PD_KD * 1.4),
        -18,
        18,
      );
      const idleTorque =
        fighter.weaponBody !== null && this.hasWorldContact(fighter.weaponBody)
          ? 4
          : RIGHT_ARM_IDLE_TORQUE;
      fighter.joints.rightShoulder.setMaxMotorTorque(idleTorque);
      fighter.joints.rightShoulder.setMotorSpeed(speed);
    }
  }

  private findFighterById(fighterId: number): RagdollFighter | null {
    for (let i = 0; i < this.allFighters.length; i++) {
      if (this.allFighters[i].fighterId === fighterId) {
        return this.allFighters[i];
      }
    }
    return null;
  }

  private resolvePendingImpacts(): void {
    const attackerTorsoPos = this.player.bodies.torso.getPosition();

    for (let i = 0; i < this._pendingImpactCount; i++) {
      const pending = this._pendingImpacts[i];
      const weaponBody = pending.weaponBody;
      const targetBody = pending.targetBody;
      if (weaponBody === null || targetBody === null) {
        continue;
      }

      const targetFighter = this.findFighterById(pending.targetFighterId);
      if (targetFighter === null || targetFighter.hitCooldownSec > 0) {
        continue;
      }

      const wCenter = weaponBody.getWorldCenter();
      const wLinVel = weaponBody.getLinearVelocity();
      const wAngVel = weaponBody.getAngularVelocity();
      const rx = pending.worldX - wCenter.x;
      const ry = pending.worldY - wCenter.y;
      const weaponPointVx = wLinVel.x - wAngVel * ry;
      const weaponPointVy = wLinVel.y + wAngVel * rx;

      const targetVel = targetBody.getLinearVelocity();
      const relVx = weaponPointVx - targetVel.x;
      const relVy = weaponPointVy - targetVel.y;
      const relSpeed = Math.hypot(relVx, relVy);

      if (relSpeed < MIN_WEAPON_IMPACT_SPEED) {
        continue;
      }

      const targetTorso = targetFighter.bodies.torso;
      const targetTorsoPos = targetTorso.getPosition();
      let dirX = targetTorsoPos.x - attackerTorsoPos.x;
      let dirY = targetTorsoPos.y - attackerTorsoPos.y + 0.35;

      // Blend weapon velocity direction for authentic swing angle knockback
      if (relSpeed > 0.001) {
        dirX = dirX * 0.55 + (relVx / relSpeed) * 0.45;
        dirY = dirY * 0.55 + (relVy / relSpeed) * 0.45 + 0.25;
      }

      const dirLen = Math.hypot(dirX, dirY);
      if (dirLen > 0.0001) {
        dirX /= dirLen;
        dirY /= dirLen;
      } else {
        dirX = 1;
        dirY = 0.35;
      }

      const speedScale = clamp(relSpeed / 3.5, 1.0, 2.8);
      const impulseMag = WEAPON_KNOCKBACK_IMPULSE * speedScale;

      targetTorso.applyLinearImpulse(
        this._scratchVecB.set(dirX * impulseMag, dirY * impulseMag),
        targetTorso.getWorldCenter(),
        true,
      );
      targetBody.applyLinearImpulse(
        this._scratchVecB.set(dirX * impulseMag * 0.35, dirY * impulseMag * 0.35),
        this._scratchVecA.set(pending.worldX, pending.worldY),
        true,
      );

      targetFighter.hitCooldownSec = HIT_COOLDOWN_SEC;
      targetFighter.knockCount += 1;

      const outIdx = this._stepOutput.impactCount;
      if (outIdx < MAX_IMPACT_EVENTS_PER_STEP) {
        const outImpact = this._impacts[outIdx];
        outImpact.worldX = pending.worldX;
        outImpact.worldY = pending.worldY;
        outImpact.intensity = clamp(relSpeed / 10, 0.4, 2.0);
        outImpact.targetFighterId = targetFighter.fighterId;
        this._stepOutput.impactCount = outIdx + 1;
      }

      this._stepOutput.hitStopTriggeredMs = HIT_STOP_DURATION_MS;
    }

    this._pendingImpactCount = 0;
  }

  private containBody(body: planck.Body, inset: number): void {
    const vel = body.getLinearVelocity();
    let vx = vel.x;
    let vy = vel.y;

    const speedSq = vx * vx + vy * vy;
    const maxSpeedSq = MAX_BODY_SPEED_MPS * MAX_BODY_SPEED_MPS;
    if (speedSq > maxSpeedSq) {
      const scale = MAX_BODY_SPEED_MPS / Math.sqrt(speedSq);
      vx *= scale;
      vy *= scale;
      body.setLinearVelocity(this._scratchVecA.set(vx, vy));
    }

    const pos = body.getPosition();
    const minX = ARENA_LEFT_WALL_X_M + inset;
    const maxX = ARENA_RIGHT_WALL_X_M - inset;
    const minY = ARENA_FLOOR_Y_M + inset;
    const maxY = ARENA_CEILING_Y_M - inset;

    let clampedX = pos.x;
    let clampedY = pos.y;
    let clamped = false;

    if (clampedX < minX) {
      clampedX = minX;
      if (vx < 0) vx = 0;
      clamped = true;
    } else if (clampedX > maxX) {
      clampedX = maxX;
      if (vx > 0) vx = 0;
      clamped = true;
    }

    if (clampedY < minY) {
      clampedY = minY;
      if (vy < 0) vy = 0;
      clamped = true;
    } else if (clampedY > maxY) {
      clampedY = maxY;
      if (vy > 0) vy = 0;
      clamped = true;
    }

    if (clamped) {
      const prevAngle = body.getAngle();
      body.setTransform(
        this._scratchVecA.set(clampedX, clampedY),
        prevAngle,
      );
      const sweep = (body as unknown as PlanckBodySweep).m_sweep;
      if (sweep !== undefined) {
        sweep.a = prevAngle;
        sweep.a0 = prevAngle;
      }
      body.setLinearVelocity(this._scratchVecB.set(vx, vy));
    }
  }

  private enforceBoundaryContainment(): void {
    for (let i = 0; i < this._fighters.length; i++) {
      const f = this._fighters[i];
      const b = f.bodies;
      this.containBody(b.head, 0.28);
      this.containBody(b.torso, 0.28);
      this.containBody(b.leftArm, 0.14);
      this.containBody(b.rightArm, 0.14);
      this.containBody(b.leftLeg, 0.14);
      this.containBody(b.rightLeg, 0.14);
      if (f.weaponBody !== null) {
        this.containBody(f.weaponBody, 0.08);
      }
    }
  }

  resetArena(): void {
    this._pendingImpactCount = 0;
    this._stepOutput.hitStopTriggeredMs = 0;
    this._stepOutput.impactCount = 0;

    for (let i = 0; i < this.allFighters.length; i++) {
      const f = this.allFighters[i];
      const sx = f.spawnX;
      const sy = f.spawnY;

      this.resetBody(f.bodies.torso, sx, sy);
      this.resetBody(f.bodies.head, sx, sy + 0.84);
      this.resetBody(f.bodies.leftArm, sx - 0.36, sy);
      this.resetBody(f.bodies.rightArm, sx + 0.36, sy);
      this.resetBody(f.bodies.leftLeg, sx - 0.18, sy - 0.86);
      this.resetBody(f.bodies.rightLeg, sx + 0.18, sy - 0.86);
      if (f.weaponBody !== null) {
        this.resetBody(f.weaponBody, sx + 0.36, sy - 0.8);
      }

      f.cheatStiffnessTimerSec = 0;
      f.hitCooldownSec = 0;
      f.jumpCooldownSec = 0;
      f.grounded = false;
      f.knockCount = 0;
      f.walkPhase = 0;
      f.swingBoostTimerSec = 0;
      f.swingDir = 1;
      f.smoothedAimAngleRad = 0;
      f.aimInitialized = false;
    }
  }

  private resetBody(body: planck.Body, x: number, y: number): void {
    body.setTransform(this._scratchVecA.set(x, y), 0);
    body.setLinearVelocity(this._scratchVecB.set(0, 0));
    body.setAngularVelocity(0);
    body.setAwake(true);
  }

  getBodySnapshotCount(): number {
    return this.world.getBodyCount();
  }
}
