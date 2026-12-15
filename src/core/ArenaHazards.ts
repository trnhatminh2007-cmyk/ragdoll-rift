import * as planck from 'planck';
import {
  BARREL_BLAST_DAMAGE,
  BARREL_BLAST_IMPULSE,
  BARREL_BLAST_RADIUS_M,
  BARREL_HIT_STOP_MS,
  BOUNCE_PAD_COOLDOWN_SEC,
  BOUNCE_PAD_LAUNCH_VY_MPS,
  COLLISION_CATEGORY,
  COLLISION_MASK,
  LEG_HEIGHT_M,
  OUTER_WALL_EXTENT_M,
  SLAM_WINDOW_SEC,
  ULTIMATE_GAIN_DEALT,
} from '../config/constants';
import {
  type FixtureTag,
  RAGDOLL_PART_NAMES,
  type RagdollFighter,
  type WorldFixturePart,
} from './RagdollFactory';
import type { PhysicsWorldContext } from './PhysicsWorldContext';
import type { BarrelState } from './PhysicsWorldTypes';
import { damagePlayerFighter } from './CombatResolver';
import { disableFighterMotors } from './FighterController';
import { pushHazardEvent } from './StepEvents';

export function createArenaBounds(ctx: PhysicsWorldContext): void {
  const map = ctx.activeMap;
  const halfOuter = OUTER_WALL_EXTENT_M * 0.5;
  const halfArenaW = map.widthM * 0.5;
  const halfArenaH = map.heightM * 0.5;
  const halfSpanW = halfArenaW + OUTER_WALL_EXTENT_M;
  const halfSpanH = halfArenaH + OUTER_WALL_EXTENT_M;
  const hasSolidFloor = !map.voidBottom && !map.lavaBottom;

  if (hasSolidFloor) {
    createStaticBox(
      ctx,
      halfArenaW,
      map.floorY - halfOuter,
      halfSpanW,
      halfOuter,
      'ground',
    );
  }
  // Ceiling stays solid so vertical launches bounce back into the arena.
  createStaticBox(
    ctx,
    halfArenaW,
    map.ceilingY + halfOuter,
    halfSpanW,
    halfOuter,
    'wall',
  );
  createStaticBox(
    ctx,
    map.leftWallX - halfOuter,
    halfArenaH,
    halfOuter,
    halfSpanH,
    'wall',
  );
  createStaticBox(
    ctx,
    map.rightWallX + halfOuter,
    halfArenaH,
    halfOuter,
    halfSpanH,
    'wall',
  );

  // Static islands; moving/crumble bodies are owned by MapRuntime.
  for (let i = 0; i < map.platforms.length; i++) {
    const p = map.platforms[i];
    if (p.kind !== 'static') {
      continue;
    }
    createStaticBox(
      ctx,
      p.centerX,
      p.centerY,
      p.width * 0.5,
      p.height * 0.5,
      'ground',
    );
  }

  if (map.spikePit !== null) {
    createStaticBox(
      ctx,
      map.spikePit.centerX,
      map.spikePit.centerY,
      map.spikePit.width * 0.5,
      map.spikePit.height * 0.5,
      'spike_pit',
      { isSensor: true, hazardId: 'center' },
    );
  }

  for (let i = 0; i < map.bouncePads.length; i++) {
    const pad = map.bouncePads[i];
    createStaticBox(
      ctx,
      pad.centerX,
      pad.centerY,
      pad.width * 0.5,
      pad.height * 0.5,
      'bounce_pad',
      { isSensor: true, hazardId: pad.id },
    );
  }

  for (let i = 0; i < map.barrels.length; i++) {
    const def = map.barrels[i];
    const body = createStaticBox(
      ctx,
      def.centerX,
      def.centerY,
      def.width * 0.5,
      def.height * 0.5,
      'explosive_barrel',
      { isSensor: false, hazardId: def.id },
    );
    ctx._barrels.push({
      id: def.id,
      x: def.centerX,
      y: def.centerY,
      width: def.width,
      height: def.height,
      exploded: false,
      body,
    });
  }
}

