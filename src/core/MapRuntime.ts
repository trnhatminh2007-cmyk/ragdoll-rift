import {
  COLLISION_CATEGORY,
  COLLISION_MASK,
  PVP_HIT_INVULN_SEC,
  SLAM_WINDOW_SEC,
} from '../config/constants';
import {
  getMapDefinition,
  type MapDefinition,
  type MapId,
  type MapPlatformDef,
} from '../config/maps';
import * as planck from 'planck';
import { createArenaBounds, killFighterBySpikePit } from './ArenaHazards';
import {
  damagePlayerFighter,
  DEFAULT_PROJECTILE_BOUND_PAD_M,
} from './CombatResolver';
import { resetFighterToSpawn } from './FighterLifecycle';
import { createMapEventState, updateMapEvents } from './MapEvents';
import type { PhysicsWorldContext } from './PhysicsWorldContext';
import type {
  CrumblePlatformState,
  MapRuntimeState,
  MovingPlatformState,
  PickupKind,
  PickupState,
  SawState,
} from './PhysicsWorldTypes';
import type { FixtureTag, RagdollFighter } from './RagdollFactory';
import { pushHazardEvent } from './StepEvents';

export const PICKUP_KINDS: readonly PickupKind[] = [
  'buff_fury',
  'buff_shield',
  'buff_haste',
  'healing_apple',
  'shockwave_bomb',
] as const;

const MAX_PICKUPS = 6;
const CRUMBLE_WARN_SEC = 1.4;
const CRUMBLE_RESPAWN_SEC = 3.5;
const PICKUP_INTERVAL_MIN_SEC = 10;
const PICKUP_INTERVAL_RANGE_SEC = 4;
const PICKUP_LIFE_SEC = 14;
const TELEPORT_COOLDOWN_SEC = 1.5;

function platformBody(
  ctx: PhysicsWorldContext,
  def: MapPlatformDef,
): planck.Body {
  const body = ctx.world.createBody({
    type: def.kind === 'moving' ? 'kinematic' : 'static',
    position: new planck.Vec2(def.centerX, def.centerY),
  });
  const tag: FixtureTag = { kind: 'world', fighterId: 0, part: 'ground' };
  // Tag the BODY as well as the fixture: switchActiveMap() sweeps the body
  // list and must recognise every arena-owned body, including platforms.
  body.setUserData(tag);
  body.createFixture(new planck.Box(def.width * 0.5, def.height * 0.5), {
    friction: 0.5,
    restitution: 0.05,
    filterCategoryBits: COLLISION_CATEGORY.WORLD,
    filterMaskBits: COLLISION_MASK.WORLD,
    userData: tag,
  });
  return body;
}

export function createMapRuntime(ctx: PhysicsWorldContext): MapRuntimeState {
  const map = ctx.activeMap;
  const moving: MovingPlatformState[] = [];
  const crumble: CrumblePlatformState[] = [];
  const saws: SawState[] = [];
  for (let i = 0; i < map.platforms.length; i++) {
    const def = map.platforms[i];
    if (def.kind === 'moving') {
      moving.push({ def, body: platformBody(ctx, def), x: def.centerX, y: def.centerY });
    } else if (def.kind === 'crumble') {
      crumble.push({ def, body: platformBody(ctx, def), timerSec: 0, downSec: 0 });
    }
  }
  for (let i = 0; i < map.saws.length; i++) {
    const def = map.saws[i];
    saws.push({ def, x: def.centerX, y: def.centerY, angle: 0 });
  }
  const pickups: PickupState[] = [];
  for (let i = 0; i < MAX_PICKUPS; i++) {
    pickups.push({
      active: false,
      kind: 'healing_apple',
      x: 0,
      y: 0,
      vy: 0,
      lifeSec: 0,
    });
  }
  return {
    map,
    moving,
    crumble,
    saws,
    pickups,
    elapsedSec: 0,
    nextPickupSec: PICKUP_INTERVAL_MIN_SEC * 0.55,
    events: createMapEventState(map),
  };
}

export function destroyMapRuntime(ctx: PhysicsWorldContext): void {
  // Bodies are destroyed by the arena rebuild; just release references.
  ctx._mapState.moving.length = 0;
  ctx._mapState.crumble.length = 0;
  ctx._mapState.saws.length = 0;
}

