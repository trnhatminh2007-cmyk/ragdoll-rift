import { Container, Sprite, type Texture } from 'pixi.js';
import { PIXELS_PER_METER } from '../config/constants';
import type { MapDefinition } from '../config/maps';
import type {
  MapRuntimeState,
  PickupKind,
} from '../core/PhysicsWorldTypes';

const PICKUP_SCALE: Record<PickupKind, number> = {
  buff_fury: 46,
  buff_shield: 46,
  buff_haste: 46,
  healing_apple: 40,
  shockwave_bomb: 40,
};

/** Pre-allocated sprites for all map-specific props (no per-frame allocation). */
export class MapRenderer {
  private readonly layer: Container;
  private readonly textures: ReadonlyMap<string, Texture>;
  private map: MapDefinition | null = null;
  private movingSprites: Sprite[] = [];
  private crumbleSprites: Sprite[] = [];
  private sawSprites: Sprite[] = [];
  private teleportSprites: Sprite[] = [];
  private bumperSprites: Sprite[] = [];
  private windSprites: Sprite[] = [];
  private pickupSprites: Sprite[] = [];

  constructor(
    layer: Container,
    textures: ReadonlyMap<string, Texture>,
  ) {
    this.layer = layer;
    this.textures = textures;
  }

  private make(
    id: string,
    width: number,
    height: number,
  ): Sprite | null {
    const tex = this.textures.get(id);
    if (tex === undefined) {
      return null;
    }
    const sprite = new Sprite(tex);
    sprite.anchor.set(0.5, 0.5);
    sprite.width = width;
    sprite.height = height;
    this.layer.addChild(sprite);
    return sprite;
  }

  build(map: MapDefinition): void {
    this.destroySprites();
    this.map = map;
    for (let i = 0; i < map.platforms.length; i++) {
      const p = map.platforms[i];
      if (p.kind === 'moving') {
        const s = this.make(
          'moving_platform',
          p.width * PIXELS_PER_METER + 6,
          Math.max(p.height * PIXELS_PER_METER * 1.8, 26),
        );
        if (s !== null) this.movingSprites.push(s);
      } else if (p.kind === 'crumble') {
        const s = this.make(
          'crumble_platform',
          p.width * PIXELS_PER_METER + 6,
          Math.max(p.height * PIXELS_PER_METER * 1.8, 26),
        );
        if (s !== null) this.crumbleSprites.push(s);
      }
    }
    for (let i = 0; i < map.saws.length; i++) {
      const def = map.saws[i];
      const s = this.make(
        'saw_blade',
        def.radius * 2 * PIXELS_PER_METER,
        def.radius * 2 * PIXELS_PER_METER,
      );
      if (s !== null) this.sawSprites.push(s);
    }
    for (let i = 0; i < map.teleports.length; i++) {
      const a = this.make(
        'teleporter_pad',
        2.6 * PIXELS_PER_METER,
        1.5 * PIXELS_PER_METER,
      );
      const b = this.make(
        'teleporter_pad',
        2.6 * PIXELS_PER_METER,
        1.5 * PIXELS_PER_METER,
      );
      if (a !== null) this.teleportSprites.push(a);
      if (b !== null) this.teleportSprites.push(b);
    }
    for (let i = 0; i < map.bumpers.length; i++) {
      const def = map.bumpers[i];
      const s = this.make(
        'bumper_orb',
        def.radius * 2 * PIXELS_PER_METER,
        def.radius * 2 * PIXELS_PER_METER,
      );
      if (s !== null) this.bumperSprites.push(s);
    }
    for (let i = 0; i < map.windZones.length; i++) {
      const z = map.windZones[i];
      const s = this.make(
        'wind_zone',
        z.width * PIXELS_PER_METER,
        z.height * PIXELS_PER_METER,
      );
      if (s !== null) {
        s.alpha = 0.32;
        this.windSprites.push(s);
      }
    }
    for (let i = 0; i < 6; i++) {
      const s = this.make('healing_apple', 40, 40);
      if (s !== null) {
        s.visible = false;
        this.pickupSprites.push(s);
      }
    }
  }