export function createStaticBox(
  ctx: PhysicsWorldContext,
  centerX: number,
  centerY: number,
  halfW: number,
  halfH: number,
  part: WorldFixturePart,
  opts?: { isSensor?: boolean; hazardId?: string },
): planck.Body {
  const body = ctx.world.createBody({
    type: 'static',
    position: new planck.Vec2(centerX, centerY),
  });
  const tag: FixtureTag =
    opts?.hazardId !== undefined
      ? { kind: 'world', fighterId: 0, part, hazardId: opts.hazardId }
      : { kind: 'world', fighterId: 0, part };
  // Tag the BODY, not only the fixture: switchActiveMap() sweeps body userData
  // to destroy the previous arena, and fixtures alone leave invisible walls.
  body.setUserData(tag);
  body.createFixture(new planck.Box(halfW, halfH), {
    isSensor: opts?.isSensor === true,
    friction: part === 'ground' ? 0.5 : 0.2,
    restitution: 0.05,
    filterGroupIndex: 0,
    filterCategoryBits: COLLISION_CATEGORY.WORLD,
    filterMaskBits: COLLISION_MASK.WORLD,
    userData: tag,
  });
  return body;
}

export function respawnBarrels(ctx: PhysicsWorldContext): void {
  for (let i = 0; i < ctx._barrels.length; i++) {
    const b = ctx._barrels[i];
    b.exploded = false;
    b.body.setActive(true);
  }
}

export function detonateBarrel(
  ctx: PhysicsWorldContext,
  barrelId: string,
  triggeredByPlayer = true,
): boolean {
  let barrel: BarrelState | null = null;
  for (let i = 0; i < ctx._barrels.length; i++) {
    if (ctx._barrels[i].id === barrelId) {
      barrel = ctx._barrels[i];
      break;
    }
  }
  if (barrel === null || barrel.exploded) {
    return false;
  }

  barrel.exploded = true;
  barrel.body.setActive(false);

  // Radial AoE damage to all alive fighters inside the blast radius.
  for (let fIdx = 0; fIdx < ctx._fighters.length; fIdx++) {
    const target = ctx._fighters[fIdx];
    if (target.dead || target.destroyed) {
      continue;
    }
    const pos = target.bodies.torso.getPosition();
    const dx = pos.x - barrel.x;
    const dy = pos.y - barrel.y;
    const dist = Math.hypot(dx, dy);
    const falloff = Math.max(0, 1 - dist / BARREL_BLAST_RADIUS_M);
    if (falloff <= 0) {
      continue;
    }

    let dirX = dx;
    let dirY = dy + 0.45;
    const len = Math.hypot(dirX, dirY);
    if (len > 0.0001) {
      dirX /= len;
      dirY /= len;
    } else {
      dirX = 0;
      dirY = 1;
    }

    const impulseMag = BARREL_BLAST_IMPULSE * falloff;
    const landed = damagePlayerFighter(
      ctx,
      target,
      Math.max(1, Math.round(BARREL_BLAST_DAMAGE * falloff)),
      dirX * impulseMag,
      dirY * impulseMag,
    );
    if (landed) {
      target.slamWindowSec = SLAM_WINDOW_SEC;
    }
  }

  // Chain-detonate nearby unexploded barrels
  for (let i = 0; i < ctx._barrels.length; i++) {
    const other = ctx._barrels[i];
    if (!other.exploded) {
      const d = Math.hypot(other.x - barrel.x, other.y - barrel.y);
      if (d <= BARREL_BLAST_RADIUS_M) {
        detonateBarrel(ctx, other.id, triggeredByPlayer);
      }
    }
  }

  ctx._stepOutput.hitStopTriggeredMs = Math.max(
    ctx._stepOutput.hitStopTriggeredMs,
    BARREL_HIT_STOP_MS,
  );
  pushHazardEvent(
    ctx,
    'barrel_explode',
    barrel.x,
    barrel.y,
    1.5,
    0,
    barrel.id,
  );
  return true;
}

