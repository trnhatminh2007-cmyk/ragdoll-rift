import { Container, Graphics, Text, TextStyle } from 'pixi.js';
import { ARENA_HEIGHT_M } from '../config/constants';
import type { VfxSheetId } from '../config/vfxManifest';
import type { RagdollFighter } from '../core/RagdollFactory';
import { FONT_DISPLAY } from '../ui/fonts';
import type { VfxRendererHost } from './VfxRenderer';

const MAX_SHAPES = 24;
const MAX_BEAMS = 8;
const MAX_ARCS = 12;
const MAX_TEXTS = 3;
const ARC_REDRAW_SEC = 0.045;
export const SHAPE_UNIT_PX = 100;

// Procedural shape styles, chosen by an index so slots never hold closures.
export const SHAPE_HEX = 1;
export const SHAPE_STAR_RING = 2;
export const SHAPE_VORTEX = 3;
export const SHAPE_RIFT = 4;
export const SHAPE_CONE = 5;
export const SHAPE_GROUND_RING = 6;
export const SHAPE_SNOWFLAKE = 7;
export const SHAPE_CAGE = 8;
export const SHAPE_SPIRAL = 9;
export const SHAPE_SPIKES = 10;
export const SHAPE_CROSSHAIR = 11;
export const SHAPE_GYRO = 12;

/** Screen-space primitives owned by `VfxRenderer`, reused by this module. */
export interface SkillVfxServices {
  readonly host: VfxRendererHost;
  sheet(
    id: VfxSheetId,
    worldX: number,
    worldY: number,
    heightPx: number,
    rotationRad: number,
    tint: number,
    stretchWidthPx: number,
  ): void;
  ring(
    worldX: number,
    worldY: number,
    radiusM: number,
    color: number,
    durationSec: number,
    startRatio: number,
    startAlpha: number,
  ): void;
  burst(
    worldX: number,
    worldY: number,
    intensity: number,
    sparkColor: number,
    smokeColor: number,
    addShake: boolean,
  ): void;
  shards(worldX: number, worldY: number, count: number, intensity: number): void;
  debris(
    worldX: number,
    worldY: number,
    count: number,
    intensity: number,
    tint: number,
  ): void;
  /** Mini frying pans from `prop_mini_pan.png`. */
  pans(worldX: number, worldY: number, count: number, intensity: number): void;
  punch(dirX: number, dirY: number, strength: number, zoom: number): void;
}

interface ShapeSlot {
  g: Graphics;
  kind: number;
  lifeSec: number;
  maxLifeSec: number;
  worldX: number;
  worldY: number;
  scale0: number;
  scale1: number;
  rotation: number;
  rotSpeed: number;
  alpha0: number;
  risePx: number;
  tilt: number;
}

interface BeamSlot {
  core: Graphics;
  glow: Graphics;
  mode: number; // 0 none, 1 rail, 2 orbital pillar
  worldX: number;
  worldY: number;
  worldX2: number;
  worldY2: number;
  widthPx: number;
  lifeSec: number;
  maxLifeSec: number;
}

interface ArcSlot {
  g: Graphics;
  active: boolean;
  ax: number;
  ay: number;
  bx: number;
  by: number;
  lifeSec: number;
  maxLifeSec: number;
  color: number;
  widthPx: number;
  segments: number;
  ampPx: number;
  redrawSec: number;
  seed: number;
  tag: number;
}

interface TextSlot {
  text: Text;
  lifeSec: number;
  maxLifeSec: number;
  worldX: number;
  worldY: number;
  vy: number;
}

/**
 * Signature weapon VFX: every skill and ultimate gets a layered, hand-tuned
 * effect instead of the generic explosion / lightning sheets. Sprites come from
 * `VFX_SHEET_MANIFEST`; everything else is procedural pooled `Graphics`.
 *
 * All pools are built once and mutated in place, so `handleEvent` / `update`
 * allocate nothing per frame.
 */
export class SkillVfxRendererBase {
  protected readonly services: SkillVfxServices;
  protected layer: Container | null = null;