function applyPickup(
  ctx: PhysicsWorldContext,
  fighter: RagdollFighter,
  kind: PickupKind,
): void {
  if (kind === 'buff_fury') {
    fighter.furyTimerSec = 7;
  } else if (kind === 'buff_haste') {
    fighter.hasteTimerSec = 7;
  } else if (kind === 'buff_shield') {
    fighter.shieldHp = 30;
  } else if (kind === 'healing_apple') {
    fighter.hp = Math.min(fighter.maxHp, fighter.hp + 25);
  } else {
    ctx.triggerShockwave(
      fighter.bodies.torso.getPosition().x,
      fighter.bodies.torso.getPosition().y,
      3.2,
      20,
      30,
      fighter.fighterId,
      fighter.fighterId,
      true,
    );
  }
  const pos = fighter.bodies.torso.getPosition();
  pushHazardEvent(
    ctx,
    'shockwave_blast',
    pos.x,
    pos.y,
    1.2,
    fighter.fighterId,
    kind,
  );
}

export function applyPickupToFighter(
  ctx: PhysicsWorldContext,
  fighter: RagdollFighter,
  kind: PickupKind,
): void {
  applyPickup(ctx, fighter, kind);
}

function teleportFighter(
  ctx: PhysicsWorldContext,
  fighter: RagdollFighter,
  targetX: number,
  targetY: number,
): void {
  const torso = fighter.bodies.torso;
  const from = torso.getPosition();
  const dx = targetX - from.x;
  const dy = targetY - from.y;
  const bodies = [
    fighter.bodies.head,
    fighter.bodies.torso,
    fighter.bodies.leftArm,
    fighter.bodies.rightArm,
    fighter.bodies.leftLeg,
    fighter.bodies.rightLeg,
    ...(fighter.weaponBody !== null ? [fighter.weaponBody] : []),
  ];
  for (let i = 0; i < bodies.length; i++) {
    const body = bodies[i];
    const p = body.getPosition();
    body.setTransform(
      ctx._scratchVecB.set(p.x + dx, p.y + dy),
      body.getAngle(),
    );
  }
}

function isFighterOnPlatform(
  f: RagdollFighter,
  def: MapPlatformDef,
): boolean {
  const torso = f.bodies.torso.getPosition();
  const top = def.centerY + def.height * 0.5;
  return (
    Math.abs(torso.x - def.centerX) <= def.width * 0.5 + 0.2 &&
    torso.y >= top &&
    torso.y <= top + 1.35 * f.scale &&
    f.grounded
  );
}

function updateMovingPlatforms(
  ctx: PhysicsWorldContext,
  state: MapRuntimeState,
  dtSec: number,
): void {
  for (let i = 0; i < state.moving.length; i++) {
    const p = state.moving[i];
    const def = p.def;
    const range = def.moveRange ?? 0;
    const speed = def.moveSpeed ?? 1;
    const t = state.elapsedSec * speed + (def.phase ?? 0);
    const nx =
      def.moveAxis === 'y' ? def.centerX : def.centerX + Math.sin(t) * range;
    const ny =
      def.moveAxis === 'y' ? def.centerY + Math.sin(t) * range : def.centerY;
    p.body.setLinearVelocity(
      dtSec > 0
        ? ctx._scratchVecA.set((nx - p.x) / dtSec, (ny - p.y) / dtSec)
        : ctx._scratchVecA.set(0, 0),
    );
    p.body.setTransform(ctx._scratchVecB.set(nx, ny), 0);
    p.x = nx;
    p.y = ny;
  }
}

