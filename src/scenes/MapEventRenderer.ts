import { Container, Sprite, type Texture } from 'pixi.js';
import { PIXELS_PER_METER } from '../config/constants';
import type { PropAssetId } from '../config/assetManifest';
import type { MapDefinition } from '../config/maps';
import type { MapRuntimeState } from '../core/PhysicsWorldTypes';

/**
 * Pool sizes must match the slots allocated in `src/core/MapEvents.ts`
 * (3 meteor warnings, 2 supply crates).
 */
const METEOR_POOL_SIZE = 3;
const CRATE_POOL_SIZE = 2;

/**
 * Event windows mirrored from `src/core/MapEvents.ts`. They are cosmetic only:
 * physics stays authoritative, these numbers just drive the readable phases.
 */
const METEOR_WARN_SEC = 2.4;
const SUPPLY_LIFE_SEC = 18;
const LAVA_ACTIVE_SEC = 4;
const LAVA_WARN_SEC = 2.2;
const LAVA_RISE_M = 1.6;
const LAVA_RISE_SEC = 0.6;
const GATE_CYCLE_SEC = 5;
const GATE_WARN_SEC = 1.2;

const METEOR_SIZE_M = 2.4;
const CRATE_SIZE_M = 1.4;
const BEAM_WIDTH_M = 0.55;
const MIST_WIDTH_FRACTION = 0.55;
const MIST_HEIGHT_M = 2.6;
const MIST_BASE_CENTER_Y_M = 1.2;
const MIST_ALPHA_MIN = 0.25;
const MIST_ALPHA_MAX = 0.4;

/**
 * Pooled sprites for the timed arena events (meteors, supply crates, lava
 * surges, void mist and laser gates). The owning layer carries the camera
 * transform, so positions are layer-local pixels (meters *
 * `PIXELS_PER_METER`) exactly like `MapRenderer`. Nothing is allocated in
 * `update`; every sprite is created once in `build`.
 */
export class MapEventRenderer {
  private readonly layer: Container;
  private readonly textures: ReadonlyMap<PropAssetId, Texture>;
  private scalePxPerMeter: number;
  private scaleRatio: number;
  private map: MapDefinition | null = null;
  private readonly meteorSprites: Sprite[] = [];
  private readonly meteorRockSprites: Sprite[] = [];
  private readonly crateSprites: Sprite[] = [];
  private readonly mistSprites: Sprite[] = [];
  private readonly gateSprites: Sprite[] = [];
  private lavaSprite: Sprite | null = null;
  private meteorSizePx = METEOR_SIZE_M * PIXELS_PER_METER;
  private crateSizePx = CRATE_SIZE_M * PIXELS_PER_METER;
  private beamWidthPx = BEAM_WIDTH_M * PIXELS_PER_METER;

  constructor(
    layer: Container,
    textures: ReadonlyMap<PropAssetId, Texture>,
    scalePxPerMeter: number,
    scaleRatio: number,
  ) {
    this.layer = layer;
    this.textures = textures;
    this.scalePxPerMeter = scalePxPerMeter;
    this.scaleRatio = scaleRatio;
    this.refreshSizes();
  }

  /** Keeps the small hazard props readable when the camera zooms out. */
  setTransform(scalePxPerMeter: number, scaleRatio: number): void {
    if (
      scalePxPerMeter === this.scalePxPerMeter &&
      scaleRatio === this.scaleRatio
    ) {
      return;
    }
    this.scalePxPerMeter = scalePxPerMeter;
    this.scaleRatio = scaleRatio;
    this.refreshSizes();
  }

  private refreshSizes(): void {
    const layerPxPerScreenPx =
      this.scaleRatio > 0
        ? this.scaleRatio
        : this.scalePxPerMeter / PIXELS_PER_METER;
    const localPerScreenPx = 1 / Math.max(0.01, layerPxPerScreenPx);
    this.meteorSizePx = Math.max(
      METEOR_SIZE_M * PIXELS_PER_METER,
      44 * localPerScreenPx,
    );
    this.crateSizePx = Math.max(
      CRATE_SIZE_M * PIXELS_PER_METER,
      34 * localPerScreenPx,
    );
    this.beamWidthPx = Math.max(
      BEAM_WIDTH_M * PIXELS_PER_METER,
      10 * localPerScreenPx,
    );
  }

  private make(id: PropAssetId): Sprite | null {
    const tex = this.textures.get(id);
    if (tex === undefined) {
      return null;
    }
    const sprite = new Sprite(tex);
    sprite.anchor.set(0.5, 0.5);
    sprite.visible = false;
    this.layer.addChild(sprite);
    return sprite;
  }

