import type { Texture } from 'pixi.js';
import type { PropAssetId } from '../config/assetManifest';
import { ARENA_HEIGHT_M } from '../config/constants';
import { VFX_SHEET_MANIFEST, type VfxSheetId } from '../config/vfxManifest';
import type { ProjectileState } from '../core/PhysicsWorldTypes';
import type { ProjectileVisualSlot } from './VfxSpawnBase';

const STRAIGHT_KINDS = new Set<string>([
  'plasma_wave',
  'spear_lunge',
  'rift_impaler',
  'void_slash',
  'frost_bolt',
  'rail_bolt',
  'chakram_disc',
  'ricochet_disc',
  'tesla_zap',
]);

function fitSprite(
  slot: ProjectileVisualSlot,
  tex: Texture,
  targetPx: number,
  tint = 0xffffff,
): void {
  if (slot.sprite === null) return;
  slot.fallback.visible = false;
  slot.spearTrail.visible = false;
  slot.sprite.visible = true;
  slot.sprite.texture = tex;
  slot.sprite.tint = tint;
  const maxDim = Math.max(1, tex.width, tex.height);
  slot.sprite.scale.set(targetPx / maxDim);
}

/**
 * Projects pooled projectile state onto the pre-built visual slots.
 * Hot path: no allocation, no new objects; all temporaries are scalars.
 */
