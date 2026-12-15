import { PVP_HIT_INVULN_SEC, SLAM_WINDOW_SEC } from '../config/constants';
import type { MapDefinition, MapId } from '../config/maps';
import { damagePlayerFighter } from './CombatResolver';
import { findPickupLandingY } from './MapRuntime';
import type { PhysicsWorldContext } from './PhysicsWorldContext';
import type { MapEventRuntimeState, PickupKind } from './PhysicsWorldTypes';
import { pushHazardEvent } from './StepEvents';

const EVENT_INTERVAL_MIN_SEC = 15;
const EVENT_INTERVAL_RANGE_SEC = 7;
const METEOR_COUNT = 3;
const METEOR_WARN_SEC = 2.4;
const METEOR_RADIUS_M = 2.4;
const METEOR_DAMAGE = 16;
const SUPPLY_WARN_SEC = 2.2;
const SUPPLY_FALL_SPEED = 2.4;
const SUPPLY_LIFE_SEC = 18;
const SUPPLY_REACH_M = 1.25;
const LAVA_WARN_SEC = 2.2;
const LAVA_ACTIVE_SEC = 4.0;
const LAVA_HEIGHT_M = 1.9;
const WIND_WARN_SEC = 2.0;
const WIND_ACTIVE_SEC = 3.6;
const WIND_SWAP_SEC = 1.5;
const RIFT_WARN_SEC = 2.0;
const RIFT_ACTIVE_SEC = 0.9;
const GATE_CYCLE_SEC = 5.0;
const GATE_WARN_SEC = 1.2;
const GATE_FIRE_SEC = 1.6;
const GATE_HALF_WIDTH_M = 0.42;

const SUPPLY_KINDS: readonly PickupKind[] = [
  'healing_apple',
  'buff_fury',
  'buff_shield',
  'buff_haste',
  'shockwave_bomb',
];

/**
 * Deterministic per-map event rotation. `meteor` and `supply` are shared by
 * every arena; each map also gets one exclusive mechanic.
 */
const EVENT_ROTATION: Readonly<Record<MapId, readonly string[]>> = {
  rift_colosseum: ['rift_pulse', 'meteor', 'supply'],
  sky_bridges: ['meteor', 'wind_gust', 'supply'],
  magma_foundry: ['lava_surge', 'meteor', 'supply'],
  cyber_lab: ['supply', 'meteor', 'laser_gate'],
};

export function createMapEventState(map: MapDefinition): MapEventRuntimeState {
  const meteors = [];
  for (let i = 0; i < METEOR_COUNT; i++) {
    meteors.push({ active: false, x: 0, y: 0, warnSec: 0, struck: true });
  }
  const crates = [];
  for (let i = 0; i < 2; i++) {
    crates.push({ active: false, x: 0, y: 0, vy: 0, hp: 0, lifeSec: 0 });
  }
  const gates = [];
  for (let i = 0; i < map.laserGates.length; i++) {
    const def = map.laserGates[i];
    gates.push({
      x: def.x,
      yBottom: def.yBottom,
      yTop: def.yTop,
      phase: def.phase,
      firing: false,
      warned: false,
    });
  }
  return {
    nextEventSec: EVENT_INTERVAL_MIN_SEC,
    cycleIndex: 0,
    activeKind: 'none',
    eventSec: 0,
    meteors,
    crates,
    gates,
    lavaSurgeSec: 0,
    lavaSurgePhase: 0,
    windGustSec: 0,
    windGustDir: 1,
    riftPulseSec: 0,
    rngState: 0x9e3779b9,
  };
}

/** xorshift32 in [0,1): deterministic and allocation-free. */
function eventRandom(ev: MapEventRuntimeState): number {
  let x = ev.rngState;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  ev.rngState = x >>> 0;
  return ev.rngState / 4294967296;
}

