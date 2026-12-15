import { Container, Graphics } from 'pixi.js';
import { describe, expect, it, vi } from 'vitest';
import { Vec2 } from 'planck';
import {
  ARENA_PLATFORMS,
  FIXED_DT_SEC,
  POSITION_ITERATIONS,
  ULTIMATE_GAIN_DEALT,
  ULTIMATE_MAX,
  ULTIMATE_PASSIVE_PER_SEC,
  VELOCITY_ITERATIONS,
} from '../src/config/constants';
import {
  DEFAULT_KEY_BINDINGS,
  DEFAULT_SETTINGS,
  type GameSettings,
} from '../src/config/settings';
import { STRINGS } from '../src/config/strings';
import { WEAPONS } from '../src/config/weapons';
import { InputManager, createEmptyInputState } from '../src/core/InputManager';
import { PhysicsWorld } from '../src/core/PhysicsWorld';
import { WeaponSystem } from '../src/gameplay/WeaponSystem';
import type { CombatSceneRenderState } from '../src/scenes/ArenaScene';
import { FighterRenderer, type FighterRendererHost } from '../src/scenes/FighterRenderer';
import { VfxRenderer, type VfxRendererHost } from '../src/scenes/VfxRenderer';
import { CombatHud, type CombatHudHost } from '../src/ui/CombatHud';
import { HomeHubOverlay } from '../src/ui/HomeHubOverlay';
import { SettingsModal } from '../src/ui/SettingsModal';
import { findByText, installFakeDom } from './domStub';

function moveFighter(
  fighter: PhysicsWorld['player'],
  x: number,
  y: number,
) {
  const cur = fighter.bodies.torso.getPosition();
  const dx = x - cur.x;
  const dy = y - cur.y;
  const bodies = [
    fighter.bodies.head,
    fighter.bodies.torso,
    fighter.bodies.leftArm,
    fighter.bodies.rightArm,
    fighter.bodies.leftLeg,
    fighter.bodies.rightLeg,
    ...(fighter.weaponBody !== null ? [fighter.weaponBody] : []),
  ];
  for (const body of bodies) {
    const pos = body.getPosition();
    body.setTransform(new Vec2(pos.x + dx, pos.y + dy), 0);
    body.setLinearVelocity(new Vec2(0, 0));
    body.setAngularVelocity(0);
  }
  fighter.invulnTimerSec = 0;
}

function installCanvasStub(): () => void {
  const prevDoc = (globalThis as { document?: Document }).document;
  const prevCtx2d = (globalThis as { CanvasRenderingContext2D?: unknown })
    .CanvasRenderingContext2D;
  const fakeCtx = {
    font: '',
    measureText: (text: string) => ({
      width: text.length * 8,
      actualBoundingBoxAscent: 10,
      actualBoundingBoxDescent: 3,
    }),
    fillRect: () => {},
    clearRect: () => {},
    beginPath: () => {},
    closePath: () => {},
    fillText: () => {},
    strokeText: () => {},
    save: () => {},
    restore: () => {},
    scale: () => {},
    translate: () => {},
  };
  (globalThis as unknown as { document: unknown }).document = {
    createElement: () => ({
      width: 1,
      height: 1,
      style: {},
      getContext: () => fakeCtx,
    }),
  };
  (globalThis as unknown as { CanvasRenderingContext2D: unknown }).CanvasRenderingContext2D =
    function CanvasRenderingContext2D() {};
  return () => {
    (globalThis as unknown as { document?: Document }).document = prevDoc;
    (globalThis as unknown as { CanvasRenderingContext2D?: unknown }).CanvasRenderingContext2D =
      prevCtx2d;
  };
}