export function triggerShockwave(
  ctx: PhysicsWorldContext,
  originX: number,
  originY: number,
  radiusM: number,
  damage: number,
  impulse: number,
  excludeFighterId = 0,
  attackerFighterId = 0,
  grantUltimateDealt = false,
): number {
  let hitCount = 0;
  const attacker =
    attackerFighterId > 0 ? ctx.findFighterById(attackerFighterId) : null;

  for (let fIdx = 0; fIdx < ctx._fighters.length; fIdx++) {
    const target = ctx._fighters[fIdx];
    if (target.dead || target.destroyed || target.fighterId === excludeFighterId) {
      continue;
    }
    const pos = target.bodies.torso.getPosition();
    const dx = pos.x - originX;
    const dy = pos.y - originY;
    const dist = Math.hypot(dx, dy);
    if (dist > radiusM) {
      continue;
    }

    let dirX = dx;
    let dirY = dy + 0.4;
    const len = Math.hypot(dirX, dirY);
    if (len > 0.0001) {
      dirX /= len;
      dirY /= len;
    } else {
      dirX = 1;
      dirY = 0.4;
      const n = Math.hypot(dirX, dirY);
      dirX /= n;
      dirY /= n;
    }

    const landed = damagePlayerFighter(
      ctx,
      target,
      damage,
      dirX * impulse,
      dirY * impulse,
    );
    if (landed) {
      target.slamWindowSec = SLAM_WINDOW_SEC;
      if (attackerFighterId > 0) {
        target.lastAttackerFighterId = attackerFighterId;
      }
      if (grantUltimateDealt && attacker !== null && damage > 0) {
        ctx.addUltimate(attacker, damage * ULTIMATE_GAIN_DEALT);
      }
    }
    hitCount += 1;
  }

  for (let i = 0; i < ctx._barrels.length; i++) {
    const b = ctx._barrels[i];
    if (!b.exploded && Math.hypot(b.x - originX, b.y - originY) <= radiusM) {
      detonateBarrel(ctx, b.id, true);
    }
  }

  ctx._stepOutput.hitStopTriggeredMs = Math.max(
    ctx._stepOutput.hitStopTriggeredMs,
    BARREL_HIT_STOP_MS,
  );
  pushHazardEvent(
    ctx,
    'shockwave_blast',
    originX,
    originY,
    1.4,
    attackerFighterId > 0 ? attackerFighterId : ctx.player.fighterId,
    'shockwave',
  );

  return hitCount;
}

export function launchFighterOnBouncePad(
  ctx: PhysicsWorldContext,
  fighter: RagdollFighter,
  hazardId: string,
): void {
  const vy = BOUNCE_PAD_LAUNCH_VY_MPS;
  for (let i = 0; i < RAGDOLL_PART_NAMES.length; i++) {
    const body = fighter.bodies[RAGDOLL_PART_NAMES[i]];
    const vel = body.getLinearVelocity();
    body.setLinearVelocity(ctx._scratchVecA.set(vel.x, vy));
  }
  if (fighter.weaponBody !== null) {
    const wVel = fighter.weaponBody.getLinearVelocity();
    fighter.weaponBody.setLinearVelocity(ctx._scratchVecA.set(wVel.x, vy));
  }
  fighter.bounceCooldownSec = BOUNCE_PAD_COOLDOWN_SEC;
  fighter.jumpCooldownSec = Math.max(
    fighter.jumpCooldownSec,
    BOUNCE_PAD_COOLDOWN_SEC,
  );
  fighter.grounded = false;

  const pads = ctx.activeMap.bouncePads;
  let padX = fighter.bodies.torso.getPosition().x;
  let padY = fighter.bodies.torso.getPosition().y;
  for (let i = 0; i < pads.length; i++) {
    if (pads[i].id === hazardId) {
      padX = pads[i].centerX;
      padY = pads[i].centerY + 0.18;
      break;
    }
  }

  pushHazardEvent(
    ctx,
    'bounce',
    padX,
    padY,
    1.0,
    fighter.fighterId,
    hazardId,
  );
}

