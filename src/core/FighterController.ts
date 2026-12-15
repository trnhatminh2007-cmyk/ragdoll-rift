import type * as planck from 'planck';
import {
  AIM_SMOOTHING_RATE,
  ARM_MASS_KG,
  AUTO_AIM_SMOOTHING_MULT,
  AUTO_AIM_WOBBLE_PRIMARY_RAD,
  AUTO_AIM_WOBBLE_SECONDARY_RAD,
  AUTO_STANDUP_ANGLE_RAD,
  AUTO_STANDUP_TORQUE_MULT,
  BASE_LEG_MOTOR_TORQUE,
  CHEAT_STIFFNESS_DURATION_SEC,
  CHEAT_STIFFNESS_TORQUE_MULT,
  GROUND_CONTACT_MIN_NORMAL_Y,
  HIP_LIMIT_RAD,
  JUMP_COOLDOWN_SEC,
  LEFT_ARM_MOTOR_TORQUE,
  LEG_HEIGHT_M,
  NECK_MOTOR_TORQUE,
  PLAYER_JUMP_IMPULSE,
  PLAYER_MOVE_IMPULSE,
  PLAYER_MOVE_SPEED_MPS,
  RIGHT_ARM_AIM_TORQUE,
  RIGHT_ARM_IDLE_TORQUE,
  SWING_CONTACT_WINDOW_SEC,
  WEAPON_MAX_MOTOR_SPEED,
  WEAPON_PD_KD,
  WEAPON_PD_KP,
} from '../config/constants';
import {
  isFixtureTag,
  type RagdollFighter,
  RIGHT_SHOULDER_TORSO_LOCAL_X,
  RIGHT_SHOULDER_TORSO_LOCAL_Y,
} from './RagdollFactory';
import type { InputState } from './InputManager';
import type { PhysicsWorldContext } from './PhysicsWorldContext';
import { clamp, normalizeAngle } from './MathUtils';
import { pushHazardEvent } from './StepEvents';
import { skillActPoseOffset } from './SkillChoreography';

export function hasWorldContact(
  _ctx: PhysicsWorldContext,
  body: planck.Body,
): boolean {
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

export function hasGroundContact(
  ctx: PhysicsWorldContext,
  body: planck.Body,
): boolean {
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
    ce.contact.getWorldManifold(ctx._scratchManifold);
    const normalY = ctx._scratchManifold.normal.y;
    if (aIsGround && !bIsGround && normalY > GROUND_CONTACT_MIN_NORMAL_Y) {
      return true;
    }
    if (bIsGround && !aIsGround && normalY < -GROUND_CONTACT_MIN_NORMAL_Y) {
      return true;
    }
  }
  return false;
}

export function isLegOnPlatformTop(
  ctx: PhysicsWorldContext,
  legBody: planck.Body,
  scale: number,
): boolean {
  const pos = legBody.getPosition();
  const vel = legBody.getLinearVelocity();
  if (vel.y > 0.5) {
    return false;
  }
  const legBottomY = pos.y - LEG_HEIGHT_M * 0.5 * scale;
  const platforms = ctx.activeMap.platforms;
  for (let i = 0; i < platforms.length; i++) {
    const p = platforms[i];
    let cx = p.centerX;
    let cy = p.centerY;
    if (p.kind === 'moving') {
      for (let m = 0; m < ctx._mapState.moving.length; m++) {
        const state = ctx._mapState.moving[m];
        if (state.def.id === p.id) {
          cx = state.x;
          cy = state.y;
          break;
        }
      }
    } else if (p.kind === 'crumble') {
      for (let c = 0; c < ctx._mapState.crumble.length; c++) {
        const state = ctx._mapState.crumble[c];
        if (state.def.id === p.id && state.downSec > 0) {
          cx = -9999;
          break;
        }
      }
    }
    const halfW = p.width * 0.5;
    const topY = cy + p.height * 0.5;
    if (
      pos.x >= cx - halfW &&
      pos.x <= cx + halfW &&
      legBottomY >= topY - 0.05 &&
      legBottomY <= topY + 0.08
    ) {
      return true;
    }
  }
  return false;
}