function updateCrumble(
  ctx: PhysicsWorldContext,
  state: MapRuntimeState,
  dtSec: number,
): void {
  for (let i = 0; i < state.crumble.length; i++) {
    const p = state.crumble[i];
    if (p.downSec > 0) {
      p.downSec -= dtSec;
      if (p.downSec <= 0) {
        p.downSec = 0;
        p.timerSec = 0;
        p.body.setActive(true);
        pushHazardEvent(
          ctx,
          'shockwave_blast',
          p.def.centerX,
          p.def.centerY,
          1.1,
          0,
          'crumble_rebuild',
        );
      }
      continue;
    }
    let occupied = false;
    for (let fIdx = 0; fIdx < ctx._fighters.length; fIdx++) {
      const f = ctx._fighters[fIdx];
      if (!f.dead && !f.destroyed && isFighterOnPlatform(f, p.def)) {
        occupied = true;
        break;
      }
    }
    const prev = p.timerSec;
    p.timerSec = occupied ? prev + dtSec : Math.max(0, prev - dtSec * 2);
    if (p.timerSec >= CRUMBLE_WARN_SEC) {
      p.timerSec = 0;
      p.downSec = CRUMBLE_RESPAWN_SEC;
      p.body.setActive(false);
      pushHazardEvent(
        ctx,
        'shockwave_blast',
        p.def.centerX,
        p.def.centerY,
        1.4,
        0,
        'crumble_break',
      );
    } else if (prev < 0.85 && p.timerSec >= 0.85) {
      pushHazardEvent(
        ctx,
        'shockwave_blast',
        p.def.centerX,
        p.def.centerY,
        1.0,
        0,
        'crumble_crack',
      );
    }
  }
}

function updateSaws(
  ctx: PhysicsWorldContext,
  state: MapRuntimeState,
  dtSec: number,
): void {
  for (let i = 0; i < state.saws.length; i++) {
    const saw = state.saws[i];
    const def = saw.def;
    const t = state.elapsedSec * def.speed + def.phase;
    saw.angle += dtSec * 8;
    saw.x =
      def.axis === 'x' ? def.centerX + Math.sin(t) * def.range : def.centerX;
    saw.y =
      def.axis === 'y' ? def.centerY + Math.sin(t) * def.range : def.centerY;
    for (let fIdx = 0; fIdx < ctx._fighters.length; fIdx++) {
      const f = ctx._fighters[fIdx];
      if (f.dead || f.destroyed || f.sawCooldownSec > 0) {
        continue;
      }
      const p = f.bodies.torso.getPosition();
      const dx = p.x - saw.x;
      const dy = p.y - saw.y;
      const reach = def.radius + 0.55 * f.scale;
      if (dx * dx + dy * dy > reach * reach) {
        continue;
      }
      const len = Math.max(0.001, Math.hypot(dx, dy));
      f.sawCooldownSec = 0.8;
      f.invulnTimerSec = 0;
      damagePlayerFighter(
        ctx,
        f,
        14,
        (dx / len) * 28,
        (dy / len) * 14 + 9,
        PVP_HIT_INVULN_SEC,
        false,
      );
      f.slamWindowSec = SLAM_WINDOW_SEC;
      pushHazardEvent(
        ctx,
        'shockwave_blast',
        p.x,
        p.y,
        1.3,
        0,
        'saw_hit',
      );
    }
  }
}

function updateWind(
  ctx: PhysicsWorldContext,
  state: MapRuntimeState,
  dtSec: number,
): void {
  const zones = state.map.windZones;
  if (zones.length === 0) {
    return;
  }
  for (let i = 0; i < ctx._fighters.length; i++) {
    const f = ctx._fighters[i];
    if (f.dead || f.destroyed) {
      continue;
    }
    const p = f.bodies.torso.getPosition();
    for (let z = 0; z < zones.length; z++) {
      const zone = zones[z];
      if (
        p.x >= zone.centerX - zone.width * 0.5 &&
        p.x <= zone.centerX + zone.width * 0.5 &&
        p.y >= zone.centerY - zone.height * 0.5 &&
        p.y <= zone.centerY + zone.height * 0.5
      ) {
        f.bodies.torso.applyLinearImpulse(
          ctx._scratchVecA.set(0, zone.strength * dtSec),
          f.bodies.torso.getWorldCenter(),
          true,
        );
      }
    }
  }
}

function updateTeleports(
  ctx: PhysicsWorldContext,
  state: MapRuntimeState,
): void {
  const portals = state.map.teleports;
  if (portals.length === 0) {
    return;
  }
  for (let i = 0; i < ctx._fighters.length; i++) {
    const f = ctx._fighters[i];
    if (f.dead || f.destroyed || f.teleportCooldownSec > 0) {
      continue;
    }
    const p = f.bodies.torso.getPosition();
    for (let t = 0; t < portals.length; t++) {
      const portal = portals[t];
      const toA = Math.hypot(p.x - portal.aX, p.y - portal.aY);
      const toB = Math.hypot(p.x - portal.bX, p.y - portal.bY);
      if (toA <= portal.radius) {
        teleportFighter(ctx, f, portal.bX, portal.bY + 1.2);
      } else if (toB <= portal.radius) {
        teleportFighter(ctx, f, portal.aX, portal.aY + 1.2);
      } else {
        continue;
      }
      f.teleportCooldownSec = TELEPORT_COOLDOWN_SEC;
      pushHazardEvent(
        ctx,
        'shockwave_blast',
        p.x,
        p.y,
        1.4,
        f.fighterId,
        'teleport',
      );
      break;
    }
  }
}