export function killFighterBySpikePit(
  ctx: PhysicsWorldContext,
  fighter: RagdollFighter,
  worldX: number,
  worldY: number,
): boolean {
  if (fighter.dead) {
    return false;
  }
  fighter.hp = 0;
  fighter.dead = true;
  fighter.invulnTimerSec = 0;
  fighter.activeUltimate = null;
  fighter.ultimateDelaySec = 0;
  fighter.ultimateActiveSec = 0;
  fighter.ultimateTickSec = 0;
  disableFighterMotors(ctx, fighter);
  ctx._stepOutput.knockdownThisStep = true;
  pushHazardEvent(
    ctx,
    'spike_kill',
    worldX,
    worldY,
    1.2,
    fighter.fighterId,
    'center',
  );
  return true;
}

export function resolvePendingHazards(ctx: PhysicsWorldContext): void {
  // 1. Bounce pads from contact sensor events
  for (let i = 0; i < ctx._pendingBounceCount; i++) {
    const bc = ctx._pendingBounceContacts[i];
    const f = ctx.findFighterById(bc.fighterId);
    if (f !== null && !f.dead && f.bounceCooldownSec <= 0) {
      launchFighterOnBouncePad(ctx, f, bc.hazardId);
    }
  }
  ctx._pendingBounceCount = 0;

  // Bounce pad overlap fallback for legs
  for (let i = 0; i < ctx._fighters.length; i++) {
    const f = ctx._fighters[i];
    if (f.dead || f.bounceCooldownSec > 0) {
      continue;
    }
    const leftPos = f.bodies.leftLeg.getPosition();
    const rightPos = f.bodies.rightLeg.getPosition();
    const legHalfH = LEG_HEIGHT_M * 0.5 * f.scale;
    const leftBottom = leftPos.y - legHalfH;
    const rightBottom = rightPos.y - legHalfH;

    const pads = ctx.activeMap.bouncePads;
    for (let pIdx = 0; pIdx < pads.length; pIdx++) {
      const pad = pads[pIdx];
      const minX = pad.centerX - pad.width * 0.5;
      const maxX = pad.centerX + pad.width * 0.5;
      const padTop = pad.centerY + pad.height * 0.5;
      const leftOn =
        leftPos.x >= minX &&
        leftPos.x <= maxX &&
        leftBottom >= padTop - 0.2 &&
        leftBottom <= padTop + 0.45;
      const rightOn =
        rightPos.x >= minX &&
        rightPos.x <= maxX &&
        rightBottom >= padTop - 0.2 &&
        rightBottom <= padTop + 0.45;
      if (leftOn || rightOn) {
        launchFighterOnBouncePad(ctx, f, pad.id);
        break;
      }
    }
  }

  // 2. Spike pit knockouts from sensor contact events (only when the torso is
  // not clearing overhead).
  const spike = ctx.activeMap.spikePit;
  for (let i = 0; i < ctx._pendingSpikeKillCount; i++) {
    const sk = ctx._pendingSpikeKills[i];
    const f = ctx.findFighterById(sk.fighterId);
    if (f !== null && !f.dead && spike !== null) {
      const torsoPos = f.bodies.torso.getPosition();
      if (torsoPos.y <= spike.centerY + spike.height * 0.5 + 1.0 * f.scale) {
        killFighterBySpikePit(ctx, f, torsoPos.x, torsoPos.y);
      }
    }
  }
  ctx._pendingSpikeKillCount = 0;

  if (spike === null) {
    return;
  }
  const spikeMinX = spike.centerX - spike.width * 0.5 + 0.05;
  const spikeMaxX = spike.centerX + spike.width * 0.5 - 0.05;
  for (let i = 0; i < ctx._fighters.length; i++) {
    const f = ctx._fighters[i];
    if (f.dead) {
      continue;
    }
    const torsoPos = f.bodies.torso.getPosition();
    if (
      torsoPos.x >= spikeMinX &&
      torsoPos.x <= spikeMaxX &&
      torsoPos.y <= spike.centerY + spike.height * 0.5 + 1.0 * f.scale
    ) {
      killFighterBySpikePit(ctx, f, torsoPos.x, torsoPos.y);
    }
  }
}