  build(map: MapDefinition): void {
    this.destroySprites();
    this.map = map;
    for (let i = 0; i < METEOR_POOL_SIZE; i++) {
      const sprite = this.make('meteor_hazard_warn');
      if (sprite !== null) {
        this.meteorSprites.push(sprite);
      }
      const rock = this.make('meteor_rock');
      if (rock !== null) {
        this.meteorRockSprites.push(rock);
      }
    }
    for (let i = 0; i < CRATE_POOL_SIZE; i++) {
      const sprite = this.make('supply_crate');
      if (sprite !== null) {
        this.crateSprites.push(sprite);
      }
    }
    if (map.lavaBottom) {
      const lava = this.make('lava_surface');
      if (lava !== null) {
        lava.anchor.set(0.5, 1);
        lava.width = map.widthM * PIXELS_PER_METER;
        this.lavaSprite = lava;
      }
    }
    if (map.voidBottom) {
      for (let i = 0; i < 2; i++) {
        const mist = this.make('void_mist');
        if (mist === null) {
          continue;
        }
        mist.anchor.set(0.5, 0.5);
        mist.width = map.widthM * MIST_WIDTH_FRACTION * PIXELS_PER_METER;
        mist.height = MIST_HEIGHT_M * PIXELS_PER_METER;
        this.mistSprites.push(mist);
      }
    }
    for (let i = 0; i < map.laserGates.length; i++) {
      const gate = this.make('laser_gate');
      if (gate === null) {
        continue;
      }
      gate.anchor.set(0.5, 1);
      this.gateSprites.push(gate);
    }
  }