function updateBumpers(
  ctx: PhysicsWorldContext,
  state: MapRuntimeState,
): void {
  const bumpers = state.map.bumpers;
  if (bumpers.length === 0) {
    return;
  }
  for (let b = 0; b < bumpers.length; b++) {
    const bumper = bumpers[b];
    for (let fIdx = 0; fIdx < ctx._fighters.length; fIdx++) {
      const f = ctx._fighters[fIdx];
      if (f.dead || f.destroyed || f.bumperCooldownSec > 0) {
        continue;
      }
      const p = f.bodies.torso.getPosition();
      const dx = p.x - bumper.centerX;
      const dy = p.y - bumper.centerY;
      const reach = bumper.radius + 0.75 * f.scale;
      if (dx * dx + dy * dy > reach * reach) {
        continue;
      }
      const len = Math.max(0.001, Math.hypot(dx, dy));
      f.bumperCooldownSec = 0.35;
      f.invulnTimerSec = 0;
      f.bodies.torso.applyLinearImpulse(
        ctx._scratchVecA.set((dx / len) * 42, (dy / len) * 42 + 10),
        f.bodies.torso.getWorldCenter(),
        true,
      );
      pushHazardEvent(
        ctx,
        'shockwave_blast',
        p.x,
        p.y,
        1.2,
        f.fighterId,
        'bumper_boing',
      );
    }
    const projectiles = ctx._projectilePool.activeItemsView;
    for (let i = 0; i < projectiles.length; i++) {
      const proj = projectiles[i];
      const dx = proj.x - bumper.centerX;
      const dy = proj.y - bumper.centerY;
      const reach = bumper.radius + proj.radiusM;
      if (dx * dx + dy * dy > reach * reach) {
        continue;
      }
      const len = Math.max(0.001, Math.hypot(dx, dy));
      const nx = dx / len;
      const ny = dy / len;
      const dot = proj.vx * nx + proj.vy * ny;
      if (dot < 0) {
        proj.vx = (proj.vx - 2 * dot * nx) * 1.2;
        proj.vy = (proj.vy - 2 * dot * ny) * 1.2;
      }
      pushHazardEvent(
        ctx,
        'shockwave_blast',
        proj.x,
        proj.y,
        1.2,
        0,
        'bumper_boing',
      );
    }
  }
}

/** Finds the highest reachable platform top (or safe floor) under `x`. */
export function findPickupLandingY(
  map: MapDefinition,
  x: number,
  fromY: number,
): number {
  let bestY = -Infinity;
  const platforms = map.platforms;
  for (let i = 0; i < platforms.length; i++) {
    const p = platforms[i];
    if (p.kind !== 'static' && p.kind !== 'crumble') {
      continue;
    }
    if (Math.abs(x - p.centerX) > p.width * 0.5 - 0.25) {
      continue;
    }
    const topY = p.centerY + p.height * 0.5;
    if (topY <= fromY + 0.5 && topY <= 10.5 && topY > bestY) {
      bestY = topY;
    }
  }
  if (bestY > -Infinity) {
    return bestY;
  }
  if (!map.voidBottom && !map.lavaBottom) {
    return map.floorY;
  }
  let nearestTop = map.floorY + 2.0;
  let nearestDist = Infinity;
  for (let i = 0; i < platforms.length; i++) {
    const p = platforms[i];
    if (p.kind !== 'static') {
      continue;
    }
    const d = Math.abs(x - p.centerX);
    if (d < nearestDist) {
      nearestDist = d;
      nearestTop = p.centerY + p.height * 0.5;
    }
  }
  return nearestTop;
}

