import { describe, expect, it } from 'vitest';
import { createEmptyInputState } from '../src/core/InputManager';
import { PhysicsWorld } from '../src/core/PhysicsWorld';
import { WEAPONS, WEAPON_SLOT_ORDER } from '../src/config/weapons';
import type { ProjectileState } from '../src/core/PhysicsWorldTypes';
import {
  createEmptyDecodedNetEvent,
  createEmptyNetSnapshotState,
  decodeInputPacket,
  decodeNetEventPacket,
  decodeSnapshotPacket,
  encodeAudioNetEvent,
  encodeDamageNetEvent,
  encodeHazardNetEvent,
  encodeImpactNetEvent,
  encodeInputPacket,
  encodeSnapshotPacket,
  EVENT_PACKET_BYTES,
  FLAG_PARRY,
  FLAG_STUN,
  INPUT_PACKET_BYTES,
  NET_HAZARD_IDS,
  NET_POSE_FLOATS,
  NET_PROJECTILE_KINDS,
  NET_ULTIMATE_ORDER,
  SNAPSHOT_MAX_BYTES,
} from '../src/net/protocol';

describe('Online binary protocol (zero-alloc)', () => {
  it('round-trips 6-byte INPUT packets including manual mouse aimAngleRad', () => {
    const buf = new ArrayBuffer(INPUT_PACKET_BYTES);
    const view = new DataView(buf);
    const input = createEmptyInputState();
    input.moveX = -1;
    input.jumpPressed = true;
    input.swingTriggered = true;
    input.skillTriggered = false;
    input.ultimateTriggered = true;
    input.weaponCycle = 1;
    input.autoAim = false;
    input.aimAngleRad = -1.234;

    const written = encodeInputPacket(42, input, view);
    expect(written).toBe(INPUT_PACKET_BYTES);

    const decoded = createEmptyInputState();
    const seq = decodeInputPacket(view, decoded);
    expect(seq).toBe(42);
    expect(decoded.moveX).toBe(-1);
    expect(decoded.jumpPressed).toBe(true);
    expect(decoded.swingTriggered).toBe(true);
    expect(decoded.skillTriggered).toBe(false);
    expect(decoded.ultimateTriggered).toBe(true);
    expect(decoded.weaponCycle).toBe(1);
    expect(decoded.autoAim).toBe(false);
    expect(decoded.aimActive).toBe(true);
    expect(Math.abs(decoded.aimAngleRad - -1.234)).toBeLessThanOrEqual(0.002);
  });

  it('round-trips SNAPSHOT packets with <= 0.01m pose error and projectiles', () => {
    const world = new PhysicsWorld({ mode: 'duel' });
    const poseOut = new Float32Array(NET_POSE_FLOATS);
    world.writeNetPose(poseOut);

    // Inject a known angle wrap near +pi and -pi to verify Int16 angle encoding.
    poseOut[2] = Math.PI - 0.02;
    poseOut[5] = -Math.PI + 0.02;

    const snap = createEmptyNetSnapshotState();
    snap.tick = 1234;
    snap.duelPhase = 'fight';
    snap.round = 2;
    snap.p1Wins = 1;
    snap.p2Wins = 0;
    snap.p1Hp = 84;
    snap.p2Hp = 57;
    snap.p1UltimateGauge = 100;
    snap.p2UltimateGauge = 48;
    snap.activeMapIdx = 2;
    snap.p1SkillCooldownSec = 3.2;
    snap.p2SkillCooldownSec = 0;
    snap.p1WeaponId = 'laser_sword';
    snap.p2WeaponId = 'frying_pan';
    snap.p1Flags = FLAG_PARRY;
    snap.p2Flags = FLAG_STUN;
    snap.p1ActiveUltimate = 'hyper_beam';
    snap.p2ActiveUltimate = null;
    snap.barrelMask = 0x01;

    const projectiles: ProjectileState[] = [
      {
        active: true,
        kind: 'nuke_grenade',
        owner: 1,
        ownerFighterId: 2,
        x: 14.52,
        y: 6.34,
        vx: -10,
        vy: 5,
        radiusM: 0.4,
        damage: 24,
        impulse: 42,
        blastRadiusM: 2.5,
        gravityScale: 1,
        lifeSec: 0.2,
        maxLifeSec: 1.5,
        bouncesLeft: 0,
        boomerangSec: 0,
        hitsLeft: 1,
        slowSec: 0,
        healOwner: 0,
        pullRadiusM: 0,
        pullStrength: 0,
        hitCooldownSec: 0,
      },
    ];

    const buf = new ArrayBuffer(SNAPSHOT_MAX_BYTES);
    const view = new DataView(buf);
    const bytes = encodeSnapshotPacket(snap, poseOut, projectiles, view);
    expect(bytes).toBeLessThanOrEqual(SNAPSHOT_MAX_BYTES);

    const decState = createEmptyNetSnapshotState();
    const decPose = new Float32Array(NET_POSE_FLOATS);
    const decProj: ProjectileState[] = Array.from({ length: 8 }, () => ({
      active: false,
      kind: 'grenade',
      owner: 0,
      ownerFighterId: 0,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      radiusM: 0.34,
      damage: 0,
      impulse: 0,
      blastRadiusM: 0,
      gravityScale: 0,
      lifeSec: 0,
      maxLifeSec: 1,
      bouncesLeft: 0,
      boomerangSec: 0,
      hitsLeft: 1,
      slowSec: 0,
      healOwner: 0,
      pullRadiusM: 0,
      pullStrength: 0,
      hitCooldownSec: 0,
    }));

    const ok = decodeSnapshotPacket(
      new DataView(buf, 0, bytes),
      decState,
      decPose,
      decProj,
    );
    expect(ok).toBe(true);
    expect(decState.tick).toBe(1234);
    expect(decState.duelPhase).toBe('fight');
    expect(decState.round).toBe(2);
    expect(decState.p1Wins).toBe(1);
    expect(decState.p1Hp).toBe(84);
    expect(decState.p2Hp).toBe(57);
    expect(decState.activeMapIdx).toBe(2);
    expect(decState.p1UltimateGauge).toBe(100);
    expect(decState.p1WeaponId).toBe('laser_sword');
    expect(decState.p2WeaponId).toBe('frying_pan');
    expect(decState.p1Flags).toBe(FLAG_PARRY);
    expect(decState.p2Flags).toBe(FLAG_STUN);
    expect(decState.p1ActiveUltimate).toBe('hyper_beam');
    expect(decState.barrelMask).toBe(0x01);
    expect(decState.projectileCount).toBe(1);
    expect(decProj[0].active).toBe(true);
    expect(decProj[0].kind).toBe('nuke_grenade');
    expect(decProj[0].owner).toBe(1);
    expect(Math.abs(decProj[0].x - 14.52)).toBeLessThanOrEqual(0.01);

    for (let i = 0; i < NET_POSE_FLOATS; i++) {
      expect(Math.abs(decPose[i] - poseOut[i])).toBeLessThanOrEqual(0.01);
    }

    // Verify PhysicsWorld.applyNetPose updates guest bodies without stepping Planck.
    world.applyNetPose(decPose, 1 / 60);
    expect(Math.abs(world.player.bodies.head.getPosition().x - decPose[0])).toBeLessThanOrEqual(0.01);
  });

  it('round-trips impact, hazard, damage, and audio EVENT packets', () => {
    const buf = new ArrayBuffer(EVENT_PACKET_BYTES);
    const view = new DataView(buf);
    const decoded = createEmptyDecodedNetEvent();

    encodeImpactNetEvent(
      {
        worldX: 12.34,
        worldY: 4.56,
        intensity: 1.4,
        targetFighterId: 2,
        damage: 24.5,
        isCrit: true,
        relSpeed: 11.2,
        killedTarget: false,
      },
      90,
      view,
    );
    expect(decodeNetEventPacket(view, decoded)).toBe(true);
    expect(decoded.kind).toBe('impact');
    expect(decoded.isCrit).toBe(true);
    expect(decoded.targetFighterId).toBe(2);
    expect(decoded.hitStopMs).toBe(90);
    expect(Math.abs(decoded.value - 24.5)).toBeLessThanOrEqual(0.11);

    encodeHazardNetEvent(
      {
        kind: 'ultimate',
        worldX: 8.5,
        worldY: 3.1,
        intensity: 5.2,
        fighterId: 1,
        hazardId: 'hyper_beam',
        dirX: -1,
      },
      view,
    );
    expect(decodeNetEventPacket(view, decoded)).toBe(true);
    expect(decoded.kind).toBe('hazard');
    expect(decoded.hazardKind).toBe('ultimate');
    expect(decoded.hazardId).toBe('hyper_beam');
    expect(decoded.dirX).toBe(-1);

    encodeDamageNetEvent(
      {
        worldX: 19.2,
        worldY: 2.8,
        amount: 34,
        isCrit: true,
        isPlayerTarget: true,
        targetFighterId: 2,
      },
      view,
    );
    expect(decodeNetEventPacket(view, decoded)).toBe(true);
    expect(decoded.kind).toBe('damage');
    expect(decoded.isCrit).toBe(true);
    expect(decoded.isPlayerTarget).toBe(true);
    expect(decoded.value).toBeCloseTo(34, 1);

    encodeAudioNetEvent('skill_bonk', view);
    expect(decodeNetEventPacket(view, decoded)).toBe(true);
    expect(decoded.kind).toBe('audio');
    expect(decoded.audioCue).toBe('skill_bonk');
  });
});

describe('Online protocol: slot 7-12 catalogue sync', () => {
  it('keeps every weapon skill/ultimate and new projectile kind in the wire tables', () => {
    expect(NET_ULTIMATE_ORDER).toHaveLength(13);
    for (const id of WEAPON_SLOT_ORDER) {
      expect(NET_ULTIMATE_ORDER).toContain(WEAPONS[id].ultimate);
    }
    for (const kind of [
      'void_slash',
      'chakram_disc',
      'ricochet_disc',
      'frost_bolt',
      'rail_bolt',
      'gravity_orb',
      'tesla_zap',
    ]) {
      expect(NET_PROJECTILE_KINDS).toContain(kind as never);
    }
    for (const hazard of [
      'soul_reap',
      'arc_tether',
      'glacial_wall',
      'gravity_well_burst',
      'death_spiral',
      'giga_piledriver',
      'thunder_cage',
      'blade_vortex',
      'blizzard_nova',
      'orbital_strike',
    ]) {
      expect(NET_HAZARD_IDS).toContain(hazard);
    }
  });
});