export function updateGrounded(
  ctx: PhysicsWorldContext,
  fighter: RagdollFighter,
): void {
  const scale = fighter.scale;
  if (
    hasGroundContact(ctx, fighter.bodies.leftLeg) ||
    hasGroundContact(ctx, fighter.bodies.rightLeg) ||
    isLegOnPlatformTop(ctx, fighter.bodies.leftLeg, scale) ||
    isLegOnPlatformTop(ctx, fighter.bodies.rightLeg, scale)
  ) {
    fighter.grounded = true;
    fighter.airJumpsUsed = 0;
    return;
  }
  const leftY = fighter.bodies.leftLeg.getPosition().y;
  const rightY = fighter.bodies.rightLeg.getPosition().y;
  const map = ctx.activeMap;
  if (map.voidBottom || map.lavaBottom) {
    fighter.grounded = false;
    return;
  }
  const floorTolerance = map.floorY + 0.55 * scale;
  fighter.grounded = leftY <= floorTolerance || rightY <= floorTolerance;
}

export function updatePlayerControls(
  ctx: PhysicsWorldContext,
  fighter: RagdollFighter,
  dtSec: number,
  input: Readonly<InputState>,
): void {
  if (fighter.stunTimerSec > 0) {
    fighter.walkPhase = 0;
    updateBalance(ctx, fighter, 0);
    fighter.joints.rightShoulder.setMaxMotorTorque(
      RIGHT_ARM_IDLE_TORQUE * 0.4,
    );
    fighter.joints.rightShoulder.setMotorSpeed(0);
    return;
  }

  const haste = fighter.hasteTimerSec > 0 ? 1.35 : 1;
  const moveX = clamp(input.moveX, -1, 1);
  const torso = fighter.bodies.torso;

  if (Math.abs(moveX) > 0.01) {
    fighter.cheatStiffnessTimerSec = CHEAT_STIFFNESS_DURATION_SEC;
    fighter.walkPhase += dtSec * 12 * Math.abs(moveX);

    const vel = torso.getLinearVelocity();
    const slowMul = fighter.slowTimerSec > 0 ? fighter.slowFactor : 1;
    const targetVx = moveX * PLAYER_MOVE_SPEED_MPS * slowMul * haste;
    const deltaVx = targetVx - vel.x;
    const maxImpulse = PLAYER_MOVE_IMPULSE * haste;
    const impulseX = clamp(deltaVx * 1.15, -maxImpulse, maxImpulse);

    torso.applyLinearImpulse(
      ctx._scratchVecA.set(impulseX, 0),
      torso.getWorldCenter(),
      true,
    );
  } else {
    fighter.walkPhase = 0;
    if (fighter.grounded) {
      const vel = torso.getLinearVelocity();
      if (Math.abs(vel.x) > 0.05) {
        torso.applyLinearImpulse(
          ctx._scratchVecA.set(clamp(-vel.x * 0.35, -2.5, 2.5), 0),
          torso.getWorldCenter(),
          true,
        );
      }
    }
  }
  if (input.jumpPressed && fighter.jumpCooldownSec <= 0) {
    const map = ctx.activeMap;
    const pos = torso.getPosition();
    const nearLeftWall = pos.x <= map.leftWallX + 1.15;
    const nearRightWall = pos.x >= map.rightWallX - 1.15;
    if (fighter.grounded) {
      torso.applyLinearImpulse(
        ctx._scratchVecA.set(0, PLAYER_JUMP_IMPULSE * haste),
        torso.getWorldCenter(),
        true,
      );
      fighter.jumpCooldownSec = JUMP_COOLDOWN_SEC;
      fighter.grounded = false;
      fighter.airJumpsUsed = 0;
    } else if (
      fighter.wallKickCooldownSec <= 0 &&
      (nearLeftWall || nearRightWall)
    ) {
      const away = nearRightWall ? -1 : 1;
      torso.applyLinearImpulse(
        ctx._scratchVecA.set(away * 24, PLAYER_JUMP_IMPULSE * 0.92 * haste),
        torso.getWorldCenter(),
        true,
      );
      fighter.wallKickCooldownSec = 0.45;
      fighter.jumpCooldownSec = JUMP_COOLDOWN_SEC;
      fighter.airJumpsUsed = 1;
    } else if (fighter.airJumpsUsed < 1) {
      torso.applyLinearImpulse(
        ctx._scratchVecA.set(0, PLAYER_JUMP_IMPULSE * 0.84 * haste),
        torso.getWorldCenter(),
        true,
      );
      fighter.airJumpsUsed += 1;
      fighter.jumpCooldownSec = JUMP_COOLDOWN_SEC * 0.7;
    }
  }

  if (
    input.dashTriggered &&
    input.dashDir !== 0 &&
    fighter.dashCooldownSec <= 0
  ) {
    torso.applyLinearImpulse(
      ctx._scratchVecA.set(input.dashDir * 27, 4.5),
      torso.getWorldCenter(),
      true,
    );
    fighter.dashCooldownSec = 2.2;
    fighter.invulnTimerSec = Math.max(fighter.invulnTimerSec, 0.12);
  }

  updateBalance(ctx, fighter, moveX);
  updateWeaponAim(ctx, fighter, dtSec, input);
}