function updatePickups(
  ctx: PhysicsWorldContext,
  state: MapRuntimeState,
  dtSec: number,
): void {
  const map = state.map;
  state.nextPickupSec -= dtSec;
  if (state.nextPickupSec <= 0) {
    state.nextPickupSec =
      PICKUP_INTERVAL_MIN_SEC + ctx._rng() * PICKUP_INTERVAL_RANGE_SEC;
    for (let i = 0; i < state.pickups.length; i++) {
      const slot = state.pickups[i];
      if (slot.active) {
        continue;
      }
      const kindIdx = Math.floor(ctx._rng() * PICKUP_KINDS.length);
      const xIdx = Math.floor(ctx._rng() * map.pickupSafeXs.length);
      slot.active = true;
      slot.kind = PICKUP_KINDS[kindIdx];
      slot.x = map.pickupSafeXs[xIdx];
      const landingY = findPickupLandingY(map, slot.x, map.ceilingY);
      slot.y = Math.min(map.ceilingY - 1.5, landingY + 5.5);
      slot.vy = -2.0;
      slot.lifeSec = 0;
      pushHazardEvent(
        ctx,
        'shockwave_blast',
        slot.x,
        slot.y,
        1.0,
        0,
        'pickup_spawn',
      );
      break;
    }
  }

  for (let i = 0; i < state.pickups.length; i++) {
    const slot = state.pickups[i];
    if (!slot.active) {
      continue;
    }
    slot.lifeSec += dtSec;
    slot.vy = Math.max(-12, slot.vy - 14 * dtSec);
    slot.y += slot.vy * dtSec;
    const restY = findPickupLandingY(map, slot.x, slot.y + 1.0) + 0.65;
    if (slot.y <= restY) {
      slot.y = restY;
      slot.vy = 0;
    }
    if (slot.lifeSec >= PICKUP_LIFE_SEC) {
      slot.active = false;
      continue;
    }
    for (let fIdx = 0; fIdx < ctx._fighters.length; fIdx++) {
      const f = ctx._fighters[fIdx];
      if (f.dead || f.destroyed) {
        continue;
      }
      const p = f.bodies.torso.getPosition();
      const dx = p.x - slot.x;
      const dy = p.y - slot.y;
      if (dx * dx + dy * dy > 1.55 * 1.55) {
        continue;
      }
      applyPickup(ctx, f, slot.kind);
      slot.active = false;
      break;
    }
  }
}

function updateBottomHazards(
  ctx: PhysicsWorldContext,
  state: MapRuntimeState,
): void {
  const map = state.map;
  for (let i = 0; i < ctx._fighters.length; i++) {
    const f = ctx._fighters[i];
    if (f.dead || f.destroyed) {
      continue;
    }
    const p = f.bodies.torso.getPosition();
    if (map.voidBottom && p.y < -1.2) {
      killFighterBySpikePit(ctx, f, p.x, p.y);
      continue;
    }
    if (map.lavaBottom && p.y < map.floorY - 0.6) {
      if (f.lavaCooldownSec > 0) {
        continue;
      }
      f.lavaCooldownSec = 1.0;
      f.invulnTimerSec = 0;
      damagePlayerFighter(
        ctx,
        f,
        35,
        0,
        30,
        PVP_HIT_INVULN_SEC,
        true,
      );
      f.bodies.torso.applyLinearImpulse(
        ctx._scratchVecA.set(0, 34),
        f.bodies.torso.getWorldCenter(),
        true,
      );
      pushHazardEvent(
        ctx,
        'shockwave_blast',
        p.x,
        map.floorY,
        2.0,
        0,
        'lava_burn',
      );
    }
  }
}

function decayTimers(ctx: PhysicsWorldContext, dtSec: number): void {
  for (let i = 0; i < ctx._fighters.length; i++) {
    const f = ctx._fighters[i];
    if (f.furyTimerSec > 0) f.furyTimerSec = Math.max(0, f.furyTimerSec - dtSec);
    if (f.hasteTimerSec > 0) f.hasteTimerSec = Math.max(0, f.hasteTimerSec - dtSec);
    if (f.dashCooldownSec > 0) f.dashCooldownSec = Math.max(0, f.dashCooldownSec - dtSec);
    if (f.wallKickCooldownSec > 0) f.wallKickCooldownSec = Math.max(0, f.wallKickCooldownSec - dtSec);
    if (f.teleportCooldownSec > 0) f.teleportCooldownSec = Math.max(0, f.teleportCooldownSec - dtSec);
    if (f.sawCooldownSec > 0) f.sawCooldownSec = Math.max(0, f.sawCooldownSec - dtSec);
    if (f.bumperCooldownSec > 0) f.bumperCooldownSec = Math.max(0, f.bumperCooldownSec - dtSec);
    if (f.lavaCooldownSec > 0) f.lavaCooldownSec = Math.max(0, f.lavaCooldownSec - dtSec);
    if (f.laserCooldownSec > 0) f.laserCooldownSec = Math.max(0, f.laserCooldownSec - dtSec);
  }
}