  protected readonly shapes: ShapeSlot[] = [];
  protected shapeCursor = 0;
  protected readonly beams: BeamSlot[] = [];
  protected beamCursor = 0;
  protected readonly arcs: ArcSlot[] = [];
  protected arcCursor = 0;
  protected readonly texts: TextSlot[] = [];
  protected textCursor = 0;
  protected bonkStyle: TextStyle | null = null;

  protected fighters: readonly RagdollFighter[] | null = null;

  /** Arc Tether 1.2 s channel: owner id, live endpoints and remaining time. */
  protected tetherOwnerId = -1;
  protected tetherSec = 0;
  protected tetherX = 0;
  protected tetherY = 0;
  protected tetherArc: ArcSlot | null = null;

  protected elapsedSec = 0;

  constructor(services: SkillVfxServices) {
    this.services = services;
  }

  build(parent: Container): void {
    if (this.layer !== null) {
      return;
    }
    const layer = new Container();
    parent.addChild(layer);
    this.layer = layer;

    for (let i = 0; i < MAX_SHAPES; i++) {
      const g = new Graphics();
      g.visible = false;
      layer.addChild(g);
      this.shapes.push({
        g,
        kind: 0,
        lifeSec: 0,
        maxLifeSec: 1,
        worldX: 0,
        worldY: 0,
        scale0: 1,
        scale1: 1,
        rotation: 0,
        rotSpeed: 0,
        alpha0: 1,
        risePx: 0,
        tilt: 0,
      });
    }

    for (let i = 0; i < MAX_BEAMS; i++) {
      const glow = new Graphics().rect(0, -150, 1, 300).fill(0xffffff);
      const core = new Graphics().rect(0, -50, 1, 100).fill(0xffffff);
      glow.visible = false;
      core.visible = false;
      layer.addChild(glow);
      layer.addChild(core);
      this.beams.push({
        core,
        glow,
        mode: 0,
        worldX: 0,
        worldY: 0,
        worldX2: 0,
        worldY2: 0,
        widthPx: 6,
        lifeSec: 0,
        maxLifeSec: 0.3,
      });
    }

    for (let i = 0; i < MAX_ARCS; i++) {
      const g = new Graphics();
      g.visible = false;
      layer.addChild(g);
      this.arcs.push({
        g,
        active: false,
        ax: 0,
        ay: 0,
        bx: 0,
        by: 0,
        lifeSec: 0,
        maxLifeSec: 0.2,
        color: 0xfff176,
        widthPx: 3,
        segments: 7,
        ampPx: 26,
        redrawSec: 0,
        seed: i * 1.7,
        tag: 0,
      });
    }

    this.bonkStyle = new TextStyle({
      fontFamily: FONT_DISPLAY,
      fontSize: 26,
      fontWeight: '900',
      fill: 0xffe082,
      stroke: { color: 0x2a1700, width: 5 },
    });
    for (let i = 0; i < MAX_TEXTS; i++) {
      const text = new Text({ text: '', style: this.bonkStyle });
      text.anchor.set(0.5, 0.5);
      text.visible = false;
      layer.addChild(text);
      this.texts.push({
        text,
        lifeSec: 0,
        maxLifeSec: 0.6,
        worldX: 0,
        worldY: 0,
        vy: -70,
      });
    }
  }

  /** Live fighter list, used for owner-anchored beams and afterimages. */
  setFighters(fighters: readonly RagdollFighter[]): void {
    this.fighters = fighters;
  }

  // ================================================================ plumbing

  protected host(): VfxRendererHost {
    return this.services.host;
  }

  protected pose(
    fighterId: number,
  ): { x: number; y: number } | null {
    const list = this.fighters;
    if (list === null) {
      return null;
    }
    for (let i = 0; i < list.length; i++) {
      const f = list[i];
      if (f.fighterId !== fighterId || f.dead || f.destroyed) {
        continue;
      }
      const p = f.bodies.torso.getPosition();
      this.scratchPose.x = p.x;
      this.scratchPose.y = p.y;
      return this.scratchPose;
    }
    return null;
  }

  protected readonly scratchPose = { x: 0, y: 0 };