export function updateBalance(
  _ctx: PhysicsWorldContext,
  fighter: RagdollFighter,
  moveX: number,
): void {
  const torqueScale = Math.max(0.6, fighter.massScale * fighter.scale);
  const torso = fighter.bodies.torso;
  const torsoAngle = normalizeAngle(torso.getAngle());
  const torsoAngVel = torso.getAngularVelocity();
  const isNearUpright = Math.abs(torsoAngle) < AUTO_STANDUP_ANGLE_RAD;

  const kp = (isNearUpright ? 115 : 125) * torqueScale;
  const kd = (isNearUpright ? 16 : 14) * torqueScale;
  const rawTorque = -kp * torsoAngle - kd * torsoAngVel;
  const maxTorsoTorque = (isNearUpright ? 85 : 120) * torqueScale;
  torso.applyTorque(clamp(rawTorque, -maxTorsoTorque, maxTorsoTorque), true);

  let legTorque = BASE_LEG_MOTOR_TORQUE * torqueScale;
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
  const rightHipErr =
    targetRightHip - fighter.joints.rightHip.getJointAngle();

  fighter.joints.leftHip.setMaxMotorTorque(legTorque);
  fighter.joints.leftHip.setMotorSpeed(clamp(leftHipErr * 10, -10, 10));

  fighter.joints.rightHip.setMaxMotorTorque(legTorque);
  fighter.joints.rightHip.setMotorSpeed(clamp(rightHipErr * 10, -10, 10));

  const neckErr = -fighter.joints.neck.getJointAngle();
  fighter.joints.neck.setMaxMotorTorque(NECK_MOTOR_TORQUE * torqueScale);
  fighter.joints.neck.setMotorSpeed(clamp(neckErr * 8, -8, 8));

  const leftArmErr = -fighter.joints.leftShoulder.getJointAngle();
  fighter.joints.leftShoulder.setMaxMotorTorque(
    LEFT_ARM_MOTOR_TORQUE * torqueScale,
  );
  fighter.joints.leftShoulder.setMotorSpeed(clamp(leftArmErr * 6, -6, 6));

  if (!fighter.isPlayer) {
    const rightArmErr = -fighter.joints.rightShoulder.getJointAngle();
    fighter.joints.rightShoulder.setMaxMotorTorque(
      LEFT_ARM_MOTOR_TORQUE * torqueScale,
    );
    fighter.joints.rightShoulder.setMotorSpeed(clamp(rightArmErr * 6, -6, 6));
  }
}

