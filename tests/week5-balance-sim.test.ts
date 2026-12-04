import { describe, expect, it } from 'vitest';
import {
  ARENA_FLOOR_Y_M,
  ARENA_LEFT_WALL_X_M,
  ARENA_RIGHT_WALL_X_M,
  FIXED_DT_SEC,
  POSITION_ITERATIONS,
  ROGUELITE_BOSS_HP,
  SPIKE_PIT_DEF,
  VELOCITY_ITERATIONS,
} from '../src/config/constants';
import { createEmptyInputState } from '../src/core/InputManager';
import { PhysicsWorld } from '../src/core/PhysicsWorld';
import type { RagdollFighter } from '../src/core/RagdollFactory';
import {
  UPGRADE_CARD_BY_ID,
  UpgradeSystem,
  type UpgradeCardId,
} from '../src/gameplay/UpgradeSystem';
import { WaveManager } from '../src/gameplay/WaveManager';
import { WeaponSystem } from '../src/gameplay/WeaponSystem';

function createSeededLcg(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

const CARD_PRIORITY: Record<UpgradeCardId, number> = {
  split_strike: 100,
  explosive_kills: 95,
  chain_lightning: 92,
  kinetic_shield: 90,
  damage_reduction: 85,
  revive: 82,
  hp_regen: 78,
  max_hp: 75,
  giant_weapon: 72,
  crit_rate: 70,
  crit_lifesteal: 68,
  cooldown_reduction: 65,
  extra_jump: 50,
  magnet: 45,
  low_gravity: 40,
  xp_gold_gain: 25,
};

function scoreDraftOffer(cards: readonly UpgradeCardId[]): number {
  let best = 0;
  for (let i = 0; i < cards.length; i++) {
    const score = CARD_PRIORITY[cards[i]];
    if (score > best) best = score;
  }
  return best;
}

function chooseBestSlot(
  upgradeSystem: UpgradeSystem,
  cards: readonly UpgradeCardId[],
): number {
  let bestSlot = 0;
  let bestScore = -1;
  const hasDefenseOrSustain =
    upgradeSystem.getStackCount('kinetic_shield') > 0 ||
    upgradeSystem.getStackCount('hp_regen') > 0 ||
    upgradeSystem.getStackCount('crit_lifesteal') > 0 ||
    upgradeSystem.getStackCount('damage_reduction') > 0 ||
    upgradeSystem.getStackCount('revive') > 0;
  for (let i = 0; i < cards.length; i++) {
    const id = cards[i];
    const stackBonus = upgradeSystem.getStackCount(id) > 0 ? 4 : 0;
    const isSustain =
      id === 'kinetic_shield' ||
      id === 'hp_regen' ||
      id === 'crit_lifesteal' ||
      id === 'damage_reduction' ||
      id === 'revive' ||
      id === 'max_hp';
    const sustainNeedBonus =
      upgradeSystem.getTotalStacksTaken() >= 1 && !hasDefenseOrSustain && isSustain
        ? 22
        : 0;
    const categoryBonus = UPGRADE_CARD_BY_ID[id].category === 'offense' ? 2 : 0;
    const score = CARD_PRIORITY[id] + stackBonus + sustainNeedBonus + categoryBonus;
    if (score > bestScore) {
      bestScore = score;
      bestSlot = i;
    }
  }
  return bestSlot;
}

interface SimRunSummary {
  seed: number;
  outcome: 'victory' | 'gameover' | 'timeout';
  deathCause: 'none' | 'spike_pit' | 'combat_damage';
  finalWave: number;
  steps: number;
  kills: number;
  draftCount: number;
  draftedCards: UpgradeCardId[];
  sawGolemSpawn: boolean;
  golemMaxHp: number;
  golemMassScale: number;
  sawDragonSpawn: boolean;
  dragonMaxHp: number;
  sawBossTelegraph: boolean;
}

function runSimulatedWave1To10(seed: number): SimRunSummary {
  const rng = createSeededLcg(seed);
  const upgradeSystem = new UpgradeSystem({ rng });
  const physics = new PhysicsWorld({ mode: 'combat', rng });
  const waveManager = new WaveManager({
    upgradeSystem,
    enableRoguelite: true,
    rng,
  });
  const weaponSystem = new WeaponSystem();
  physics.equipWeapon(weaponSystem.getActiveWeapon());

  const input = createEmptyInputState();
  const maxSteps = 22000; // ~366s simulated time cap

  let draftCount = 0;
  let sawGolemSpawn = false;
  let golemMaxHp = 0;
  let golemMassScale = 0;
  let sawDragonSpawn = false;
  let dragonMaxHp = 0;
  let sawBossTelegraph = false;
  let deathCause: SimRunSummary['deathCause'] = 'none';
  let lastKills = 0;
  let stepsSinceKill = 0;
  let crossingDir: -1 | 0 | 1 = 0;
  let platformMountDir: -1 | 0 | 1 = 0;
  const draftedCards: UpgradeCardId[] = [];

  const pitMinX = SPIKE_PIT_DEF.centerX - SPIKE_PIT_DEF.width * 0.5;
  const pitMaxX = SPIKE_PIT_DEF.centerX + SPIKE_PIT_DEF.width * 0.5;

  let step = 0;
  for (; step < maxSteps; step++) {
    if (waveManager.runState === 'victory' || waveManager.runState === 'gameover') {
      break;
    }

    if (waveManager.runState === 'drafting') {
      draftCount += 1;
      const initialOffer = upgradeSystem.getOfferedCards();
      if (scoreDraftOffer(initialOffer) < 90 && upgradeSystem.canReroll()) {
        upgradeSystem.requestReroll();
      }
      const chosenSlot = chooseBestSlot(upgradeSystem, upgradeSystem.getOfferedCards());
      const picked = waveManager.confirmDraftPick(chosenSlot, physics);
      if (picked !== null) draftedCards.push(picked);
      continue;
    }

    // Inspect active bosses for assertions
    for (let i = 0; i < physics.dummies.length; i++) {
      const d = physics.dummies[i];
      if (d.archetype === 'boss_golem') {
        sawGolemSpawn = true;
        golemMaxHp = d.maxHp;
        golemMassScale = d.massScale;
      } else if (d.archetype === 'boss_dragon') {
        sawDragonSpawn = true;
        dragonMaxHp = d.maxHp;
      }
    }

    const pPos = physics.player.bodies.torso.getPosition();
    const pVel = physics.player.bodies.torso.getLinearVelocity();

    // Find nearest living enemy
    let nearest: RagdollFighter | null = null;
    let nearestDistSq = Number.POSITIVE_INFINITY;
    let activeBoss: RagdollFighter | null = null;
    for (let i = 0; i < physics.dummies.length; i++) {
      const e = physics.dummies[i];
      if (e.dead || e.hp <= 0) continue;
      if (e.archetype === 'boss_golem' || e.archetype === 'boss_dragon') {
        activeBoss = e;
      }
      const ePos = e.bodies.torso.getPosition();
      const dx = ePos.x - pPos.x;
      const dy = ePos.y - pPos.y;
      const dSq = dx * dx + dy * dy;
      if (dSq < nearestDistSq) {
        nearestDistSq = dSq;
        nearest = e;
      }
    }

    // Tactical weapon choice: War Hammer when split_strike is active (highest slash dmg) or vs boss_golem; Long Spear vs flying without slashes; Knight Sword otherwise
    const hasSlashes = upgradeSystem.modifiers.splitStrikeCount > 0;
    const desiredSlot: 1 | 2 | 3 =
      hasSlashes || (activeBoss !== null && activeBoss.archetype === 'boss_golem')
        ? 2
        : nearest !== null && (nearest.archetype === 'bat' || nearest.archetype === 'boss_dragon')
          ? 3
          : 1;
    if (weaponSystem.getActiveWeapon().slot !== desiredSlot) {
      const nextDef = weaponSystem.switchBySlot(desiredSlot);
      if (nextDef !== null) {
        physics.equipWeapon(nextDef);
      }
    }

    let moveX = 0;
    let jumpPressed = false;
    let aimAngleRad = 0;
    let pointerWorldX = pPos.x + 2.5;
    let pointerWorldY = pPos.y;
    let swingTriggered = false;

    const playerLeftSide = pPos.x < SPIKE_PIT_DEF.centerX;

    if (waveManager.totalKilled > lastKills) {
      lastKills = waveManager.totalKilled;
      stepsSinceKill = 0;
    } else {
      stepsSinceKill += 1;
    }

    if (crossingDir > 0 && pPos.x > pitMaxX + 1.6) {
      crossingDir = 0;
      stepsSinceKill = 0;
    } else if (crossingDir < 0 && pPos.x < pitMinX - 1.6) {
      crossingDir = 0;
      stepsSinceKill = 0;
    }

    // Check for supply drop priority on same side of pit and same vertical level
    let targetDropX: number | null = null;
    const wantApple = physics.player.hp < physics.player.maxHp * 0.9;
    const wantBomb = physics.getLivingEnemyCount() >= 3;
    if (wantApple || wantBomb) {
      let bestDropDist = 10;
      for (let i = 0; i < waveManager.supplyDrops.length; i++) {
        const drop = waveManager.supplyDrops[i];
        if (!drop.active) continue;
        if (drop.kind === 'healing_apple' && !wantApple) continue;
        if (drop.kind === 'shockwave_bomb' && !wantBomb) continue;
        if ((drop.x < SPIKE_PIT_DEF.centerX) !== playerLeftSide) continue;
        if (Math.abs(drop.y - pPos.y) > 1.8) continue;
        const dist = Math.hypot(drop.x - pPos.x, drop.y - pPos.y);
        if (dist < bestDropDist) {
          bestDropDist = dist;
          targetDropX = drop.x;
        }
      }
    }

    if (platformMountDir !== 0 && pPos.y >= 4.45 && physics.player.grounded) {
      platformMountDir = 0;
    } else if (platformMountDir !== 0 && pPos.y < 2.8 && physics.player.grounded && pPos.x > 5.0 && pPos.x < 25.0) {
      platformMountDir = 0;
    }

    if (crossingDir !== 0) {
      moveX = crossingDir;
      if (
        pPos.x >= pitMinX - 0.2 &&
        pPos.x <= pitMaxX + 0.2 &&
        pVel.y < 1.5 &&
        physics.player.airJumpsRemaining > 0
      ) {
        jumpPressed = true;
      }
    } else if (
      activeBoss !== null &&
      activeBoss.bossActionState !== 'idle' &&
      Math.abs(activeBoss.bodies.torso.getPosition().x - pPos.x) < 4.2
    ) {
      const bx = activeBoss.bodies.torso.getPosition().x;
      moveX = pPos.x >= bx ? 1 : -1;
      if (
        (playerLeftSide && pPos.x > 9.8 && moveX > 0) ||
        (!playerLeftSide && pPos.x < 20.2 && moveX < 0)
      ) {
        moveX = -moveX;
      }
      if (physics.player.grounded) {
        jumpPressed = true;
      }
    } else if (platformMountDir !== 0) {
      moveX = platformMountDir;
      if (physics.player.grounded) {
        jumpPressed = true;
      }
    } else if (targetDropX !== null) {
      moveX = targetDropX > pPos.x + 0.35 ? 1 : targetDropX < pPos.x - 0.35 ? -1 : 0;
    } else if (nearest !== null) {
      const tPos = nearest.bodies.torso.getPosition();
      const dx = tPos.x - pPos.x;
      const dy = tPos.y - pPos.y;
      const absDx = Math.abs(dx);
      const targetAcrossPit =
        (playerLeftSide && tPos.x > pitMinX - 0.4) ||
        (!playerLeftSide && tPos.x < pitMaxX + 0.4);
      const isGroundTarget =
        nearest.archetype !== 'bat' && nearest.archetype !== 'boss_dragon';
      const hasRangedSlashes = upgradeSystem.modifiers.splitStrikeCount > 0;
      const idealRange =
        hasRangedSlashes && (activeBoss !== null || nearest.archetype === 'golem_small')
          ? 3.8
          : hasRangedSlashes
            ? 2.8
            : desiredSlot === 3
              ? 1.55
              : desiredSlot === 2
                ? 1.35
                : 1.25;

      // If perched on a side platform or snagged near wall/edge while target is far or below, disengage cleanly
      if (pPos.y > 3.8 && Math.abs(pVel.y) < 1.2 && (absDx > 3.8 || dy < -1.2)) {
        if (pPos.x > 27.6) {
          moveX = -1;
        } else if (pPos.x < 2.4) {
          moveX = 1;
        } else if (pPos.x > 25.5) {
          moveX = 1;
        } else if (pPos.x < 4.5) {
          moveX = -1;
        } else if (pPos.x > 10.5 && pPos.x < 11.4) {
          moveX = 0.7;
          if (step % 6 === 0) swingTriggered = true;
        } else if (pPos.x < 19.5 && pPos.x > 18.6) {
          moveX = -0.7;
          if (step % 6 === 0) swingTriggered = true;
        } else if (absDx < 1.6 && (pPos.x <= 5.0 || pPos.x >= 25.0)) {
          moveX = playerLeftSide ? 1 : -1;
        } else {
          moveX = playerLeftSide ? -1 : 1;
        }
        if (Math.abs(pVel.x) < 0.25 && physics.player.grounded && step % 8 === 0) {
          jumpPressed = true;
        }
      } else if (targetAcrossPit) {
        if (stepsSinceKill > 360 && pPos.y < 3.0 && physics.player.grounded) {
          if ((playerLeftSide && pPos.x <= 9.0) || (!playerLeftSide && pPos.x >= 21.0)) {
            crossingDir = playerLeftSide ? 1 : -1;
            moveX = crossingDir;
          } else {
            moveX = playerLeftSide ? -1 : 1;
          }
        } else {
          const waitX = playerLeftSide ? 8.5 : 21.5;
          moveX = waitX > pPos.x + 0.45 ? 1 : waitX < pPos.x - 0.45 ? -1 : 0;
        }
      } else if (isGroundTarget && pPos.y < 3.6 && tPos.y > 3.6 && stepsSinceKill > 90) {
        // Stranded ground enemy on platform: run out to x <= 3.2 / >= 26.8 so jump clears overhang cleanly
        if (playerLeftSide) {
          if (pPos.x > 3.2) {
            moveX = -1;
          } else {
            platformMountDir = 1;
            moveX = 1;
            if (physics.player.grounded) {
              jumpPressed = true;
            }
          }
        } else {
          if (pPos.x < 26.8) {
            moveX = 1;
          } else {
            platformMountDir = -1;
            moveX = -1;
            if (physics.player.grounded) {
              jumpPressed = true;
            }
          }
        }
      } else if (
        pPos.y < 3.6 &&
        tPos.y > 4.0 &&
        ((pPos.x > 4.2 && pPos.x < 10.6) || (pPos.x > 19.4 && pPos.x < 25.8))
      ) {
        // Step out from under platform overhang so jumping mounts platform cleanly
        moveX = playerLeftSide ? -1 : 1;
      } else if (absDx > idealRange + 0.25) {
        moveX = dx > 0 ? 1 : -1;
      } else if (absDx < idealRange - 0.35 && Math.abs(dy) < 1.2) {
        // Kite away from enemy ONLY if it moves away from spike_pit; otherwise stay put or jump over
        const kiteDir = dx >= 0 ? -0.65 : 0.65;
        if ((playerLeftSide && kiteDir > 0 && pPos.x > 8.2) || (!playerLeftSide && kiteDir < 0 && pPos.x < 21.8)) {
          moveX = 0;
          if (physics.player.grounded && step % 15 === 0) {
            jumpPressed = true;
          }
        } else {
          moveX = kiteDir;
        }
      } else if (!isGroundTarget && dy > 1.2 && absDx < 1.0) {
        // Step slightly aside from directly under flying bat to stay inside shoulder arc
        moveX = pPos.x > 5.0 ? -0.8 : 0.8;
      } else {
        moveX = 0;
      }

      // Jump when chasing elevated/flying enemies (from clear floor or platform top)
      if (dy > 0.7 && absDx < 3.8 && physics.player.grounded && step % 9 === 0) {
        const underLeftPlat = pPos.y < 3.6 && pPos.x > 4.2 && pPos.x < 10.6;
        const underRightPlat = pPos.y < 3.6 && pPos.x > 19.4 && pPos.x < 25.8;
        if (!underLeftPlat && !underRightPlat) {
          jumpPressed = true;
        }
      }
    }

    // Always aim & swing at nearest enemy even while dodging or picking up supply drops
    if (nearest !== null) {
      const tPos = nearest.bodies.torso.getPosition();
      const dx = tPos.x - pPos.x;
      const dy = tPos.y - pPos.y;
      const absDx = Math.abs(dx);
      const isGroundTarget =
        nearest.archetype !== 'bat' && nearest.archetype !== 'boss_dragon';
      const hasRangedSlashes = upgradeSystem.modifiers.splitStrikeCount > 0;
      const swingPeriod = desiredSlot === 2 ? 12 : 10;
      const halfPeriod = swingPeriod >> 1;
      const phase = step % swingPeriod;
      if (hasRangedSlashes && (Math.hypot(dx, dy) > 2.2 || !isGroundTarget)) {
        const directAngle = Math.atan2(dy, dx);
        pointerWorldX = tPos.x;
        pointerWorldY = tPos.y;
        aimAngleRad = directAngle;
      } else {
        const facingRight = dx >= 0;
        const clampedDy = Math.max(-0.9, Math.min(0.9, dy));
        const baseAngle = facingRight
          ? Math.atan2(clampedDy, Math.max(0.8, absDx))
          : Math.atan2(clampedDy, -Math.max(0.8, absDx));
        const sweepOffset = facingRight
          ? phase < halfPeriod
            ? 0.78
            : -0.95
          : phase < halfPeriod
            ? -0.78
            : 0.95;
        const sweepAngle = baseAngle + sweepOffset;
        pointerWorldX = pPos.x + Math.cos(sweepAngle) * 2.5;
        pointerWorldY = pPos.y + Math.sin(sweepAngle) * 2.5;
        aimAngleRad = sweepAngle;
      }
      if (Math.hypot(dx, dy) < 11.5 && phase === halfPeriod) {
        swingTriggered = true;
      }
    }

    // Unblock barrels or obstacles on floor by swinging into them (only hop when NOT crossing toward bounce pad)
    if (
      pPos.y < 3.4 &&
      Math.abs(moveX) > 0.4 &&
      Math.abs(pVel.x) < 0.35
    ) {
      const dir = moveX >= 0 ? 1 : -1;
      pointerWorldX = pPos.x + dir * 1.4;
      pointerWorldY = pPos.y - (step % 10 < 5 ? -0.8 : 0.9);
      aimAngleRad = Math.atan2(pointerWorldY - pPos.y, pointerWorldX - pPos.x);
      if (step % 8 === 0) {
        swingTriggered = true;
      }
      if (crossingDir === 0 && (pPos.x < 9.2 || pPos.x > 20.8) && physics.player.grounded && step % 12 === 0) {
        jumpPressed = true;
      }
    }

    const overPit = pPos.x >= pitMinX - 0.9 && pPos.x <= pitMaxX + 0.9;
    if (crossingDir === 0) {
      if (overPit) {
        moveX = pPos.x >= SPIKE_PIT_DEF.centerX ? 1 : -1;
        if (pPos.y < ARENA_FLOOR_Y_M + 3.2 && (physics.player.grounded || physics.player.airJumpsRemaining > 0)) {
          jumpPressed = true;
        }
      } else if (pPos.y < 3.6 && playerLeftSide && pPos.x > 9.4 && moveX > 0) {
        moveX = -0.85;
      } else if (pPos.y < 3.6 && !playerLeftSide && pPos.x < 20.6 && moveX < 0) {
        moveX = 0.85;
      }
    } else if (crossingDir > 0) {
      if (pPos.x >= 10.6 && pPos.x <= 12.9) {
        if (physics.player.grounded) {
          jumpPressed = true;
        } else if (pVel.y <= 0 && pPos.y < 3.6) {
          moveX = -1;
        }
      }
    } else if (crossingDir < 0) {
      if (pPos.x <= 19.4 && pPos.x >= 17.1) {
        if (physics.player.grounded) {
          jumpPressed = true;
        } else if (pVel.y <= 0 && pPos.y < 3.6) {
          moveX = 1;
        }
      }
    }

    // Stay clear of arena walls
    if (pPos.x < ARENA_LEFT_WALL_X_M + 1.2 && moveX < 0) moveX = 1;
    if (pPos.x > ARENA_RIGHT_WALL_X_M - 1.2 && moveX > 0) moveX = -1;
    if (pVel.y < -5 && overPit && physics.player.airJumpsRemaining > 0) {
      jumpPressed = true;
    }

    input.moveX = moveX;
    input.jumpPressed = jumpPressed;
    input.aimAngleRad = aimAngleRad;
    input.aimActive = true;
    input.swingTriggered = swingTriggered;
    input.pointerWorldX = pointerWorldX;
    input.pointerWorldY = pointerWorldY;

    physics.applyInput(input);
    const stepOut = physics.step(FIXED_DT_SEC, VELOCITY_ITERATIONS, POSITION_ITERATIONS);
    for (let e = 0; e < stepOut.specialEventCount; e++) {
      if (stepOut.specialEvents[e].kind === 'boss_telegraph') {
        sawBossTelegraph = true;
      }
    }
    for (let h = 0; h < stepOut.hazardEventCount; h++) {
      const he = stepOut.hazardEvents[h];
      if (he.kind === 'spike_kill' && he.fighterId === physics.player.fighterId) {
        deathCause = 'spike_pit';
      }
    }
    if (physics.player.dead && deathCause === 'none') {
      deathCause = 'combat_damage';
    }
    waveManager.update(FIXED_DT_SEC, physics);
  }

  const outcome: SimRunSummary['outcome'] =
    waveManager.runState === 'victory'
      ? 'victory'
      : waveManager.runState === 'gameover'
        ? 'gameover'
        : 'timeout';

  return {
    seed,
    outcome,
    deathCause,
    finalWave: waveManager.currentWave,
    steps: step,
    kills: waveManager.totalKilled,
    draftCount,
    draftedCards,
    sawGolemSpawn,
    golemMaxHp,
    golemMassScale,
    sawDragonSpawn,
    dragonMaxHp,
    sawBossTelegraph,
  };
}

describe('Week 5 5-Run Boss Balance Simulation (R4 / BALANCE.md §8.2)', () => {
  it('achieves a 40%-80% win rate (2-4 victories out of 5 seeded Wave 1-10 Roguelite runs) with 0 timeouts and verified boss scaling/telegraphs', () => {
    const seeds = [101, 202, 303, 404, 505] as const;
    const summaries = seeds.map((seed) => runSimulatedWave1To10(seed));

    for (const s of summaries) {
      expect(s.outcome).not.toBe('timeout');
      if (s.finalWave >= 5) {
        expect(s.sawGolemSpawn).toBe(true);
        expect(s.golemMaxHp).toBe(ROGUELITE_BOSS_HP.boss_golem);
        expect(s.golemMassScale).toBe(5.0);
        expect(s.sawBossTelegraph).toBe(true);
      }
      if (s.outcome === 'victory') {
        expect(s.draftCount).toBe(4);
        expect(s.sawDragonSpawn).toBe(true);
        expect(s.dragonMaxHp).toBe(ROGUELITE_BOSS_HP.boss_dragon);
      }
    }

    const victories = summaries.filter((s) => s.outcome === 'victory').length;
    const winRate = victories / summaries.length;
    expect(winRate).toBeGreaterThanOrEqual(0.4);
    expect(winRate).toBeLessThanOrEqual(0.8);
    expect(summaries.some((s) => s.sawDragonSpawn)).toBe(true);
  }, 60000);
});