  protected nearestPose(
    x: number,
    y: number,
    excludeId: number,
  ): { x: number; y: number } | null {
    const list = this.fighters;
    if (list === null) {
      return null;
    }
    let best: { x: number; y: number } | null = null;
    let bestD = Infinity;
    for (let i = 0; i < list.length; i++) {
      const f = list[i];
      if (f.fighterId === excludeId || f.dead || f.destroyed) {
        continue;
      }
      const p = f.bodies.torso.getPosition();
      const d = Math.hypot(p.x - x, p.y - y);
      if (d < bestD) {
        bestD = d;
        this.scratchPose.x = p.x;
        this.scratchPose.y = p.y;
        best = this.scratchPose;
      }
    }
    return best;
  }

  protected spawnShape(
    kind: number,
    worldX: number,
    worldY: number,
    sizePx: number,
    color: number,
    lifeSec: number,
    scale0: number,
    scale1: number,
    rotation: number,
    rotSpeed: number,
    alpha0: number,
    risePx: number,
  ): void {
    const slot = this.shapes[this.shapeCursor % MAX_SHAPES];
    this.shapeCursor = (this.shapeCursor + 1) % MAX_SHAPES;
    slot.kind = kind;
    slot.worldX = worldX;
    slot.worldY = worldY;
    slot.lifeSec = lifeSec;
    slot.maxLifeSec = lifeSec;
    slot.scale0 = scale0 * (sizePx / SHAPE_UNIT_PX);
    slot.scale1 = scale1 * (sizePx / SHAPE_UNIT_PX);
    slot.rotation = rotation - rotSpeed * this.elapsedSec;
    slot.rotSpeed = rotSpeed;
    slot.alpha0 = alpha0;
    slot.risePx = risePx;
    slot.g.visible = true;
    this.drawShape(slot.g, kind, color);
    this.syncShapeTransform(slot, 0);
  }

