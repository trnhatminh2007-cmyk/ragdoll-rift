import { Container } from 'pixi.js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { VfxRenderer, type VfxRendererHost } from '../src/scenes/VfxRenderer';

/**
 * P2.2: rapid combo hits on one target share a single accumulating damage
 * number, concurrent damage numbers are capped at 6, and status popups are
 * never recycled by that cap.
 *
 * `VfxRenderer` builds Pixi `Text` objects in `buildDamagePopupSystem`, so the
 * suite needs the same tiny canvas-measure stub the HUD tests use (vitest runs
 * in the node environment, no jsdom/canvas package).
 */

function installCanvasMeasureStub(): () => void {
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
  (
    globalThis as unknown as { CanvasRenderingContext2D: unknown }
  ).CanvasRenderingContext2D = function CanvasRenderingContext2D() {};
  return () => {
    (globalThis as unknown as { document?: Document }).document = prevDoc;
    (
      globalThis as unknown as { CanvasRenderingContext2D?: unknown }
    ).CanvasRenderingContext2D = prevCtx2d;
  };
}

class TestVfx extends VfxRenderer {
  spawnDamage(
    worldX: number,
    worldY: number,
    amount: number,
    isCrit: boolean,
    isPlayerTarget: boolean,
    targetId: number,
  ): void {
    this.spawnDamagePopup(
      worldX,
      worldY,
      amount,
      isCrit,
      isPlayerTarget,
      targetId,
    );
  }

  spawnStatus(worldX: number, worldY: number, label: string, color: number): void {
    this.spawnStatusPopup(worldX, worldY, label, color);
  }

  step(dtSec: number): void {
    this.updateDamagePopups(dtSec);
  }

  damageTexts(): string[] {
    const out: string[] = [];
    for (const popup of this.activeDamagePopups) {
      if ((popup as { isStatusPopup?: boolean }).isStatusPopup !== true) {
        out.push(popup.text.text);
      }
    }
    return out;
  }

  allTexts(): string[] {
    return this.activeDamagePopups.map((popup) => popup.text.text);
  }

  damageCount(): number {
    return this.damageTexts().length;
  }

  firstDamageAlpha(): number {
    return this.activeDamagePopups[0].text.alpha;
  }

  setFirstDamageAlpha(alpha: number): void {
    this.activeDamagePopups[0].text.alpha = alpha;
  }

  firstDamageLifeRatio(): number {
    const popup = this.activeDamagePopups[0];
    return popup.lifeSec / popup.maxLifeSec;
  }

  firstDamageX(): number {
    return this.activeDamagePopups[0].text.x;
  }

  firstDamageY(): number {
    return this.activeDamagePopups[0].text.y;
  }

  activeDamageX(index: number): number {
    return this.activeDamagePopups[index].text.x;
  }

  activeDamageY(index: number): number {
    return this.activeDamagePopups[index].text.y;
  }

  activeDamageTargetId(index: number): number {
    return (this.activeDamagePopups[index] as unknown as { targetId: number })
      .targetId;
  }

  firstDamageFontSize(): number {
    return Number(this.activeDamagePopups[0].text.style.fontSize);
  }

  heavyFontSize(): number {
    return Number(this.popupHeavyStyle.fontSize);
  }

  critFontSize(): number {
    return Number(this.popupCritStyle.fontSize);
  }
}

function createVfx(): TestVfx {
  const host: VfxRendererHost = {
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
    triggerWeaponCritFlash: () => {},
    getPanTexture: () => null,
  };
  const vfx = new TestVfx(host);
  vfx.buildDamagePopupSystem();
  return vfx;
}

