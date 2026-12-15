import { describe, expect, it } from 'vitest';
import {
  FIXED_DT_SEC,
  ULTIMATE_MAX,
} from '../src/config/constants';
import { MAPS } from '../src/config/maps';
import { WEAPONS, WEAPON_SLOT_ORDER, type WeaponId } from '../src/config/weapons';
import { createEmptyInputState } from '../src/core/InputManager';
import { PhysicsWorld } from '../src/core/PhysicsWorld';
import { TrainingDummy } from '../src/gameplay/TrainingDummy';

function world(): PhysicsWorld {
  return new PhysicsWorld({ mode: 'duel', mapId: 'rift_colosseum' });
}

describe('TrainingDummy: sandbag behaviour', () => {
  it('heals back to full 1.5 s after the last hit', () => {
    const w = world();
    const dummy = new TrainingDummy();
    const ctrl = dummy;
    const target = w.player2;
    expect(target).not.toBeNull();
    if (target === null) return;
    target.hp = 35;
    const input = createEmptyInputState();
    for (let i = 0; i < 30; i++) {
      ctrl.update(FIXED_DT_SEC, target, w.player, w._mapState, input);
    }
    expect(target.hp).toBe(35);
    for (let i = 0; i < 70; i++) {
      ctrl.update(FIXED_DT_SEC, target, w.player, w._mapState, input);
    }
    expect(target.hp).toBe(target.maxHp);
  });

  it('requests a revive instead of ending the round when knocked out', () => {
    const w = world();
    const dummy = new TrainingDummy();
    const target = w.player2;
    expect(target).not.toBeNull();
    if (target === null) return;
    const input = createEmptyInputState();
    target.dead = true;
    dummy.update(FIXED_DT_SEC, target, w.player, w._mapState, input);
    expect(dummy.takeReviveRequest()).toBe(true);
    expect(dummy.takeReviveRequest()).toBe(false);
    w.resetPlayersForDuel();
    expect(w.player2?.dead).toBe(false);
  });

  it('detects a fall below the map floor and requests a respawn', () => {
    const w = world();
    const dummy = new TrainingDummy();
    const target = w.player2;
    if (target === null) return;
    target.bodies.torso.setTransform(
      w._scratchVecA.set(10, MAPS.rift_colosseum.floorY - 2),
      0,
    );
    const input = createEmptyInputState();
    dummy.update(FIXED_DT_SEC, target, w.player, w._mapState, input);
    expect(dummy.takeReviveRequest()).toBe(true);
  });

  it('stand holds still, evade moves and jumps, spar fights back', () => {
    const w = world();
    const dummy = new TrainingDummy();
    const target = w.player2;
    if (target === null) return;
    const input = createEmptyInputState();

    dummy.setMode('stand');
    dummy.update(FIXED_DT_SEC, target, w.player, w._mapState, input);
    expect(input.moveX).toBe(0);
    expect(input.swingTriggered).toBe(false);

    dummy.setMode('evade');
    let moved = false;
    let jumped = false;
    for (let i = 0; i < 180; i++) {
      target.grounded = true;
      dummy.update(FIXED_DT_SEC, target, w.player, w._mapState, input);
      if (input.moveX !== 0) moved = true;
      if (input.jumpPressed) jumped = true;
    }
    expect(moved).toBe(true);
    expect(jumped).toBe(true);

    dummy.setMode('spar');
    target.ultimateGauge = ULTIMATE_MAX;
    target.skillCooldownSec = 0;
    w.player.bodies.torso.setTransform(w._scratchVecA.set(20, 2.6), 0);
    target.bodies.torso.setTransform(w._scratchVecA.set(21.2, 2.6), 0);
    dummy.update(FIXED_DT_SEC, target, w.player, w._mapState, input);
    expect(
      input.swingTriggered || input.skillTriggered || input.ultimateTriggered,
    ).toBe(true);
  });

  it('exposes all 12 weapons and supports a full ultimate charge', () => {
    expect(WEAPON_SLOT_ORDER).toHaveLength(12);
    const w = world();
    for (const id of WEAPON_SLOT_ORDER) {
      w.equipWeapon(0, WEAPONS[id]);
      expect(w.player.weaponId).toBe(id);
    }
    const id: WeaponId = 'gravity_railgun';
    w.equipWeapon(0, WEAPONS[id]);
    expect(w.player.weaponId).toBe(id);

    w.player.ultimateGauge = 0;
    w.player.skillCooldownSec = 5;
    w.player.ultimateGauge = ULTIMATE_MAX;
    w.player.skillCooldownSec = 0;
    expect(w.player.ultimateGauge).toBe(ULTIMATE_MAX);
    expect(w.useUltimateForPlayer(0)).toBe(true);
    expect(w.player.ultimateGauge).toBe(0);
  });
});