function startEvent(
  ctx: PhysicsWorldContext,
  ev: MapEventRuntimeState,
  kind: string,
): void {
  const map = ctx.activeMap;
  ev.activeKind = kind;
  if (kind === 'meteor') {
    for (let i = 0; i < ev.meteors.length; i++) {
      const m = ev.meteors[i];
      const idx = (ev.cycleIndex * 2 + i * 3) % map.pickupSafeXs.length;
      m.active = true;
      m.x = map.pickupSafeXs[idx];
      m.y = map.ceilingY - 0.6;
      m.warnSec = METEOR_WARN_SEC;
      m.struck = false;
      pushHazardEvent(
        ctx,
        'shockwave_blast',
        m.x,
        map.floorY + 0.25,
        1.0,
        0,
        'meteor_warn',
      );
    }
    ev.eventSec = METEOR_WARN_SEC;
    return;
  }
  if (kind === 'supply') {
    for (let i = 0; i < ev.crates.length; i++) {
      const crate = ev.crates[i];
      if (crate.active) {
        continue;
      }
      const idx = (ev.cycleIndex * 3 + 1) % map.pickupSafeXs.length;
      crate.active = true;
      crate.x = map.pickupSafeXs[idx];
      crate.y = map.ceilingY - 0.8;
      crate.vy = -SUPPLY_FALL_SPEED;
      crate.hp = 1;
      crate.lifeSec = 0;
      pushHazardEvent(
        ctx,
        'shockwave_blast',
        crate.x,
        map.floorY + 0.5,
        1.0,
        0,
        'supply_warn',
      );
      break;
    }
    ev.eventSec = SUPPLY_WARN_SEC;
    return;
  }
  if (kind === 'lava_surge') {
    ev.lavaSurgeSec = LAVA_WARN_SEC + LAVA_ACTIVE_SEC;
    ev.lavaSurgePhase = 0;
    ev.eventSec = ev.lavaSurgeSec;
    pushHazardEvent(
      ctx,
      'shockwave_blast',
      map.widthM * 0.5,
      map.floorY,
      2.0,
      0,
      'lava_surge_warn',
    );
    return;
  }
  if (kind === 'wind_gust') {
    ev.windGustSec = WIND_WARN_SEC + WIND_ACTIVE_SEC;
    ev.windGustDir = ev.cycleIndex % 2 === 0 ? 1 : -1;
    ev.eventSec = ev.windGustSec;
    pushHazardEvent(
      ctx,
      'shockwave_blast',
      map.widthM * 0.5,
      map.ceilingY,
      2.0,
      0,
      'wind_gust_warn',
    );
    return;
  }
  if (kind === 'rift_pulse') {
    ev.riftPulseSec = RIFT_WARN_SEC + RIFT_ACTIVE_SEC;
    ev.eventSec = ev.riftPulseSec;
    pushHazardEvent(
      ctx,
      'shockwave_blast',
      map.widthM * 0.5,
      map.ceilingY,
      2.0,
      0,
      'rift_pulse_warn',
    );
    return;
  }
  ev.activeKind = 'none';
  ev.eventSec = 0;
}

function detonateNearbyBarrels(
  ctx: PhysicsWorldContext,
  x: number,
  y: number,
  radiusM: number,
): void {
  const barrels = ctx._barrels;
  for (let i = 0; i < barrels.length; i++) {
    const barrel = barrels[i];
    if (barrel.exploded) {
      continue;
    }
    if (Math.hypot(barrel.x - x, barrel.y - y) <= radiusM) {
      ctx.detonateBarrel(barrel.id, false);
    }
  }
}

function impactMeteor(
  ctx: PhysicsWorldContext,
  m: { x: number; y: number; active: boolean; struck: boolean },
): void {
  const map = ctx.activeMap;
  const landingY = findPickupLandingY(map, m.x, map.ceilingY) + 0.25;
  m.struck = true;
  m.active = false;
  m.y = landingY;
  pushHazardEvent(
    ctx,
    'shockwave_blast',
    m.x,
    landingY,
    2.0,
    0,
    'meteor_impact',
  );
  for (let i = 0; i < ctx._fighters.length; i++) {
    const f = ctx._fighters[i];
    if (f.dead || f.destroyed) {
      continue;
    }
    const p = f.bodies.torso.getPosition();
    const dx = p.x - m.x;
    const dy = p.y - m.y;
    const dist = Math.hypot(dx, dy);
    if (dist > METEOR_RADIUS_M) {
      continue;
    }
    const len = Math.max(0.001, dist);
    f.invulnTimerSec = 0;
    damagePlayerFighter(
      ctx,
      f,
      METEOR_DAMAGE,
      (dx / len) * 30,
      (dy / len) * 18 + 16,
      PVP_HIT_INVULN_SEC,
      false,
    );
    f.slamWindowSec = SLAM_WINDOW_SEC;
  }
  detonateNearbyBarrels(ctx, m.x, m.y, METEOR_RADIUS_M);
}