  protected drawShape(g: Graphics, kind: number, color: number): void {
    g.clear();
    g.tint = 0xffffff;
    if (kind === SHAPE_HEX) {
      this.drawPolygon(g, 6, 1, 0.35, color, 0.28);
      this.drawPolygon(g, 6, 0.72, 0.5, color, 0.7);
    } else if (kind === SHAPE_STAR_RING) {
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        this.drawStar(g, Math.cos(a) * 0.68, Math.sin(a) * 0.34, 0.2, color);
      }
      g.circle(0, 0, 0.52).stroke({ color, width: 3, alpha: 0.55 });
    } else if (kind === SHAPE_VORTEX) {
      for (let i = 0; i < 4; i++) {
        const a0 = (i / 4) * Math.PI * 2;
        g.arc(0, 0, 0.9, a0, a0 + Math.PI * 0.42).stroke({
          color,
          width: 6,
          alpha: 0.75,
        });
        g.arc(0, 0, 0.6, a0 + 0.3, a0 + 0.9).stroke({
          color: 0xffffff,
          width: 2,
          alpha: 0.5,
        });
      }
    } else if (kind === SHAPE_RIFT) {
      g.moveTo(0, -0.9)
        .lineTo(0.16, -0.42)
        .lineTo(0.04, -0.1)
        .lineTo(0.2, 0.3)
        .lineTo(0, 0.9)
        .lineTo(-0.16, 0.36)
        .lineTo(-0.05, 0.02)
        .lineTo(-0.2, -0.34)
        .closePath()
        .fill({ color, alpha: 0.35 })
        .stroke({ color: 0xffffff, width: 2, alpha: 0.75 });
      g.moveTo(0, -0.7).lineTo(0, 0.7).stroke({ color: 0xffffff, width: 3, alpha: 0.9 });
    } else if (kind === SHAPE_CONE) {
      g.moveTo(-0.1, 0)
        .lineTo(0.94, -0.42)
        .lineTo(1.0, 0)
        .lineTo(0.94, 0.42)
        .closePath()
        .fill({ color, alpha: 0.22 });
      g.moveTo(0, 0)
        .lineTo(0.9, -0.2)
        .lineTo(0.9, 0.2)
        .closePath()
        .fill({ color: 0xffffff, alpha: 0.45 });
    } else if (kind === SHAPE_GROUND_RING) {
      g.ellipse(0, 0, 0.94, 0.3).stroke({ color, width: 4, alpha: 0.85 });
      g.ellipse(0, 0, 0.66, 0.2).stroke({ color: 0xffffff, width: 2, alpha: 0.5 });
    } else if (kind === SHAPE_SNOWFLAKE) {
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const cx = Math.cos(a);
        const sy = Math.sin(a);
        g.moveTo(0, 0).lineTo(cx * 0.9, sy * 0.9).stroke({
          color,
          width: 3,
          alpha: 0.85,
        });
        g.moveTo(cx * 0.5 - sy * 0.16, sy * 0.5 + cx * 0.16)
          .lineTo(cx * 0.72, sy * 0.72)
          .lineTo(cx * 0.5 + sy * 0.16, sy * 0.5 - cx * 0.16)
          .stroke({ color: 0xffffff, width: 2, alpha: 0.7 });
      }
    } else if (kind === SHAPE_CAGE) {
      g.moveTo(-0.9, 0.5)
        .lineTo(-0.55, -0.7)
        .lineTo(0.55, -0.7)
        .lineTo(0.9, 0.5)
        .lineTo(0, 0.95)
        .closePath()
        .stroke({ color, width: 4, alpha: 0.8 });
      g.moveTo(-0.55, 0.1).lineTo(0.55, 0.1).stroke({ color: 0xffffff, width: 2, alpha: 0.55 });
      g.moveTo(0, -0.7).lineTo(0, 0.95).stroke({ color, width: 2, alpha: 0.5 });
    } else if (kind === SHAPE_SPIRAL) {
      let px = 0;
      let py = 0;
      for (let i = 0; i <= 26; i++) {
        const t = i / 26;
        const a = t * Math.PI * 4;
        const r = 0.08 + t * 0.86;
        const x = Math.cos(a) * r;
        const y = Math.sin(a) * r;
        if (i === 0) g.moveTo(x, y);
        else g.lineTo(x, y);
        px = x;
        py = y;
      }
      g.stroke({ color, width: 3, alpha: 0.75 });
      g.circle(px, py, 0.1).fill({ color: 0xffffff, alpha: 0.9 });
    } else if (kind === SHAPE_SPIKES) {
      g.moveTo(-0.34, 0.6)
        .lineTo(-0.12, -0.9)
        .lineTo(0.06, -0.1)
        .lineTo(0.24, -0.62)
        .lineTo(0.36, 0.6)
        .closePath()
        .fill({ color, alpha: 0.55 })
        .stroke({ color: 0xffffff, width: 2, alpha: 0.7 });
    } else if (kind === SHAPE_CROSSHAIR) {
      g.circle(0, 0, 0.86).stroke({ color, width: 3, alpha: 0.9 });
      g.circle(0, 0, 0.44).stroke({ color, width: 2, alpha: 0.6 });
      g.moveTo(-0.98, 0).lineTo(-0.6, 0).stroke({ color, width: 3, alpha: 0.8 });
      g.moveTo(0.6, 0).lineTo(0.98, 0).stroke({ color, width: 3, alpha: 0.8 });
      g.moveTo(0, -0.98).lineTo(0, -0.6).stroke({ color, width: 3, alpha: 0.8 });
      g.moveTo(0, 0.6).lineTo(0, 0.98).stroke({ color, width: 3, alpha: 0.8 });
    } else if (kind === SHAPE_GYRO) {
      g.circle(0, 0, 0.7).stroke({ color, width: 6, alpha: 0.85 });
      g.ellipse(0, 0, 0.9, 0.32).stroke({ color: 0xffffff, width: 2, alpha: 0.6 });
      g.ellipse(0, 0, 0.32, 0.9).stroke({ color, width: 3, alpha: 0.6 });
    }
  }

  protected drawPolygon(
    g: Graphics,
    sides: number,
    radius: number,
    inner: number,
    color: number,
    alpha: number,
  ): void {
    for (let i = 0; i < sides; i++) {
      const a = (i / sides) * Math.PI * 2 - Math.PI * 0.5;
      const x = Math.cos(a) * radius;
      const y = Math.sin(a) * radius;
      if (i === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
    g.closePath().stroke({ color, width: 4, alpha });
    g.circle(0, 0, radius * inner).fill({ color, alpha: alpha * 0.25 });
  }

  protected drawStar(g: Graphics, cx: number, cy: number, r: number, color: number): void {
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const rr = i % 2 === 0 ? r : r * 0.42;
      const x = cx + Math.cos(a) * rr;
      const y = cy + Math.sin(a) * rr;
      if (i === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
    g.closePath()
      .fill({ color, alpha: 0.95 })
      .stroke({ color: 0xffffff, width: 1, alpha: 0.8 });
  }

  protected syncShapeTransform(slot: ShapeSlot, t: number): void {
    const scale = slot.scale0 + (slot.scale1 - slot.scale0) * t;
    const screenX =
      this.host().offsetX + slot.worldX * this.host().scalePxPerMeter;
    const screenY =
      this.host().offsetY +
      ((this.host().arenaHeightM ?? ARENA_HEIGHT_M) - slot.worldY) *
        this.host().scalePxPerMeter -
      slot.risePx * t * this.host().scaleRatio;
    slot.g.position.set(screenX, screenY);
    slot.g.scale.set(scale * this.host().scaleRatio * 0.85);
    slot.g.rotation = slot.rotation + slot.rotSpeed * this.elapsedSec;
    slot.g.alpha = slot.alpha0 * (1 - t);
    slot.g.visible = true;
  }

  protected spawnBeam(
    mode: number,
    ax: number,
    ay: number,
    bx: number,
    by: number,
    widthPx: number,
    color: number,
    lifeSec: number,
  ): void {
    const slot = this.beams[this.beamCursor % MAX_BEAMS];
    this.beamCursor = (this.beamCursor + 1) % MAX_BEAMS;
    slot.mode = mode;
    slot.worldX = ax;
    slot.worldY = ay;
    slot.worldX2 = bx;
    slot.worldY2 = by;
    slot.widthPx = widthPx;
    slot.lifeSec = lifeSec;
    slot.maxLifeSec = lifeSec;
    slot.core.tint = color;
    slot.glow.tint = color;
    const sx = this.host().offsetX + ax * this.host().scalePxPerMeter;
    const sy =
      this.host().offsetY +
      ((this.host().arenaHeightM ?? ARENA_HEIGHT_M) - ay) *
        this.host().scalePxPerMeter;
    const ex = this.host().offsetX + bx * this.host().scalePxPerMeter;
    const ey =
      this.host().offsetY +
      ((this.host().arenaHeightM ?? ARENA_HEIGHT_M) - by) *
        this.host().scalePxPerMeter;
    const dx = ex - sx;
    const dy = ey - sy;
    const len = Math.max(1, Math.hypot(dx, dy));
    const rot = Math.atan2(dy, dx);
    const ratio = this.host().scaleRatio;
    slot.core.position.set(sx, sy);
    slot.core.rotation = rot;
    slot.core.scale.set(len, (widthPx * 0.45 * ratio) / 50);
    slot.core.alpha = 1;
    slot.core.visible = true;
    slot.glow.position.set(sx, sy);
    slot.glow.rotation = rot;
    slot.glow.scale.set(len, (widthPx * ratio) / 150);
    slot.glow.alpha = 0.55;
    slot.glow.visible = true;
  }

  protected spawnArc(
    ax: number,
    ay: number,
    bx: number,
    by: number,
    color: number,
    widthPx: number,
    segments: number,
    ampPx: number,
    lifeSec: number,
    tag: number,
  ): ArcSlot | null {
    const slot = this.arcs[this.arcCursor % MAX_ARCS];
    this.arcCursor = (this.arcCursor + 1) % MAX_ARCS;
    slot.active = true;
    slot.ax = ax;
    slot.ay = ay;
    slot.bx = bx;
    slot.by = by;
    slot.lifeSec = lifeSec;
    slot.maxLifeSec = lifeSec;
    slot.color = color;
    slot.widthPx = widthPx;
    slot.segments = segments;
    slot.ampPx = ampPx;
    slot.redrawSec = 0;
    slot.tag = tag;
    slot.seed += 1.37;
    slot.g.visible = true;
    this.redrawArc(slot, 0);
    return slot;
  }

  protected redrawArc(slot: ArcSlot, t: number): void {
    const sx = this.host().offsetX + slot.ax * this.host().scalePxPerMeter;
    const sy =
      this.host().offsetY +
      ((this.host().arenaHeightM ?? ARENA_HEIGHT_M) - slot.ay) *
        this.host().scalePxPerMeter;
    const ex = this.host().offsetX + slot.bx * this.host().scalePxPerMeter;
    const ey =
      this.host().offsetY +
      ((this.host().arenaHeightM ?? ARENA_HEIGHT_M) - slot.by) *
        this.host().scalePxPerMeter;
    const g = slot.g;
    g.clear();
    g.position.set(0, 0);
    g.rotation = 0;
    g.scale.set(1);
    const dx = ex - sx;
    const dy = ey - sy;
    const len = Math.max(1, Math.hypot(dx, dy));
    const nx = -dy / len;
    const ny = dx / len;
    const seed = slot.seed + this.elapsedSec * 37;
    let prevX = sx;
    let prevY = sy;
    for (let i = 1; i <= slot.segments; i++) {
      const p = i / slot.segments;
      const wobble =
        i === slot.segments
          ? 0
          : Math.sin(seed + i * 2.7) *
            slot.ampPx *
            this.host().scaleRatio *
            (0.35 + 0.65 * Math.sin(Math.PI * p));
      const px = sx + dx * p + nx * wobble;
      const py = sy + dy * p + ny * wobble;
      g.moveTo(prevX, prevY)
        .lineTo(px, py)
        .stroke({ color: slot.color, width: slot.widthPx, alpha: 0.9 });
      prevX = px;
      prevY = py;
    }
    g.moveTo(sx, sy)
      .lineTo(ex, ey)
      .stroke({
        color: 0xffffff,
        width: Math.max(1, slot.widthPx * 0.45),
        alpha: 0.55,
      });
    g.alpha = 1 - t * 0.85;
    g.visible = true;
  }

  protected spawnText(label: string, worldX: number, worldY: number, _seed: number): void {
    const slot = this.texts[this.textCursor % MAX_TEXTS];
    this.textCursor = (this.textCursor + 1) % MAX_TEXTS;
    slot.text.text = label;
    slot.lifeSec = slot.maxLifeSec;
    slot.worldX = worldX;
    slot.worldY = worldY;
    slot.vy = -95;
    slot.text.visible = true;
    slot.text.alpha = 1;
    slot.text.position.set(
      this.host().offsetX + worldX * this.host().scalePxPerMeter,
      this.host().offsetY +
        ((this.host().arenaHeightM ?? ARENA_HEIGHT_M) - worldY) *
          this.host().scalePxPerMeter,
    );
    slot.text.scale.set(this.host().scaleRatio * 1.25);
  }

  /** Spinning slash arcs around a caster, used by Blade Storm. */
  protected spawnSlashFan(
    x: number,
    y: number,
    count: number,
    sizePx: number,
    tint: number,
  ): void {
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2;
      this.services.sheet(
        'slash_arc_sheet',
        x + Math.cos(a) * 1.05,
        y + Math.sin(a) * 0.72,
        sizePx,
        a * 1.6,
        i % 2 === 0 ? tint : 0xffffff,
        0,
      );
    }
  }

  update(dtSec: number): void {
    this.elapsedSec += dtSec;

    for (let i = 0; i < this.shapes.length; i++) {
      const slot = this.shapes[i];
      if (slot.lifeSec <= 0) {
        continue;
      }
      slot.lifeSec -= dtSec;
      if (slot.lifeSec <= 0) {
        slot.lifeSec = 0;
        slot.g.visible = false;
        slot.g.clear();
        continue;
      }
      const t = 1 - slot.lifeSec / slot.maxLifeSec;
      this.syncShapeTransform(slot, t);
    }

    for (let i = 0; i < this.beams.length; i++) {
      const slot = this.beams[i];
      if (slot.lifeSec <= 0) {
        continue;
      }
      slot.lifeSec -= dtSec;
      if (slot.lifeSec <= 0) {
        slot.lifeSec = 0;
        slot.core.visible = false;
        slot.glow.visible = false;
        continue;
      }
      const t = 1 - slot.lifeSec / slot.maxLifeSec;
      const fade = 1 - t * t;
      slot.core.alpha = fade;
      slot.glow.alpha = 0.55 * fade;
      if (slot.mode === 2) {
        // Orbital pillar flickers as it drills down (alpha only, no scale drift).
        const flicker = 0.85 + 0.15 * Math.sin(this.elapsedSec * 60);
        slot.core.alpha = fade * flicker;
      }
    }

    this.updateArcSlots(dtSec);
    this.updateTether(dtSec);
    this.updateTexts(dtSec);
  }

  protected updateArcSlots(dtSec: number): void {
    for (let i = 0; i < this.arcs.length; i++) {
      const slot = this.arcs[i];
      if (!slot.active) {
        continue;
      }
      slot.lifeSec -= dtSec;
      if (slot.lifeSec <= 0) {
        slot.active = false;
        slot.g.visible = false;
        slot.g.clear();
        continue;
      }
      slot.redrawSec -= dtSec;
      if (slot.redrawSec <= 0) {
        slot.redrawSec = ARC_REDRAW_SEC;
        this.redrawArc(slot, 1 - slot.lifeSec / slot.maxLifeSec);
      } else {
        slot.g.alpha = 1 - (1 - slot.lifeSec / slot.maxLifeSec) * 0.85;
      }
    }
  }

  protected updateTether(dtSec: number): void {
    const arc = this.tetherArc;
    if (arc === null || this.tetherSec <= 0) {
      return;
    }
    this.tetherSec = Math.max(0, this.tetherSec - dtSec);
    const owner = this.pose(this.tetherOwnerId);
    if (owner !== null) {
      arc.ax = owner.x;
      arc.ay = owner.y;
    }
    arc.bx = this.tetherX;
    arc.by = this.tetherY;
    arc.lifeSec = Math.max(arc.lifeSec, this.tetherSec);
    if (this.tetherSec <= 0) {
      arc.active = false;
      arc.lifeSec = 0;
      arc.g.visible = false;
      arc.g.clear();
      this.tetherArc = null;
      this.tetherOwnerId = -1;
    }
  }

  protected updateTexts(dtSec: number): void {
    for (let i = 0; i < this.texts.length; i++) {
      const slot = this.texts[i];
      if (slot.lifeSec <= 0) {
        continue;
      }
      slot.lifeSec -= dtSec;
      if (slot.lifeSec <= 0) {
        slot.lifeSec = 0;
        slot.text.visible = false;
        continue;
      }
      const t = 1 - slot.lifeSec / slot.maxLifeSec;
      const rise = slot.vy * t * 0.5 * this.host().scaleRatio;
      slot.text.position.set(
        this.host().offsetX + slot.worldX * this.host().scalePxPerMeter,
        this.host().offsetY +
          ((this.host().arenaHeightM ?? ARENA_HEIGHT_M) - slot.worldY) *
            this.host().scalePxPerMeter +
          rise,
      );
      const pop = t < 0.25 ? 0.6 + t * 2.4 : 1.2 - (t - 0.25) * 0.6;
      slot.text.scale.set(this.host().scaleRatio * pop);
      slot.text.alpha = t < 0.7 ? 1 : (1 - t) / 0.3;
    }
  }

  reset(): void {
    for (let i = 0; i < this.shapes.length; i++) {
      const slot = this.shapes[i];
      slot.lifeSec = 0;
      slot.g.visible = false;
      slot.g.clear();
    }
    for (let i = 0; i < this.beams.length; i++) {
      const slot = this.beams[i];
      slot.lifeSec = 0;
      slot.mode = 0;
      slot.core.visible = false;
      slot.glow.visible = false;
    }
    for (let i = 0; i < this.arcs.length; i++) {
      const slot = this.arcs[i];
      slot.active = false;
      slot.lifeSec = 0;
      slot.g.visible = false;
      slot.g.clear();
    }
    for (let i = 0; i < this.texts.length; i++) {
      this.texts[i].lifeSec = 0;
      this.texts[i].text.visible = false;
    }
    this.tetherArc = null;
    this.tetherOwnerId = -1;
    this.tetherSec = 0;
  }

  destroy(): void {
    this.reset();
    if (this.layer !== null) {
      this.layer.removeFromParent();
      this.layer.destroy({ children: true });
      this.layer = null;
    }
    this.shapes.length = 0;
    this.beams.length = 0;
    this.arcs.length = 0;
    this.texts.length = 0;
    this.fighters = null;
    this.bonkStyle = null;
  }
}