/** One deterministic map tick: platforms, traps, portals and pickups. */
export function updateMapRuntime(
  ctx: PhysicsWorldContext,
  dtSec: number,
): void {
  const state = ctx._mapState;
  state.elapsedSec += dtSec;
  updateMovingPlatforms(ctx, state, dtSec);
  updateCrumble(ctx, state, dtSec);
  updateSaws(ctx, state, dtSec);
  updateWind(ctx, state, dtSec);
  updateTeleports(ctx, state);
  updateBumpers(ctx, state);
  updatePickups(ctx, state, dtSec);
  updateBottomHazards(ctx, state);
  updateMapEvents(ctx, dtSec);
  decayTimers(ctx, dtSec);
}

/**
 * True when the body belongs to the arena geometry (not a fighter, weapon or
 * projectile). Checks the body tag first and falls back to the fixture tag, so
 * an older builder that only tagged fixtures still gets cleaned up.
 */
function isArenaBody(body: planck.Body): boolean {
  const data = body.getUserData() as { kind?: string } | null;
  if (data !== null && data.kind === 'world') {
    return true;
  }
  if (body.getType() === 'dynamic') {
    return false;
  }
  let fixture = body.getFixtureList();
  while (fixture !== null) {
    const tag = fixture.getUserData() as { kind?: string } | null;
    if (tag !== null && tag.kind === 'world') {
      return true;
    }
    fixture = fixture.getNext();
  }
  return false;
}

export function switchActiveMap(
  ctx: PhysicsWorldContext,
  mapId: MapId,
): void {
  if (ctx.activeMap.id === mapId) {
    return;
  }
  const active = ctx._projectilePool.activeItemsView;
  for (let i = active.length - 1; i >= 0; i--) {
    ctx._projectilePool.release(active[i]);
  }
  // Barrels own static bodies too: drop the bodies before clearing the list,
  // otherwise the old arena's barrels survive the switch.
  for (let i = 0; i < ctx._barrels.length; i++) {
    const barrelBody = ctx._barrels[i].body;
    if (barrelBody.isActive() || barrelBody.getFixtureList() !== null) {
      ctx.world.destroyBody(barrelBody);
    }
  }
  ctx._barrels.length = 0;
  // Sweep every arena-owned body (ground, walls, static/moving/crumble
  // platforms, spike sensors, bounce pads, barrels). Fighter and projectile
  // bodies are tagged 'fighter' / 'weapon' and are never touched here.
  let body = ctx.world.getBodyList();
  while (body !== null) {
    const next = body.getNext();
    if (isArenaBody(body)) {
      ctx.world.destroyBody(body);
    }
    body = next;
  }
  destroyMapRuntime(ctx);
  ctx.activeMap = getMapDefinition(mapId);
  ctx._mapState = createMapRuntime(ctx);
  createArenaBounds(ctx);
  ctx._projMinX = -DEFAULT_PROJECTILE_BOUND_PAD_M;
  ctx._projMaxX = ctx.activeMap.widthM + DEFAULT_PROJECTILE_BOUND_PAD_M;
  ctx._projMinY = -DEFAULT_PROJECTILE_BOUND_PAD_M;
  ctx._projMaxY = ctx.activeMap.heightM + DEFAULT_PROJECTILE_BOUND_PAD_M;
  for (let i = 0; i < ctx._fighters.length; i++) {
    const f = ctx._fighters[i];
    const spawn = ctx.activeMap.spawns[i === 0 ? 0 : 1];
    f.spawnX = spawn.x;
    f.spawnY = spawn.y;
    resetFighterToSpawn(ctx, f);
  }
}