describe('P2.2 damage popup merge / cap / tier', () => {
  let restoreCanvas: () => void;

  beforeAll(() => {
    restoreCanvas = installCanvasMeasureStub();
  });

  afterAll(() => {
    restoreCanvas();
  });

  it('folds two hits on the same target within 150 ms into one number', () => {
    const vfx = createVfx();
    vfx.spawnDamage(3, 3, 12, false, false, 7);
    vfx.spawnDamage(3, 3, 9, false, false, 7);

    expect(vfx.damageCount()).toBe(1);
    expect(vfx.damageTexts()).toEqual(['21']);
  });

  it('refreshes alpha, fade life and float start when accumulating', () => {
    const vfx = createVfx();
    vfx.spawnDamage(3, 3, 12, false, false, 7);
    const spawnX = vfx.firstDamageX();
    const spawnY = vfx.firstDamageY();

    vfx.step(0.05); // floats away but stays inside the 150 ms window
    expect(vfx.firstDamageX()).not.toBe(spawnX);
    vfx.setFirstDamageAlpha(0.2);

    vfx.spawnDamage(3, 3, 9, false, false, 7);
    expect(vfx.damageCount()).toBe(1);
    expect(vfx.firstDamageAlpha()).toBe(1);
    expect(vfx.firstDamageX()).toBeCloseTo(spawnX, 5);
    expect(vfx.firstDamageY()).toBeCloseTo(spawnY, 5);
    expect(vfx.firstDamageLifeRatio()).toBe(1);
  });

  it('keeps different targets separate with deterministic, non-identical offsets', () => {
    const vfx = createVfx();
    vfx.spawnDamage(3, 3, 10, false, false, 2);
    const x2 = vfx.firstDamageX();
    const y2 = vfx.firstDamageY();
    vfx.spawnDamage(3, 3, 10, false, false, 3);

    expect(vfx.damageCount()).toBe(2);
    const otherX = vfx.activeDamageX(1);
    const otherY = vfx.activeDamageY(1);
    expect(Math.abs(otherX - x2) + Math.abs(otherY - y2)).toBeGreaterThan(0);

    // Same target id always yields the same offset (deterministic, no Math.random).
    const again = createVfx();
    again.spawnDamage(3, 3, 10, false, false, 2);
    expect(again.firstDamageX()).toBeCloseTo(x2, 5);
    expect(again.firstDamageY()).toBeCloseTo(y2, 5);
  });

  it('spawns a new popup once the 150 ms window has elapsed', () => {
    const vfx = createVfx();
    vfx.spawnDamage(3, 3, 10, false, false, 4);
    vfx.step(0.2);
    vfx.spawnDamage(3, 3, 10, false, false, 4);

    expect(vfx.damageCount()).toBe(2);
    expect(vfx.damageTexts()).toEqual(['10', '10']);
  });

  it('caps concurrent damage numbers at 6 by recycling the oldest', () => {
    const vfx = createVfx();
    for (let target = 100; target < 110; target++) {
      vfx.spawnDamage(3, 3, 5, false, false, target);
    }
    expect(vfx.damageCount()).toBe(6);
    // The 4 oldest got recycled; the newest 6 survive.
    expect(vfx.damageTexts()).toEqual(['5', '5', '5', '5', '5', '5']);
    expect(vfx.activeDamageTargetId(0)).toBe(104);
  });

  it('merges into the oldest same-target popup when at the cap', () => {
    const vfx = createVfx();
    for (let target = 200; target < 206; target++) {
      vfx.spawnDamage(3, 3, 5, false, false, target);
    }
    vfx.step(0.2); // outside the 150 ms merge window, still alive
    vfx.spawnDamage(3, 3, 7, false, false, 200);

    expect(vfx.damageCount()).toBe(6);
    expect(vfx.damageTexts()[0]).toBe('12');
    expect(vfx.activeDamageTargetId(0)).toBe(200);
  });

  it('never recycles status popups and never merges into them', () => {
    const vfx = createVfx();
    for (let target = 300; target < 306; target++) {
      vfx.spawnDamage(3, 3, 5, false, false, target);
    }
    vfx.spawnStatus(3, 3, '+25 HP', 0x76ff03);
    expect(vfx.allTexts()).toContain('+25 HP');

    vfx.spawnDamage(3, 3, 5, false, false, 999);
    expect(vfx.damageCount()).toBe(6);
    expect(vfx.allTexts()).toContain('+25 HP');
    // The status text kept its label; the recycled slot went to a damage number.
    expect(vfx.allTexts()).toHaveLength(7);
    expect(vfx.activeDamageTargetId(6)).toBe(999);
  });

  it('recomputes the tier and the crit latch from the accumulated total', () => {
    const vfx = createVfx();
    vfx.spawnDamage(3, 3, 12, false, false, 11);
    expect(vfx.firstDamageFontSize()).not.toBe(vfx.heavyFontSize());
    vfx.spawnDamage(3, 3, 14, false, false, 11);

    expect(vfx.damageTexts()).toEqual(['26']);
    expect(vfx.firstDamageFontSize()).toBe(vfx.heavyFontSize());
  });

  it('keeps the crit style when a crit hit merges into the total', () => {
    const vfx = createVfx();
    vfx.spawnDamage(3, 3, 5, true, false, 12);
    vfx.spawnDamage(3, 3, 3, false, false, 12);

    expect(vfx.damageTexts()[0]).toContain('8');
    expect(vfx.firstDamageFontSize()).toBe(vfx.critFontSize());
  });

  it('accumulates player-target hits as negative totals', () => {
    const vfx = createVfx();
    vfx.spawnDamage(3, 3, 6, false, true, 0);
    vfx.spawnDamage(3, 3, 4, false, true, 0);

    expect(vfx.damageTexts()).toEqual(['-10']);
  });
});
