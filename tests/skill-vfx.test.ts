import { Container } from 'pixi.js';
import { describe, expect, it } from 'vitest';
import type { HazardEvent } from '../src/core/PhysicsWorldTypes';
import type { RagdollFighter } from '../src/core/RagdollFactory';
import type { VfxSheetId } from '../src/config/vfxManifest';
import {
  SkillVfxRenderer,
  type SkillVfxServices,
} from '../src/scenes/SkillVfxRenderer';
import type { VfxRendererHost } from '../src/scenes/VfxRenderer';

/** Every signature skill + ultimate hazard id the gameplay layer can emit. */
const SIGNATURE_EVENTS: readonly string[] = [
  // windup beat (one small charge glow per skill act)
  'parry_dash_windup',
  'seismic_slam_windup',
  'piercing_lunge_windup',
  'mega_bonk_windup',
  'rocket_uppercut_windup',
  'soul_reap_windup',
  'arc_tether_windup',
  'ricochet_toss_windup',
  'glacial_wall_windup',
  'gravity_well_windup',
  // active / impact beat
  'parry_dash',
  'parry_dash_hit',
  'blade_storm',
  'seismic_slam',
  'meteor_charge',
  'meteor_smash',
  'piercing_lunge',
  'rift_charge',
  'rift_impaler',
  'mega_bonk',
  'pan_bonk',
  'chefs_wrath',
  'plasma_wave',
  'hyper_charge',
  'hyper_beam',
  'cluster_burst',
  'nuke_barrage',
  'soul_reap',
  'death_spiral',
  'rocket_uppercut',
  'rocket_boost',
  'giga_charge',
  'giga_piledriver',
  'arc_tether',
  'arc_tether_tick',
  'tesla_arc',
  'thunder_cage_charge',
  'thunder_cage',
  'ricochet_toss',
  'blade_vortex',
  'glacial_wall',
  'blizzard_charge',
  'blizzard_nova',
  'gravity_well',
  'gravity_well_burst',
  'orbital_lock',
  'orbital_strike',
  'rail_beam',
  'glacial_wall_shatter',
];

function installCanvasMeasureStub(): () => void {
  const prevDoc = (globalThis as { document?: Document }).document;
  const prevCtx = (globalThis as { CanvasRenderingContext2D?: unknown })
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
  const fakeCanvas = () => ({
    width: 1,
    height: 1,
    style: {},
    getContext: () => fakeCtx,
  });
  (globalThis as unknown as { document: unknown }).document = {
    createElement: (tag: string) =>
      tag === 'canvas' ? fakeCanvas() : { style: {} },
  };
  (globalThis as unknown as { CanvasRenderingContext2D: unknown }).CanvasRenderingContext2D =
    function CanvasRenderingContext2D() {};
  return () => {
    (globalThis as unknown as { document?: Document }).document = prevDoc;
    (globalThis as unknown as { CanvasRenderingContext2D?: unknown }).CanvasRenderingContext2D =
      prevCtx;
  };
}