  update(runtime: MapRuntimeState, elapsedSec: number): void {
    const map = this.map;
    if (map === null) {
      return;
    }
    const flip = (y: number): number =>
      (map.heightM - y) * PIXELS_PER_METER;
    for (let i = 0; i < runtime.moving.length; i++) {
      const s = this.movingSprites[i];
      if (s === undefined) continue;
      const m = runtime.moving[i];
      s.position.set(m.x * PIXELS_PER_METER, flip(m.y + m.def.height * 0.5));
    }
    for (let i = 0; i < runtime.crumble.length; i++) {
      const s = this.crumbleSprites[i];
      if (s === undefined) continue;
      const c = runtime.crumble[i];
      const down = c.downSec > 0;
      s.visible = !down || Math.floor(elapsedSec * 8) % 2 === 0;
      s.alpha = down ? 0.4 : c.timerSec > 0.85 ? 0.7 : 1;
      s.position.set(
        c.def.centerX * PIXELS_PER_METER,
        flip(c.def.centerY + c.def.height * 0.5),
      );
      s.rotation = c.timerSec > 0.85 ? Math.sin(elapsedSec * 40) * 0.03 : 0;
    }
    for (let i = 0; i < runtime.saws.length; i++) {
      const s = this.sawSprites[i];
      if (s === undefined) continue;
      const saw = runtime.saws[i];
      s.position.set(saw.x * PIXELS_PER_METER, flip(saw.y));
      s.rotation = saw.angle;
    }
    let tp = 0;
    for (let i = 0; i < map.teleports.length; i++) {
      const t = map.teleports[i];
      const a = this.teleportSprites[tp++];
      const b = this.teleportSprites[tp++];
      const pulse = 0.72 + 0.28 * Math.sin(elapsedSec * 4 + i);
      if (a !== undefined) {
        a.position.set(t.aX * PIXELS_PER_METER, flip(t.aY) + 6);
        a.alpha = pulse;
      }
      if (b !== undefined) {
        b.position.set(t.bX * PIXELS_PER_METER, flip(t.bY) + 6);
        b.alpha = pulse;
      }
    }
    for (let i = 0; i < map.bumpers.length; i++) {
      const s = this.bumperSprites[i];
      if (s === undefined) continue;
      const bump = map.bumpers[i];
      s.position.set(
        bump.centerX * PIXELS_PER_METER,
        flip(bump.centerY),
      );
      s.scale.set(1 + 0.05 * Math.sin(elapsedSec * 6 + i));
    }
    for (let i = 0; i < map.windZones.length; i++) {
      const s = this.windSprites[i];
      if (s === undefined) continue;
      const z = map.windZones[i];
      s.position.set(
        z.centerX * PIXELS_PER_METER,
        flip(z.centerY),
      );
      s.alpha = 0.22 + 0.1 * Math.sin(elapsedSec * 3 + i);
    }
    for (let i = 0; i < this.pickupSprites.length; i++) {
      this.pickupSprites[i].visible = false;
    }
    for (let i = 0; i < runtime.pickups.length; i++) {
      const p = runtime.pickups[i];
      const s = this.pickupSprites[i];
      if (s === undefined) continue;
      if (!p.active) continue;
      const tex = this.textures.get(p.kind);
      if (tex !== undefined) s.texture = tex;
      s.visible = true;
      const size = PICKUP_SCALE[p.kind];
      s.width = size;
      s.height = size;
      s.position.set(
        p.x * PIXELS_PER_METER,
        flip(p.y) + Math.sin(elapsedSec * 4.5 + i) * 5,
      );
      s.rotation = Math.sin(elapsedSec * 4 + i) * 0.08;
    }
  }

  private destroySprites(): void {
    const groups = [
      this.movingSprites,
      this.crumbleSprites,
      this.sawSprites,
      this.teleportSprites,
      this.bumperSprites,
      this.windSprites,
      this.pickupSprites,
    ];
    for (let g = 0; g < groups.length; g++) {
      const list = groups[g];
      for (let i = 0; i < list.length; i++) {
        list[i].parent?.removeChild(list[i]);
        list[i].destroy();
      }
      list.length = 0;
    }
  }

  destroy(): void {
    this.destroySprites();
    this.map = null;
  }
}