export function updateWeaponAim(
  ctx: PhysicsWorldContext,
  fighter: RagdollFighter,
  dtSec: number,
  input: Readonly<InputState>,
): void {
  const torso = fighter.bodies.torso;
  const torsoPos = torso.getPosition();
  const torsoAngle = torso.getAngle();
  const cos = Math.cos(torsoAngle);
  const sin = Math.sin(torsoAngle);
  const shoulderWorldX =
    torsoPos.x +
    (RIGHT_SHOULDER_TORSO_LOCAL_X * cos - RIGHT_SHOULDER_TORSO_LOCAL_Y * sin);
  const shoulderWorldY =
    torsoPos.y +
    (RIGHT_SHOULDER_TORSO_LOCAL_X * sin + RIGHT_SHOULDER_TORSO_LOCAL_Y * cos);

  fighter.aimWobblePhase += dtSec;

  let aimAngleRad = fighter.worldAimAngleRad;
  let smoothingRate = AIM_SMOOTHING_RATE;
  if (input.autoAim) {
    fighter.manualAimActive = false;
    smoothingRate = AIM_SMOOTHING_RATE * AUTO_AIM_SMOOTHING_MULT;
    const autoTarget = findNearestAimTarget(ctx, fighter);
    if (autoTarget !== null) {
      const targetPos = autoTarget.bodies.torso.getPosition();
      const directAngle = Math.atan2(
        targetPos.y - shoulderWorldY,
        targetPos.x - shoulderWorldX,
      );
      const wobble =
        Math.sin(fighter.aimWobblePhase * 2.6 + fighter.fighterId * 1.7) *
          AUTO_AIM_WOBBLE_PRIMARY_RAD +
        Math.sin(fighter.aimWobblePhase * 6.1 + fighter.fighterId * 0.9) *
          AUTO_AIM_WOBBLE_SECONDARY_RAD;
      aimAngleRad = directAngle + wobble;
    } else {
      aimAngleRad = fighter.fighterId === 1 ? 0 : Math.PI;
    }
  } else {
    fighter.manualAimActive = true;
    aimAngleRad = input.aimActive
      ? input.aimAngleRad
      : Math.atan2(
          input.pointerWorldY - shoulderWorldY,
          input.pointerWorldX - shoulderWorldX,
        );
  }
  fighter.worldAimAngleRad = aimAngleRad;

  const rawTarget = normalizeAngle(aimAngleRad + Math.PI * 0.5 - torsoAngle);
  if (!fighter.aimInitialized) {
    fighter.smoothedAimAngleRad = rawTarget;
    fighter.aimInitialized = true;
  } else {
    const alpha = 1 - Math.exp(-smoothingRate * dtSec);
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

  const wantsRanged = fighter.weaponRanged;

  if (input.swingTriggered) {
    if (!fighter.dead) {
      ctx._stepOutput.swingTriggeredThisStep = true;
      ctx._stepOutput.swingWeaponId = fighter.weaponId;
      fighter.swingDir =
        Math.abs(err) >= 0.08
          ? err >= 0
            ? 1
            : -1
          : relAngVel >= 0
            ? 1
            : -1;
      fighter.swingBoostTimerSec = 0.09;
      fighter.swingContactTimerSec =
        wantsRanged ? 0 : SWING_CONTACT_WINDOW_SEC;
      if (!wantsRanged) {
        fighter.bodies.rightArm.applyAngularImpulse(
          fighter.swingDir * ARM_MASS_KG * 4.5,
          true,
        );
        if (fighter.weaponId === 'rocket_gauntlet') {
          // Pre-swing thrusters: flame puff behind the fist before the punch.
          const thrust = fighter.bodies.torso.getPosition();
          pushHazardEvent(
            ctx,
            'skill_blast',
            thrust.x,
            thrust.y,
            1.0,
            fighter.fighterId,
            'rocket_boost',
            fighter.swingDir,
          );
        }
      } else {
        ctx.fireGrenade(fighter);
      }
    }
  }

  if (input.swingTriggered && fighter.weaponId === 'shadow_scythe' && !fighter.dead) {
    const hooked = findNearestAimTarget(ctx, fighter);
    if (hooked !== null) {
      const from = fighter.bodies.torso.getPosition();
      const to = hooked.bodies.torso.getPosition();
      const dx = from.x - to.x;
      const dy = from.y - to.y;
      const len = Math.hypot(dx, dy);
      if (len > 0.001 && len <= 2.6) {
        hooked.bodies.torso.applyLinearImpulse(
          ctx._scratchVecA.set((dx / len) * 12, (dy / len) * 5 + 2),
          hooked.bodies.torso.getWorldCenter(),
          true,
        );
      }
    }
  }

  if (input.skillTriggered && !fighter.dead) {
    ctx.useSkill(fighter);
  }

  if (input.ultimateTriggered && !fighter.dead) {
    ctx.useUltimate(fighter);
  }

  const isBoosted =
    input.aimActive ||
    input.swingTriggered ||
    fighter.swingBoostTimerSec > 0;

  const kp = WEAPON_PD_KP * fighter.weaponSwingSpeedMult;
  const maxSpeed = WEAPON_MAX_MOTOR_SPEED * fighter.weaponSwingSpeedMult;

  // Skill choreography owns the arm pose: windup pulls back, active whips through.
  const poseOffset = skillActPoseOffset(fighter);
  if (poseOffset !== null) {
    const poseTarget = aimAngleRad + poseOffset;
    const poseErr = normalizeAngle(poseTarget - currentJointAngle);
    const poseSpeed = clamp(
      poseErr * 22 - relAngVel * 1.6,
      -maxSpeed,
      maxSpeed,
    );
    fighter.joints.rightShoulder.setMaxMotorTorque(
      RIGHT_ARM_AIM_TORQUE * 1.3,
    );
    fighter.joints.rightShoulder.setMotorSpeed(poseSpeed);
    return;
  }

  if (isBoosted) {
    const boostAdd =
      fighter.swingBoostTimerSec > 0 ? fighter.swingDir * 6.0 : 0;
    const speed = clamp(
      err * (kp * 1.35) - relAngVel * WEAPON_PD_KD + boostAdd,
      -maxSpeed,
      maxSpeed,
    );
    fighter.joints.rightShoulder.setMaxMotorTorque(RIGHT_ARM_AIM_TORQUE);
    fighter.joints.rightShoulder.setMotorSpeed(speed);
  } else {
    const idleMax = 18 * fighter.weaponSwingSpeedMult;
    const speed = clamp(
      err * kp - relAngVel * (WEAPON_PD_KD * 1.4),
      -idleMax,
      idleMax,
    );
    const idleTorque =
      fighter.weaponBody !== null && hasWorldContact(ctx, fighter.weaponBody)
        ? 4
        : RIGHT_ARM_IDLE_TORQUE;
    fighter.joints.rightShoulder.setMaxMotorTorque(idleTorque);
    fighter.joints.rightShoulder.setMotorSpeed(speed);
  }
}

/** Auto-aim target: the rival duelist, or the nearest sandbox dummy. */
export function findNearestAimTarget(
  ctx: PhysicsWorldContext,
  fighter: RagdollFighter,
): RagdollFighter | null {
  const pos = fighter.bodies.torso.getPosition();
  let best: RagdollFighter | null = null;
  let bestDistSq = Number.POSITIVE_INFINITY;

  const candidates =
    ctx.arenaMode === 'duel' || !fighter.isPlayer ? ctx.players : ctx._dummies;
  for (let i = 0; i < candidates.length; i++) {
    const candidate = candidates[i];
    if (candidate === fighter || candidate.dead || candidate.destroyed) {
      continue;
    }
    const cPos = candidate.bodies.torso.getPosition();
    const dx = cPos.x - pos.x;
    const dy = cPos.y - pos.y;
    const distSq = dx * dx + dy * dy;
    if (distSq < bestDistSq) {
      bestDistSq = distSq;
      best = candidate;
    }
  }
  return best;
}

export function disableFighterMotors(
  _ctx: PhysicsWorldContext,
  fighter: RagdollFighter,
): void {
  fighter.joints.neck.setMaxMotorTorque(0);
  fighter.joints.neck.setMotorSpeed(0);
  fighter.joints.leftShoulder.setMaxMotorTorque(0);
  fighter.joints.leftShoulder.setMotorSpeed(0);
  fighter.joints.rightShoulder.setMaxMotorTorque(0);
  fighter.joints.rightShoulder.setMotorSpeed(0);
  fighter.joints.leftHip.setMaxMotorTorque(0);
  fighter.joints.leftHip.setMotorSpeed(0);
  fighter.joints.rightHip.setMaxMotorTorque(0);
  fighter.joints.rightHip.setMotorSpeed(0);
}

export function liftBody(
  ctx: PhysicsWorldContext,
  body: planck.Body,
  x: number,
  y: number,
  vy: number,
): void {
  body.setTransform(ctx._scratchVecA.set(x, y), 0);
  body.setLinearVelocity(ctx._scratchVecB.set(0, vy));
  body.setAngularVelocity(0);
  body.setAwake(true);
}