function openCrate(
  ctx: PhysicsWorldContext,
  ev: MapEventRuntimeState,
  crate: { x: number; y: number; active: boolean; lifeSec: number },
): void {
  crate.active = false;
  const pickups = ctx._mapState.pickups;
  const count = 1 + (eventRandom(ev) > 0.55 ? 1 : 0);
  let spawned = 0;
  for (let i = 0; i < pickups.length && spawned < count; i++) {
    const slot = pickups[i];
    if (slot.active) {
      continue;
    }
    const kindIdx = Math.floor(eventRandom(ev) * SUPPLY_KINDS.length);
    slot.active = true;
    slot.kind = SUPPLY_KINDS[kindIdx];
    slot.x = crate.x + (spawned === 0 ? 0 : spawned === 1 ? 0.5 : -0.5);
    slot.y = crate.y + 0.6;
    slot.vy = 3.5;
    slot.lifeSec = 0;
    spawned += 1;
  }
  pushHazardEvent(
    ctx,
    'shockwave_blast',
    crate.x,
    crate.y,
    1.6,
    0,
    'supply_open',
  );
}

function updateGates(ctx: PhysicsWorldContext): void {
  const ev = ctx._mapState.events;
  for (let i = 0; i < ev.gates.length; i++) {
    const gate = ev.gates[i];
    const cycle =
      (ctx._mapState.elapsedSec + gate.phase) % GATE_CYCLE_SEC;
    const shouldFire = cycle >= GATE_WARN_SEC && cycle < GATE_WARN_SEC + GATE_FIRE_SEC;
    if (!shouldFire && cycle < GATE_WARN_SEC && !gate.warned) {
      gate.warned = true;
      pushHazardEvent(
        ctx,
        'shockwave_blast',
        gate.x,
        (gate.yBottom + gate.yTop) * 0.5,
        1.0,
        0,
        'laser_gate_warn',
      );
    } else if (cycle >= GATE_WARN_SEC) {
      gate.warned = false;
    }
    if (shouldFire !== gate.firing) {
      gate.firing = shouldFire;
      pushHazardEvent(
        ctx,
        'shockwave_blast',
        gate.x,
        (gate.yBottom + gate.yTop) * 0.5,
        shouldFire ? 1.6 : 1.0,
        0,
        shouldFire ? 'laser_gate_fire' : 'laser_gate_off',
      );
    }
    if (!shouldFire) {
      continue;
    }
    for (let fIdx = 0; fIdx < ctx._fighters.length; fIdx++) {
      const f = ctx._fighters[fIdx];
      if (f.dead || f.destroyed || f.laserCooldownSec > 0) {
        continue;
      }
      const p = f.bodies.torso.getPosition();
      if (
        Math.abs(p.x - gate.x) > GATE_HALF_WIDTH_M ||
        p.y < gate.yBottom ||
        p.y > gate.yTop
      ) {
        continue;
      }
      f.laserCooldownSec = 0.7;
      f.invulnTimerSec = 0;
      const dirSign = p.x >= gate.x ? 1 : -1;
      damagePlayerFighter(
        ctx,
        f,
        10,
        dirSign * 26,
        8,
        PVP_HIT_INVULN_SEC,
        false,
      );
      f.slamWindowSec = SLAM_WINDOW_SEC;
      pushHazardEvent(
        ctx,
        'shockwave_blast',
        gate.x,
        p.y,
        1.2,
        f.fighterId,
        'laser_gate_hit',
      );
    }
  }
}

/**
 * One deterministic tick for timed arena events. Every branch walks
 * pre-allocated slots, so `step` never allocates.
 */