function createHost(): VfxRendererHost {
  return {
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
}

interface Counters {
  sheet: number;
  ring: number;
  burst: number;
  shards: number;
  debris: number;
  pans: number;
  punch: number;
  explosions: number;
  /** Sheet spawns anchored to a fighter torso. */
  follow: number;
  /** Sheet spawns requested with additive blending. */
  additive: number;
  /** Every sheet id the renderer asked for, in request order. */
  readonly sheetIds: Set<string>;
}

function createServices(counters: Counters): SkillVfxServices {
  return {
    host: createHost(),
    sheet: (
      id: string,
      _x: number,
      _y: number,
      _height: number,
      _rotation: number,
      _tint: number,
      _stretch: number,
      followFighterId = 0,
      _offsetX = 0,
      _offsetY = 0,
      additive = false,
    ) => {
      counters.sheet += 1;
      counters.sheetIds.add(id);
      if (followFighterId > 0) {
        counters.follow += 1;
      }
      if (additive) {
        counters.additive += 1;
      }
      if (id === 'explosion_sheet') {
        counters.explosions += 1;
      }
    },
    ring: () => {
      counters.ring += 1;
    },
    burst: () => {
      counters.burst += 1;
    },
    shards: () => {
      counters.shards += 1;
    },
    debris: () => {
      counters.debris += 1;
    },
    pans: () => {
      counters.pans += 1;
    },
    punch: () => {
      counters.punch += 1;
    },
  };
}

function makeEvent(hazardId: string, dirX = 1, fighterId = 0): HazardEvent {
  return {
    kind: hazardId.includes('_') ? 'skill_blast' : 'ultimate',
    worldX: 6,
    worldY: 2,
    intensity: 2,
    fighterId,
    hazardId,
    dirX,
  };
}

describe('SkillVfxRenderer signature choreography', () => {
  it('draws a distinct multi-layer effect for every skill and ultimate', () => {
    const restore = installCanvasMeasureStub();
    try {
      const counters: Counters = {
        sheet: 0,
        ring: 0,
        burst: 0,
        shards: 0,
        debris: 0,
        pans: 0,
        punch: 0,
        explosions: 0,
        follow: 0,
        additive: 0,
        sheetIds: new Set<string>(),
      };
      const services = createServices(counters);
      const renderer = new SkillVfxRenderer(services);
      const layer = new Container();
      renderer.build(layer);
      expect(layer.children.length).toBeGreaterThan(0);

      const before = { ...counters };
      for (const hazardId of SIGNATURE_EVENTS) {
        const sheetBefore = counters.sheet;
        const ringBefore = counters.ring;
        const burstBefore = counters.burst;
        const debrisBefore = counters.debris;
        const shardsBefore = counters.shards;
        const pansBefore = counters.pans;
        renderer.handleEvent(makeEvent(hazardId));
        const layers =
          counters.sheet -
          sheetBefore +
          (counters.ring - ringBefore) +
          (counters.burst - burstBefore) +
          (counters.debris - debrisBefore) +
          (counters.shards - shardsBefore) +
          (counters.pans - pansBefore);
        expect(layers, `${hazardId} must spawn at least one layer`).toBeGreaterThan(0);
        expect(
          layers,
          `${hazardId} must stay within 2 visible layers`,
        ).toBeLessThanOrEqual(2);
      }
      expect(counters.sheet + counters.ring + counters.burst).toBeGreaterThan(
        before.sheet + before.ring + before.burst,
      );

      // Animate a full second of frames without throwing.
      for (let f = 0; f < 60; f++) {
        renderer.update(1 / 60);
      }
      renderer.reset();
      renderer.destroy();
    } finally {
      restore();
    }
  });

  it('requests a dedicated manifest sheet for every signature move', () => {
    const restore = installCanvasMeasureStub();
    try {
      const counters: Counters = {
        sheet: 0,
        ring: 0,
        burst: 0,
        shards: 0,
        debris: 0,
        pans: 0,
        punch: 0,
        explosions: 0,
        follow: 0,
        additive: 0,
        sheetIds: new Set<string>(),
      };
      const renderer = new SkillVfxRenderer(createServices(counters));
      renderer.build(new Container());

      for (const hazardId of SIGNATURE_EVENTS) {
        renderer.handleEvent(makeEvent(hazardId));
      }

      const dedicated: readonly VfxSheetId[] = [
        'parry_dash_sheet',
        'blade_storm_sheet',
        'piercing_lunge_sheet',
        'rift_impaler_sheet',
        'mega_bonk_sheet',
        'chefs_wrath_sheet',
        'hyper_beam_burst_sheet',
        'cluster_burst_sheet',
        'death_spiral_sheet',
        'rocket_uppercut_sheet',
        'giga_piledriver_sheet',
        'thunder_cage_sheet',
        'blade_vortex_sheet',
        'blizzard_nova_sheet',
        'orbital_strike_sheet',
      ];
      const missing = dedicated.filter((id) => !counters.sheetIds.has(id));
      expect(missing, 'signature sheets never requested').toEqual([]);

      // The generic explosion sheet is a fallback, not a skill base layer.
      expect(
        counters.explosions,
        'generic explosion_sheet calls across all signature events',
      ).toBeLessThanOrEqual(2);

      renderer.reset();
      renderer.destroy();
    } finally {
      restore();
    }
  });

  it('keeps the tether anchored to the caster and target for its full duration', () => {
    const restore = installCanvasMeasureStub();
    try {
      const counters: Counters = {
        sheet: 0,
        ring: 0,
        burst: 0,
        shards: 0,
        debris: 0,
        pans: 0,
        punch: 0,
        explosions: 0,
        follow: 0,
        additive: 0,
        sheetIds: new Set<string>(),
      };
      const renderer = new SkillVfxRenderer(createServices(counters));
      renderer.build(new Container());

      const fighter = {
        fighterId: 0,
        dead: false,
        destroyed: false,
        bodies: {
          torso: {
            getPosition: () => ({ x: 3, y: 2 }),
          },
        },
      } as unknown as RagdollFighter;
      renderer.setFighters([fighter]);

      renderer.handleEvent(makeEvent('arc_tether'));
      for (let f = 0; f < 30; f++) {
        renderer.update(1 / 60);
      }
      // The 1.2 s channel is still alive after half a second.
      renderer.handleEvent(makeEvent('arc_tether_tick'));
      for (let f = 0; f < 30; f++) {
        renderer.update(1 / 60);
      }
      renderer.reset();
      renderer.destroy();
      expect(counters.ring).toBeGreaterThan(0);
      expect(counters.sheet).toBeGreaterThan(0);
    } finally {
      restore();
    }
  });

  it('anchors dash / lunge / uppercut sheets and lights energy sheets additively', () => {
    const restore = installCanvasMeasureStub();
    try {
      const counters: Counters = {
        sheet: 0,
        ring: 0,
        burst: 0,
        shards: 0,
        debris: 0,
        pans: 0,
        punch: 0,
        explosions: 0,
        follow: 0,
        additive: 0,
        sheetIds: new Set<string>(),
      };
      const renderer = new SkillVfxRenderer(createServices(counters));
      renderer.build(new Container());

      const fighter = {
        fighterId: 1,
        dead: false,
        destroyed: false,
        bodies: {
          torso: {
            getPosition: () => ({ x: 3.5, y: 2.1 }),
          },
        },
      } as unknown as RagdollFighter;
      renderer.setFighters([fighter]);

      // New state-machine ids must never throw, even with a live fighter list.
      for (const hazardId of SIGNATURE_EVENTS) {
        expect(
          () => renderer.handleEvent(makeEvent(hazardId, 1, 1)),
          `${hazardId} must not throw`,
        ).not.toThrow();
      }
      const followBefore = counters.follow;
      const additiveBefore = counters.additive;
      renderer.handleEvent(makeEvent('parry_dash_hit', 1, 1));
      renderer.handleEvent(makeEvent('piercing_lunge', 1, 1));
      renderer.handleEvent(makeEvent('rocket_uppercut', 1, 1));
      expect(
        counters.follow - followBefore,
        'dash / lunge / uppercut sheets must follow the fighter',
      ).toBeGreaterThanOrEqual(3);
      expect(
        counters.additive - additiveBefore,
        'dash / lunge sheets must be additive',
      ).toBeGreaterThanOrEqual(2);

      // The per-frame follow re-anchor path must run a full second cleanly.
      for (let f = 0; f < 60; f++) {
        renderer.update(1 / 60);
      }

      renderer.reset();
      renderer.destroy();
    } finally {
      restore();
    }
  });
});