export function syncProjectileVisuals(
  slots: readonly ProjectileVisualSlot[],
  projectiles: readonly ProjectileState[],
  framesBySheet: ReadonlyMap<VfxSheetId, Texture[]>,
  elapsedSec: number,
  offsetX: number,
  offsetY: number,
  scalePxPerMeter: number,
  scaleRatio: number,
  arenaHeightM = ARENA_HEIGHT_M,
  getPropTexture?: (id: PropAssetId) => Texture | undefined,
): void {
  const fireballFrames = framesBySheet.get('fireball_sheet');
  const fireballMeta = VFX_SHEET_MANIFEST.fireball_sheet;
  const plasmaFrames = framesBySheet.get('plasma_wave_sheet');
  const plasmaMeta = VFX_SHEET_MANIFEST.plasma_wave_sheet;
  const chakramFrames = framesBySheet.get('chakram_spin_sheet');
  const chakramMeta = VFX_SHEET_MANIFEST.chakram_spin_sheet;
  const voidFrames = framesBySheet.get('void_slash_sheet');
  const voidMeta = VFX_SHEET_MANIFEST.void_slash_sheet;
  const gravityFrames = framesBySheet.get('gravity_well_sheet');
  const gravityMeta = VFX_SHEET_MANIFEST.gravity_well_sheet;

  const grenadeTex = getPropTexture?.('prop_grenade');
  const nukeTex = getPropTexture?.('prop_nuke_warhead');
  const frostTex = getPropTexture?.('prop_frost_bolt');
  const spearTex = getPropTexture?.('prop_spear_lunge');
  const railTex = getPropTexture?.('prop_rail_bolt');

  const count = Math.min(projectiles.length, slots.length);
  for (let i = 0; i < count; i++) {
    const p = projectiles[i];
    const slot = slots[i];
    if (!p.active) {
      slot.container.visible = false;
      continue;
    }
    const screenX = offsetX + p.x * scalePxPerMeter;
    const screenY = offsetY + (arenaHeightM - p.y) * scalePxPerMeter;
    slot.container.visible = true;
    slot.container.position.set(screenX, screenY);
    const straight = STRAIGHT_KINDS.has(p.kind);
    slot.container.rotation = straight ? -Math.atan2(p.vy, p.vx) : 0;

    if (p.kind === 'rift_impaler') {
      const pulse = 1 + 0.08 * Math.sin(elapsedSec * 28 + i);
      slot.container.scale.set(scaleRatio * 1.18 * pulse);
      slot.spearTrail.visible = true;
      slot.spearTrail.tint = 0xffffff;
      slot.fallback.visible = false;
      if (slot.sprite !== null) {
        slot.sprite.visible = false;
      }
      continue;
    }

    if (p.kind === 'rail_bolt') {
      if (railTex !== undefined && slot.sprite !== null) {
        slot.container.scale.set(scaleRatio);
        fitSprite(slot, railTex, 66);
      } else {
        slot.container.scale.set(scaleRatio * 0.9);
        slot.spearTrail.visible = true;
        slot.spearTrail.tint = 0xea80fc;
        slot.fallback.visible = false;
        if (slot.sprite !== null) {
          slot.sprite.visible = false;
        }
      }
      continue;
    }

    if (p.kind === 'tesla_zap') {
      // The jagged arc is drawn by SkillVfxRenderer; the body stays invisible.
      slot.fallback.visible = false;
      slot.spearTrail.visible = false;
      if (slot.sprite !== null) {
        slot.sprite.visible = false;
      }
      slot.container.scale.set(scaleRatio);
      continue;
    }

    slot.spearTrail.visible = false;
    const isNuke = p.kind === 'nuke_grenade';
    const nukePulse = isNuke
      ? 1 + 0.12 * Math.sin(elapsedSec * 22 + i)
      : 1;
    let kindScale = 1;
    if (p.kind === 'mini_grenade') {
      kindScale = 0.74;
    } else if (p.kind === 'plasma_wave') {
      kindScale = 1.2;
    } else if (p.kind === 'spear_lunge') {
      kindScale = 1.15;
    } else if (isNuke) {
      kindScale = 1.35 * nukePulse;
    } else if (p.kind === 'void_slash') {
      kindScale = 1.25;
    } else if (p.kind === 'chakram_disc' || p.kind === 'ricochet_disc') {
      kindScale = 0.9;
    } else if (p.kind === 'gravity_orb') {
      kindScale = 1.5 + 0.1 * Math.sin(elapsedSec * 10 + i);
    } else if (p.kind === 'frost_bolt') {
      kindScale = 0.85;
    }
    slot.container.scale.set(scaleRatio * kindScale);

    let tint = 0xffd54f;
    if (p.kind === 'plasma_wave') {
      tint = 0x80ffff;
    } else if (p.kind === 'spear_lunge') {
      tint = 0xe0f7fa;
    } else if (p.kind === 'mini_grenade') {
      tint = 0xffab40;
    } else if (isNuke) {
      tint =
        Math.floor(elapsedSec * 16 + i) % 2 === 0 ? 0xff6d00 : 0xffd54f;
    } else if (p.kind === 'void_slash') {
      tint = 0xb388ff;
    } else if (p.kind === 'chakram_disc') {
      tint = 0x26e0c8;
    } else if (p.kind === 'ricochet_disc') {
      tint = 0x80ffea;
    } else if (p.kind === 'frost_bolt') {
      tint = 0x81d4fa;
    } else if (p.kind === 'gravity_orb') {
      tint = 0xea80fc;
    }

    if (
      (p.kind === 'grenade' || p.kind === 'mini_grenade') &&
      grenadeTex !== undefined &&
      slot.sprite !== null
    ) {
      fitSprite(slot, grenadeTex, p.kind === 'mini_grenade' ? 34 : 42);
      slot.container.rotation = elapsedSec * 10 + i;
    } else if (isNuke && nukeTex !== undefined && slot.sprite !== null) {
      fitSprite(slot, nukeTex, 56);
      slot.container.rotation = -Math.atan2(p.vy, p.vx);
    } else if (
      p.kind === 'frost_bolt' &&
      frostTex !== undefined &&
      slot.sprite !== null
    ) {
      fitSprite(slot, frostTex, 56);
    } else if (
      p.kind === 'spear_lunge' &&
      spearTex !== undefined &&
      slot.sprite !== null
    ) {
      fitSprite(slot, spearTex, 62);
    } else if (
      (p.kind === 'chakram_disc' || p.kind === 'ricochet_disc') &&
      slot.sprite !== null &&
      chakramFrames !== undefined
    ) {
      const idx =
        Math.floor(elapsedSec * chakramMeta.fps) % chakramFrames.length;
      fitSprite(
        slot,
        chakramFrames[idx],
        44,
        p.kind === 'ricochet_disc' ? 0x80ffea : 0xffffff,
      );
      slot.container.rotation = elapsedSec * 14 + i;
    } else if (
      p.kind === 'void_slash' &&
      slot.sprite !== null &&
      voidFrames !== undefined
    ) {
      const idx = Math.floor(elapsedSec * voidMeta.fps) % voidFrames.length;
      fitSprite(slot, voidFrames[idx], 48, 0xb388ff);
    } else if (
      p.kind === 'gravity_orb' &&
      slot.sprite !== null &&
      gravityFrames !== undefined
    ) {
      const idx =
        Math.floor(elapsedSec * gravityMeta.fps) % gravityFrames.length;
      fitSprite(slot, gravityFrames[idx], 48);
      slot.container.rotation = 0;
    } else if (
      p.kind === 'plasma_wave' &&
      slot.sprite !== null &&
      plasmaFrames !== undefined
    ) {
      const idx =
        Math.floor(elapsedSec * plasmaMeta.fps) % plasmaFrames.length;
      fitSprite(slot, plasmaFrames[idx], 50);
      slot.container.rotation = -Math.atan2(p.vy, p.vx);
    } else if (slot.sprite !== null && fireballFrames !== undefined) {
      const idx =
        Math.floor(elapsedSec * fireballMeta.fps) % fireballFrames.length;
      fitSprite(slot, fireballFrames[idx], 44, tint);
    } else {
      if (slot.sprite !== null) slot.sprite.visible = false;
      slot.fallback.visible = true;
      slot.fallback.tint = tint;
    }
  }
  for (let i = count; i < slots.length; i++) {
    slots[i].container.visible = false;
  }
}