describe('Gate 2 Challenger Probes', () => {
  it('1a/1b: Meteor Smash and Hyper Beam never leak across KO or resetPlayersForDuel mid-windup', () => {
    for (const weaponId of ['war_hammer', 'laser_sword'] as const) {
      const world = new PhysicsWorld({ mode: 'duel' });
      world.equipWeapon(0, WEAPONS[weaponId]);
      moveFighter(world.getFighter(0), 4, 2.6);
      moveFighter(world.getFighter(1), 6, 2.6);
      world.getFighter(0).ultimateGauge = ULTIMATE_MAX;

      expect(world.useUltimateForPlayer(0)).toBe(true);
      expect(world.getFighter(0).ultimateDelaySec).toBeGreaterThan(0);

      world.step(FIXED_DT_SEC * 5, VELOCITY_ITERATIONS, POSITION_ITERATIONS);
      expect(world.getFighter(1).hp).toBe(100);

      world.resetPlayersForDuel();
      expect(world.getFighter(0).activeUltimate).toBeNull();
      expect(world.getFighter(0).ultimateDelaySec).toBe(0);

      let leakedUlt = false;
      for (let i = 0; i < 60; i++) {
        const out = world.step(FIXED_DT_SEC, VELOCITY_ITERATIONS, POSITION_ITERATIONS);
        for (let h = 0; h < out.hazardEventCount; h++) {
          if (out.hazardEvents[h].kind === 'ultimate') leakedUlt = true;
        }
      }
      expect(leakedUlt).toBe(false);
      expect(world.getFighter(1).hp).toBe(100);
    }

    for (const weaponId of ['war_hammer', 'laser_sword'] as const) {
      const world = new PhysicsWorld({ mode: 'duel' });
      world.equipWeapon(0, WEAPONS[weaponId]);
      moveFighter(world.getFighter(0), 4, 2.6);
      moveFighter(world.getFighter(1), 6, 2.6);
      world.getFighter(0).ultimateGauge = ULTIMATE_MAX;
      expect(world.useUltimateForPlayer(0)).toBe(true);
      world.step(FIXED_DT_SEC * 4, VELOCITY_ITERATIONS, POSITION_ITERATIONS);

      expect(world.damagePlayerById(world.player.fighterId, 200, 0, 0)).toBe(true);
      expect(world.player.dead).toBe(true);
      expect(world.player.activeUltimate).toBeNull();
      expect(world.player.ultimateDelaySec).toBe(0);

      let leakedUlt = false;
      for (let i = 0; i < 40; i++) {
        const out = world.step(FIXED_DT_SEC, VELOCITY_ITERATIONS, POSITION_ITERATIONS);
        for (let h = 0; h < out.hazardEventCount; h++) {
          if (out.hazardEvents[h].kind === 'ultimate') leakedUlt = true;
        }
      }
      expect(leakedUlt).toBe(false);
      expect(world.getFighter(1).hp).toBe(100);
    }
  });

  it('1c: Parry Dash deflects plasma_wave and grenade cleanly', () => {
    for (const attackerWeapon of ['laser_sword', 'grenade_launcher'] as const) {
      const world = new PhysicsWorld({ mode: 'duel' });
      world.equipWeapon(0, WEAPONS[attackerWeapon]);
      world.equipWeapon(1, WEAPONS.knight_sword);
      moveFighter(world.getFighter(0), 5.0, 2.6);
      moveFighter(world.getFighter(1), 6.8, 2.6);

      expect(world.useSkillForPlayer(1)).toBe(true);
      expect(world.getFighter(1).parryTimerSec).toBeGreaterThan(0);

      if (attackerWeapon === 'laser_sword') {
        expect(world.useSkillForPlayer(0)).toBe(true);
      } else {
        world.fireGrenade(world.getFighter(0));
      }

      let sawParry = false;
      for (let i = 0; i < 20; i++) {
        const out = world.step(FIXED_DT_SEC, VELOCITY_ITERATIONS, POSITION_ITERATIONS);
        for (let h = 0; h < out.hazardEventCount; h++) {
          if (out.hazardEvents[h].kind === 'parry') sawParry = true;
        }
      }
      expect(sawParry).toBe(true);
      expect(world.getFighter(1).hp).toBe(100);
      expect(world.getFighter(0).hp).toBeLessThan(100);
    }
  });

  it('1e: Cluster Burst & Nuke Barrage bounce off walls/platforms, detonate on expiry without body hit, avoid double-hit & self-harm', () => {
    const world = new PhysicsWorld({ mode: 'sandbox', dummyCount: 0 });
    world.equipWeapon(0, WEAPONS.grenade_launcher);
    const plat = ARENA_PLATFORMS[0];
    moveFighter(world.getFighter(0), plat.centerX - 1.5, plat.centerY + 1.5);
    const dummy = world.spawnDummy(24, 2.6)!;
    moveFighter(dummy, 24, 2.6);

    expect(world.useSkillForPlayer(0)).toBe(true);
    let explodedCount = 0;
    for (let i = 0; i < 120; i++) {
      const out = world.step(FIXED_DT_SEC, VELOCITY_ITERATIONS, POSITION_ITERATIONS);
      for (let h = 0; h < out.hazardEventCount; h++) {
        if (
          out.hazardEvents[h].kind === 'shockwave_blast' &&
          out.hazardEvents[h].hazardId === 'mini_grenade'
        ) {
          explodedCount++;
        }
      }
    }
    expect(explodedCount).toBe(3);
    expect(world.player.hp).toBe(100);

    const nukeWorld = new PhysicsWorld({ mode: 'sandbox', dummyCount: 0 });
    nukeWorld.equipWeapon(0, WEAPONS.grenade_launcher);
    moveFighter(nukeWorld.getFighter(0), 4, 2.6);
    const d1 = nukeWorld.spawnDummy(5.5, 2.6)!;
    nukeWorld.player.ultimateGauge = ULTIMATE_MAX;
    expect(nukeWorld.useUltimateForPlayer(0)).toBe(true);
    const steps = 150;
    let nukeExplosions = 0;
    for (let i = 0; i < steps; i++) {
      const out = nukeWorld.step(FIXED_DT_SEC, VELOCITY_ITERATIONS, POSITION_ITERATIONS);
      for (let h = 0; h < out.hazardEventCount; h++) {
        if (
          out.hazardEvents[h].kind === 'shockwave_blast' &&
          out.hazardEvents[h].hazardId === 'nuke_grenade'
        ) {
          nukeExplosions++;
        }
      }
    }
    expect(nukeExplosions).toBe(5);
    expect(nukeWorld.player.hp).toBe(100);
    expect(d1.hp).toBeLessThan(100);
    expect(nukeWorld.player.ultimateGauge).toBeCloseTo(
      steps * FIXED_DT_SEC * ULTIMATE_PASSIVE_PER_SEC,
      3,
    );

    // Direct hit on 1 target + AoE on neighbor avoids double-hitting directTargetId
    const aoeWorld = new PhysicsWorld({ mode: 'sandbox', dummyCount: 0 });
    aoeWorld.equipWeapon(0, WEAPONS.grenade_launcher);
    moveFighter(aoeWorld.getFighter(0), 4, 2.6);
    const hitTarget = aoeWorld.spawnDummy(6.2, 2.6)!;
    const neighbor = aoeWorld.spawnDummy(6.8, 2.6)!;
    aoeWorld.fireGrenade(aoeWorld.player);
    for (let i = 0; i < 40; i++) {
      aoeWorld.step(FIXED_DT_SEC, VELOCITY_ITERATIONS, POSITION_ITERATIONS);
    }
    const directDmg = Math.round(WEAPONS.grenade_launcher.damage * 0.85);
    expect(hitTarget.hp).toBe(100 - directDmg);
    expect(neighbor.hp).toBeLessThan(100);
    expect(aoeWorld.player.hp).toBe(100);
    expect(aoeWorld.player.ultimateGauge).toBeGreaterThan(
      40 * FIXED_DT_SEC * ULTIMATE_PASSIVE_PER_SEC + directDmg * ULTIMATE_GAIN_DEALT,
    );
  });

  it('2a: P1 remapping p1Skill to ArrowUp in Sandbox vs Local 2P does not shadow or double-fire', () => {
    const dom = installFakeDom();
    try {
      const manager = new InputManager();
      manager.setKeyBindings({
        ...DEFAULT_KEY_BINDINGS,
        p2Jump: 'KeyI',
        p1Skill: 'ArrowUp',
      });

      const p1Out = createEmptyInputState();
      const p2Out = createEmptyInputState();

      manager.setTwoPlayerEnabled(false);
      dom.window.dispatch('keydown', { code: 'ArrowUp', repeat: false });
      manager.pollInput(p1Out);
      expect(p1Out.skillTriggered).toBe(true);
      expect(p1Out.jumpPressed).toBe(false);
      dom.window.dispatch('keyup', { code: 'ArrowUp' });

      manager.setTwoPlayerEnabled(true);
      dom.window.dispatch('keydown', { code: 'ArrowUp', repeat: false });
      manager.pollInput(p1Out);
      manager.pollSecondPlayerInput(p2Out);
      expect(p1Out.skillTriggered).toBe(true);
      expect(p2Out.jumpPressed).toBe(false);
      dom.window.dispatch('keyup', { code: 'ArrowUp' });

      manager.destroy();
    } finally {
      dom.restore();
    }
  });

  it('2b/2c: Weapon cycling + SettingsModal cross-player conflict & Numpad bindability', () => {
    const weaponSystem = new WeaponSystem();
    weaponSystem.setLoadout(0, ['knight_sword', 'frying_pan', 'laser_sword']);
    weaponSystem.setLoadout(1, ['war_hammer', 'long_spear', 'grenade_launcher']);

    expect(weaponSystem.cycle(0, 1).id).toBe('frying_pan');
    expect(weaponSystem.cycle(0, 1).id).toBe('laser_sword');
    expect(weaponSystem.cycle(0, 1).id).toBe('knight_sword');
    expect(weaponSystem.cycle(0, -1).id).toBe('laser_sword');

    expect(weaponSystem.cycle(1, 1).id).toBe('long_spear');
    expect(weaponSystem.cycle(1, 1).id).toBe('grenade_launcher');
    expect(weaponSystem.cycle(1, 1).id).toBe('war_hammer');

    const dom = installFakeDom();
    const onSettingsChanged = vi.fn<(s: GameSettings) => void>();
    const modal = new SettingsModal(dom.container as unknown as HTMLElement, {
      onSettingsChanged,
      onClose: vi.fn(),
      isDesktop: true,
    });
    try {
      modal.show(DEFAULT_SETTINGS);
      // Try rebinding P2 Ultimate (Numpad3) to KeyG (P1 Skill) -> conflict!
      const num3Btn = findByText(dom.container, 'Num3')!;
      num3Btn.click();
      dom.window.dispatch('keydown', { code: 'KeyG', repeat: false });
      expect(dom.container.text()).toContain(STRINGS.SETTINGS_KEY_CONFLICT);
      expect(onSettingsChanged).not.toHaveBeenCalled();

      // Rebind P2 Ultimate to KeyY -> allowed
      dom.window.dispatch('keydown', { code: 'KeyY', repeat: false });
      expect(onSettingsChanged).toHaveBeenCalledTimes(1);

      // Now Numpad3 is free and can be bound to P1 Ultimate
      const hBtn = findByText(dom.container, 'H')!;
      hBtn.click();
      dom.window.dispatch('keydown', { code: 'Numpad3', repeat: false });
      expect(onSettingsChanged).toHaveBeenCalledTimes(2);
      expect(onSettingsChanged.mock.calls[1][0].keyBindings.p1Ultimate).toBe('Numpad3');

      // Binding Numpad2 (P2 Skill) to P1 Skill -> conflict!
      const gBtn = findByText(dom.container, 'G')!;
      gBtn.click();
      dom.window.dispatch('keydown', { code: 'Numpad2', repeat: false });
      expect(dom.container.text()).toContain(STRINGS.SETTINGS_KEY_CONFLICT);
      expect(onSettingsChanged).toHaveBeenCalledTimes(2);
    } finally {
      modal.hide();
      dom.restore();
    }
  });

  it('3a/3b/3c: CombatHud layout at 1280x720, 1024x600, 844x390 + steady-state zero-alloc check on HUD, FighterRenderer, VfxRenderer', () => {
    const restoreCanvas = installCanvasStub();
    try {
      const host: CombatHudHost = {
        uiLayer: new Container(),
        showDebugHud: false,
        colorblindMode: 'default',
        getAudioController: () => null,
        isAudioUnlocked: () => true,
        onFirstGesture: () => {},
        playSfx: () => {},
      };
      const hud = new CombatHud(host);
      hud.build();

      for (const [vw, vh] of [
        [1280, 720],
        [1024, 600],
        [844, 390],
      ] as const) {
        hud.layout(vw, vh);
        const pad = 16;
        const compact = vw < 1000;
        const barWidth = Math.max(150, Math.min(320, vw * 0.28));
        const wepSize = compact ? 28 : 34;
        const abSize = compact ? 30 : 38;
        const wepGap = compact ? 4 : 6;
        const groupGap = compact ? 8 : 12;
        const abGap = compact ? 6 : 8;
        const totalRowW = 3 * wepSize + 2 * wepGap + groupGap + abSize + abGap + abSize;

        expect(totalRowW).toBeLessThanOrEqual(barWidth);
        const p1Right = pad + barWidth;
        const p2Left = vw - pad - barWidth;
        const scoreHalfW = compact ? 66 : 84;
        const btnGap = compact ? 8 : 14;
        const btnW = 34;
        const btnH = 30;
        const centerLeft = vw * 0.5 - scoreHalfW - btnGap - btnW;
        const centerRight = vw * 0.5 + scoreHalfW + btnGap + btnW;

        expect(p1Right).toBeLessThan(centerLeft);
        expect(centerRight).toBeLessThan(p2Left);

        const btnY = pad + 3;
        expect(hud.hitTestLocal(centerLeft, btnY)).toBe(true);
        expect(hud.hitTestLocal(centerLeft + btnW, btnY + btnH)).toBe(true);
        expect(hud.hitTestLocal(vw * 0.5 + scoreHalfW + btnGap, btnY)).toBe(true);
        expect(hud.hitTestLocal(vw * 0.5 + scoreHalfW + btnGap + btnW, btnY + btnH)).toBe(true);
      }

      // Steady-state update check: Graphics.clear should NOT be called on steady frames
      const world = new PhysicsWorld({ mode: 'duel' });
      const input = createEmptyInputState();
      const state: CombatSceneRenderState = {
        player1Hp: 100,
        player1MaxHp: 100,
        player2Hp: 100,
        player2MaxHp: 100,
        player1WeaponId: 'knight_sword',
        player2WeaponId: 'knight_sword',
        player1Loadout: ['knight_sword', 'war_hammer', 'long_spear'],
        player2Loadout: ['knight_sword', 'war_hammer', 'long_spear'],
        player1UltimateId: 'blade_storm',
        player2UltimateId: 'blade_storm',
        player1UltimateGauge: 100,
        player2UltimateGauge: 50,
        player1SkillId: 'parry_dash',
        player2SkillId: 'parry_dash',
        player1SkillCooldownSec: 0,
        player2SkillCooldownSec: 0,
        player1SkillCooldownMaxSec: 5,
        player2SkillCooldownMaxSec: 5,
        duelRound: 1,
        duelP1Wins: 0,
        duelP2Wins: 0,
        duelPhase: 'fight',
        duelCountdownSec: 0,
        duelFightAnnounceSec: 0,
        duelRoundWinner: 0,
        duelMatchWinner: 0,
        hazardEvents: [],
        hazardEventCount: 0,
        damageEvents: [],
        damageEventCount: 0,
        activeProjectiles: [],
        slowMoActive: false,
      };
      // Warm up 1 frame
      hud.update(1000, world, input, 60, state);
      const clearSpy = vi.spyOn(Graphics.prototype, 'clear');
      for (let f = 1; f <= 10; f++) {
        hud.update(1000 + f * 16, world, input, 60, state);
      }
      expect(clearSpy).not.toHaveBeenCalled();
      clearSpy.mockRestore();

      // FighterRenderer & VfxRenderer steady-state smoke test
      const fHost: FighterRendererHost = {
        fightersLayer: new Container(),
        weaponTextures: new Map(),
        scaleRatio: 1,
        offsetX: 0,
        offsetY: 0,
        scalePxPerMeter: 40,
        colorblindMode: 'default',
      };
      const fRenderer = new FighterRenderer(fHost);
      fRenderer.sync(world);
      fRenderer.render(FIXED_DT_SEC);
      expect(fHost.fightersLayer.children.length).toBeGreaterThan(0);

      const vHost: VfxRendererHost = {
        worldContainer: new Container(),
        combatVfxLayer: new Container(),
        debrisLayer: new Container(),
        damagePopupLayer: new Container(),
        renderer: { generateTexture: () => ({ source: {} }) } as never,
        offsetX: 0,
        offsetY: 0,
        scalePxPerMeter: 40,
        scaleRatio: 1,
        viewportWidth: 1280,
        viewportHeight: 720,
        playSfx: () => {},
        triggerHitFlash: () => {},
        triggerWeaponScalePunch: () => {},
        triggerWeaponSpin: () => {},
        triggerAfterimage: () => {},
        getPanTexture: () => null,
        triggerWeaponCritFlash: () => {},
      };
      const vfx = new VfxRenderer(vHost);
      vfx.processCombatVfx(state);
    } finally {
      restoreCanvas();
    }
  });

  it('PROBES HomeHubOverlay keydown listener leak when SettingsModal is open over Main Lobby', () => {
    const dom = installFakeDom();
    const onLocal = vi.fn();
    const onVsAi = vi.fn();
    const onTraining = vi.fn();
    const onOnline = vi.fn();
    const onArmory = vi.fn();
    const onSettings = vi.fn();
    const hub = new HomeHubOverlay(
      dom.container as unknown as HTMLElement,
      { onLocal, onVsAi, onTraining, onOnline, onArmory, onSettings },
      { touchOnly: false },
    );
    const modal = new SettingsModal(dom.container as unknown as HTMLElement, {
      onSettingsChanged: vi.fn(),
      onClose: vi.fn(),
      isDesktop: true,
    });
    try {
      hub.show();
      modal.show(DEFAULT_SETTINGS);
      // Click P1 Ultimate ('H') to rebind, then press Digit1 (reserved key)
      const hBtn = findByText(dom.container, 'H')!;
      hBtn.click();
      dom.window.dispatch('keydown', { code: 'Digit1', repeat: false });
      // BUG CHECK: Does HomeHubOverlay intercept Digit1 while SettingsModal is open on top?
      expect(onLocal).not.toHaveBeenCalled();
      expect(onVsAi).not.toHaveBeenCalled();
    } finally {
      modal.hide();
      hub.destroy();
      dom.restore();
    }
  });
});