  update(runtime: MapRuntimeState, elapsedSec: number): void {
    const map = this.map;
    if (map === null) {
      return;
    }
    const events = runtime.events;
    const heightM = map.heightM;

    // Meteor warnings: a blinking ground marker + falling flaming boulder near impact.
    const meteorY = (heightM - (map.floorY + 0.4)) * PIXELS_PER_METER;
    for (let i = 0; i < this.meteorSprites.length; i++) {
      const sprite = this.meteorSprites[i];
      const rock = this.meteorRockSprites[i];
      const meteor = events.meteors[i];
      if (!meteor.active || meteor.struck) {
        sprite.visible = false;
        if (rock !== undefined) rock.visible = false;
        continue;
      }
      const remaining = Math.max(0, meteor.warnSec);
      const urgency = 1 - Math.min(1, remaining / METEOR_WARN_SEC);
      const blink = 0.5 + 0.5 * Math.sin(remaining * (12 + urgency * 22));
      const pulse = 1 + 0.1 * blink;
      sprite.visible = true;
      sprite.position.set(meteor.x * PIXELS_PER_METER, meteorY);
      sprite.width = this.meteorSizePx * pulse;
      sprite.height = this.meteorSizePx * pulse;
      sprite.rotation = remaining * 1.4;
      sprite.alpha = 0.35 + 0.55 * blink;

      if (rock !== undefined) {
        if (remaining <= 0.6) {
          const dropT = 1 - remaining / 0.6;
          rock.visible = true;
          rock.position.set(
            meteor.x * PIXELS_PER_METER,
            meteorY - (1 - dropT) * (map.heightM * 0.65 * PIXELS_PER_METER),
          );
          rock.width = this.meteorSizePx * 0.85;
          rock.height = this.meteorSizePx * 1.1;
          rock.alpha = Math.min(1, dropT * 2.5);
        } else {
          rock.visible = false;
        }
      }
    }

    // Supply crates: fall, land, sway, then fade out before despawning.
    for (let i = 0; i < this.crateSprites.length; i++) {
      const sprite = this.crateSprites[i];
      const crate = events.crates[i];
      if (!crate.active) {
        sprite.visible = false;
        continue;
      }
      const remainingLife = Math.min(
        1,
        Math.max(0, (SUPPLY_LIFE_SEC - crate.lifeSec) / 3),
      );
      sprite.visible = true;
      sprite.position.set(
        crate.x * PIXELS_PER_METER,
        (heightM - crate.y) * PIXELS_PER_METER,
      );
      sprite.width = this.crateSizePx;
      sprite.height = this.crateSizePx;
      sprite.rotation = Math.sin(elapsedSec * 2.6 + i * 1.9) * 0.14;
      sprite.alpha = 0.35 + 0.65 * remainingLife;
    }

    // Lava surface: a molten band on the bottom edge that rises on a surge.
    const lava = this.lavaSprite;
    if (lava !== null) {
      const surgeSec = events.lavaSurgeSec;
      const warning = surgeSec > LAVA_ACTIVE_SEC;
      const active = surgeSec > 0 && !warning;
      const riseT = active
        ? Math.min(1, (LAVA_ACTIVE_SEC - surgeSec) / LAVA_RISE_SEC)
        : 0;
      if (warning) {
        const warnRemaining = surgeSec - LAVA_ACTIVE_SEC;
        const blink =
          0.5 + 0.5 * Math.sin(warnRemaining * (10 + LAVA_WARN_SEC * 4));
        lava.alpha = 0.42 + 0.33 * blink;
      } else if (active) {
        lava.alpha = 0.78 + 0.22 * (0.5 + 0.5 * Math.sin(elapsedSec * 8));
      } else {
        lava.alpha = 0.82 + 0.1 * Math.sin(elapsedSec * 2.4);
      }
      lava.visible = true;
      lava.position.set(
        map.widthM * 0.5 * PIXELS_PER_METER,
        heightM * PIXELS_PER_METER,
      );
      lava.width = map.widthM * PIXELS_PER_METER;
      lava.height =
        (map.floorY + 0.15 + LAVA_RISE_M * riseT) * PIXELS_PER_METER;
    }

    // Void mist: two wide bands drifting and wrapping across the bottom.
    if (this.mistSprites.length > 0) {
      const spanM = map.widthM + 16;
      const mistY = (heightM - MIST_BASE_CENTER_Y_M) * PIXELS_PER_METER;
      for (let i = 0; i < this.mistSprites.length; i++) {
        const sprite = this.mistSprites[i];
        const drift = (elapsedSec * (1.2 + i * 0.45) + i * 9) % spanM;
        sprite.visible = true;
        sprite.position.set((drift - 8) * PIXELS_PER_METER, mistY);
        sprite.alpha =
          MIST_ALPHA_MIN +
          (MIST_ALPHA_MAX - MIST_ALPHA_MIN) *
            (0.5 + 0.5 * Math.sin(elapsedSec * 1.6 + i * 2.1));
      }
    }

    // Laser gates: warn blink, full bright beam while firing, faint idle hint.
    for (let i = 0; i < this.gateSprites.length; i++) {
      const sprite = this.gateSprites[i];
      const def = map.laserGates[i];
      const gate = events.gates[i];
      // Net guest map swaps can lag one snapshot behind the physics state.
      if (gate === undefined) {
        sprite.visible = false;
        continue;
      }
      const cycle = (runtime.elapsedSec + def.phase) % GATE_CYCLE_SEC;
      sprite.visible = true;
      sprite.position.set(
        def.x * PIXELS_PER_METER,
        (heightM - def.yBottom) * PIXELS_PER_METER,
      );
      sprite.height = (def.yTop - def.yBottom) * PIXELS_PER_METER;
      if (gate.firing) {
        const flicker = 0.5 + 0.5 * Math.sin(elapsedSec * 42 + i * 1.7);
        sprite.width = this.beamWidthPx * 1.35;
        sprite.tint = 0xffffff;
        sprite.alpha = 0.86 + 0.14 * flicker;
      } else if (cycle < GATE_WARN_SEC) {
        const blink = 0.5 + 0.5 * Math.sin(elapsedSec * 26 + i);
        sprite.width = this.beamWidthPx;
        sprite.tint = 0xffb3f2;
        sprite.alpha = 0.14 + 0.4 * blink;
      } else {
        sprite.width = this.beamWidthPx * 0.6;
        sprite.tint = 0x9c6bd6;
        sprite.alpha = 0.1;
      }
    }
  }

  private destroySprites(): void {
    const groups = [
      this.meteorSprites,
      this.meteorRockSprites,
      this.crateSprites,
      this.mistSprites,
      this.gateSprites,
    ];
    for (let g = 0; g < groups.length; g++) {
      const list = groups[g];
      for (let i = 0; i < list.length; i++) {
        list[i].parent?.removeChild(list[i]);
        list[i].destroy();
      }
      list.length = 0;
    }
    if (this.lavaSprite !== null) {
      this.lavaSprite.parent?.removeChild(this.lavaSprite);
      this.lavaSprite.destroy();
      this.lavaSprite = null;
    }
  }

  destroy(): void {
    this.destroySprites();
    this.map = null;
  }
}