export function updateMapEvents(
  ctx: PhysicsWorldContext,
  dtSec: number,
): void {
  const state = ctx._mapState;
  const ev = state.events;
  const map = ctx.activeMap;
  updateGates(ctx);

  // Meteor warn -> impact.
  for (let i = 0; i < ev.meteors.length; i++) {
    const m = ev.meteors[i];
    if (!m.active || m.struck) {
      continue;
    }
    m.warnSec -= dtSec;
    if (m.warnSec <= 0) {
      impactMeteor(ctx, m);
    }
  }

  // Supply crates fall, then pop open for nearby fighters.
  for (let i = 0; i < ev.crates.length; i++) {
    const crate = ev.crates[i];
    if (!crate.active) {
      continue;
    }
    const restY = findPickupLandingY(map, crate.x, crate.y + 1.0) + 0.7;
    if (crate.y > restY) {
      crate.y += crate.vy * dtSec;
      if (crate.y <= restY) {
        crate.y = restY;
        crate.vy = 0;
      }
      continue;
    }
    crate.lifeSec += dtSec;
    if (crate.lifeSec >= SUPPLY_LIFE_SEC) {
      crate.active = false;
      continue;
    }
    for (let fIdx = 0; fIdx < ctx._fighters.length; fIdx++) {
      const f = ctx._fighters[fIdx];
      if (f.dead || f.destroyed) {
        continue;
      }
      const p = f.bodies.torso.getPosition();
      if (Math.hypot(p.x - crate.x, p.y - crate.y) <= SUPPLY_REACH_M) {
        openCrate(ctx, ev, crate);
        break;
      }
    }
  }

  // Lava surge: raises the molten floor and pushes fighters to the perches.
  if (ev.lavaSurgeSec > 0) {
    ev.lavaSurgeSec = Math.max(0, ev.lavaSurgeSec - dtSec);
    ev.lavaSurgePhase += dtSec;
    const active = ev.lavaSurgeSec <= LAVA_ACTIVE_SEC;
    if (active) {
      for (let i = 0; i < ctx._fighters.length; i++) {
        const f = ctx._fighters[i];
        if (f.dead || f.destroyed || f.laserCooldownSec > 0) {
          continue;
        }
        const p = f.bodies.torso.getPosition();
        if (p.y > map.floorY + LAVA_HEIGHT_M) {
          continue;
        }
        f.laserCooldownSec = 0.6;
        f.invulnTimerSec = 0;
        damagePlayerFighter(
          ctx,
          f,
          12,
          0,
          26,
          PVP_HIT_INVULN_SEC,
          false,
        );
        f.slamWindowSec = SLAM_WINDOW_SEC;
        pushHazardEvent(
          ctx,
          'shockwave_blast',
          p.x,
          map.floorY,
          1.6,
          f.fighterId,
          'lava_surge_tick',
        );
      }
    }
  }

  // Wind gust: alternating crosswind shoves fighters and projectiles.
  if (ev.windGustSec > 0) {
    ev.windGustSec = Math.max(0, ev.windGustSec - dtSec);
    const active = ev.windGustSec <= WIND_ACTIVE_SEC;
    if (active) {
      const swapTick = Math.floor(ev.windGustSec / WIND_SWAP_SEC);
      if (swapTick % 2 === 0) {
        ev.windGustDir = 1;
      } else {
        ev.windGustDir = -1;
      }
      const push = ev.windGustDir * 46 * dtSec;
      for (let i = 0; i < ctx._fighters.length; i++) {
        const f = ctx._fighters[i];
        if (f.dead || f.destroyed) {
          continue;
        }
        f.bodies.torso.applyLinearImpulse(
          ctx._scratchVecA.set(push, 0),
          f.bodies.torso.getWorldCenter(),
          true,
        );
      }
      const projectiles = ctx._projectilePool.activeItemsView;
      for (let i = 0; i < projectiles.length; i++) {
        projectiles[i].vx += ev.windGustDir * 12 * dtSec;
      }
    }
  }

  // Rift pulse: shoves both duelists outward from the arena core.
  if (ev.riftPulseSec > 0) {
    ev.riftPulseSec = Math.max(0, ev.riftPulseSec - dtSec);
    if (ev.riftPulseSec <= RIFT_ACTIVE_SEC) {
      const centerX = map.widthM * 0.5;
      for (let i = 0; i < ctx._fighters.length; i++) {
        const f = ctx._fighters[i];
        if (f.dead || f.destroyed) {
          continue;
        }
        const p = f.bodies.torso.getPosition();
        const sign = p.x >= centerX ? 1 : -1;
        f.bodies.torso.applyLinearImpulse(
          ctx._scratchVecA.set(sign * 34 * dtSec, 6 * dtSec),
          f.bodies.torso.getWorldCenter(),
          true,
        );
      }
    }
  }

  // Schedule the next event once the current one has finished.
  if (ev.activeKind !== 'none') {
    ev.eventSec -= dtSec;
    if (ev.eventSec <= 0) {
      let busy = false;
      for (let i = 0; i < ev.meteors.length; i++) {
        if (ev.meteors[i].active && !ev.meteors[i].struck) {
          busy = true;
          break;
        }
      }
      if (!busy) {
        for (let i = 0; i < ev.crates.length; i++) {
          if (ev.crates[i].active) {
            busy = true;
            break;
          }
        }
      }
      if (!busy) {
        ev.activeKind = 'none';
        ev.cycleIndex += 1;
        ev.nextEventSec =
          EVENT_INTERVAL_MIN_SEC + eventRandom(ev) * EVENT_INTERVAL_RANGE_SEC;
      }
    }
    return;
  }

  ev.nextEventSec -= dtSec;
  if (ev.nextEventSec > 0) {
    return;
  }
  const rotation = EVENT_ROTATION[map.id];
  const kind = rotation[ev.cycleIndex % rotation.length];
  startEvent(ctx, ev, kind);
}
