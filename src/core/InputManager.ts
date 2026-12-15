import { ARENA_HEIGHT_M, ARENA_WIDTH_M, PIXELS_PER_METER } from '../config/constants';
import {
  DEFAULT_KEY_BINDINGS,
  KEY_ACTIONS,
  type KeyBindings,
} from '../config/settings';

export interface InputState {
  moveX: number;
  jumpPressed: boolean;
  resetPressed: boolean;
  aimAngleRad: number;
  aimActive: boolean;
  swingTriggered: boolean;
  skillTriggered: boolean;
  ultimateTriggered: boolean;
  /** Double-tap dash request (consumed once per step). */
  dashTriggered: boolean;
  dashDir: -1 | 0 | 1;
  isTouchActive: boolean;
  pointerWorldX: number;
  pointerWorldY: number;
  /** 0 = none, 1..6 = sandbox direct weapon slot. */
  weaponSlotPressed: number;
  /** -1 = previous weapon, 0 = none, 1 = next weapon. */
  weaponCycle: -1 | 0 | 1;
  /** Both duelists auto-aim at each other; mouse aim is sandbox-only. */
  autoAim: boolean;
}

export function createEmptyInputState(): InputState {
  return {
    moveX: 0,
    jumpPressed: false,
    resetPressed: false,
    aimAngleRad: 0,
    aimActive: false,
    swingTriggered: false,
    skillTriggered: false,
    ultimateTriggered: false,
    dashTriggered: false,
    dashDir: 0,
    isTouchActive: false,
    pointerWorldX: ARENA_WIDTH_M * 0.5,
    pointerWorldY: ARENA_HEIGHT_M * 0.5,
    weaponSlotPressed: 0,
    weaponCycle: 0,
    autoAim: false,
  };
}

const UI_CONTROL_SELECTOR = '[data-ui-control="true"]';

/**
 * One keyboard, two symmetrical control schemes.
 *
 *   P1: A/D move, W jump, F or Space attack, Q/E weapon wheel
 *   P2: Arrow keys move/jump, Numpad 1/2/3 attack/skill/ultimate,
 *       Numpad 4/6 weapon wheel (laptop preset: Enter, /, RShift, ,/.)
 *
 * Both fighters auto-aim. Arrow keys fall back to P1 in the sandbox so the
 * physics harness stays playable with one hand.
 *
 * Everything is matched on `KeyboardEvent.code`, so NumLock off still reports
 * `Numpad1` / `NumpadEnter` and the engine behaves identically.
 */
export class InputManager {
  private offsetX = 0;
  private offsetY = 0;
  private scalePxPerMeter = PIXELS_PER_METER;
  private arenaHeightM = ARENA_HEIGHT_M;

  private readonly downCodes = new Set<string>();

  private jumpQueued = false;
  private swingQueued = false;
  private skillQueued = false;
  private ultimateQueued = false;
  private resetQueued = false;
  private settingsQueued = false;
  private weaponSlotQueued = 0;
  private weaponCycleQueued: -1 | 0 | 1 = 0;
  private dashQueued: -1 | 0 | 1 = 0;
  private lastP1TapMs = 0;
  private lastP1TapDir = 0;

  private p2JumpQueued = false;
  private p2SwingQueued = false;
  private p2SkillQueued = false;
  private p2UltimateQueued = false;
  private p2WeaponCycleQueued: -1 | 0 | 1 = 0;
  private p2DashQueued: -1 | 0 | 1 = 0;
  private lastP2TapMs = 0;
  private lastP2TapDir = 0;

  private keyBindings: KeyBindings = DEFAULT_KEY_BINDINGS;
  private twoPlayerEnabled = false;
  private manualMouseAimEnabled = false;

  private uiHitTest: ((clientX: number, clientY: number) => boolean) | null =
    null;
  private readonly ignoredPointerIds = new Set<number>();

  private pointerWorldX = ARENA_WIDTH_M * 0.5;
  private pointerWorldY = ARENA_HEIGHT_M * 0.5;

  private attached = false;

  constructor() {
    if (typeof window !== 'undefined') {
      window.addEventListener('keydown', this.onKeyDown, { passive: false });
      window.addEventListener('keyup', this.onKeyUp, { passive: false });
      window.addEventListener('pointerdown', this.onPointerDown);
      window.addEventListener('pointermove', this.onPointerMove);
      window.addEventListener('pointerup', this.onPointerUp);
      window.addEventListener('pointercancel', this.onPointerUp);
      window.addEventListener('blur', this.onWindowBlur);
      this.attached = true;
    }
  }

  private queueWeaponCycle(dir: -1 | 1, player: 1 | 2): void {
    if (player === 2) {
      this.p2WeaponCycleQueued = dir;
    } else {
      this.weaponCycleQueued = dir;
    }
  }

  private readonly onKeyDown = (e: KeyboardEvent): void => {
    const bindings = this.keyBindings;
    const code = e.code;
    // NumpadEnter doubles as P2's attack when the default Numpad1 layout is
    // active and nothing else has claimed the key, so either Enter works.
    const p2ConfirmAlias = this.isP2NumpadEnterAlias(code);

    if (
      code === bindings.p1MoveLeft ||
      code === bindings.p1MoveRight ||
      code === bindings.p1Jump ||
      code === bindings.p1Attack ||
      code === bindings.p1Skill ||
      code === bindings.p1Ultimate ||
      code === bindings.p1WeaponPrev ||
      code === bindings.p1WeaponNext ||
      code === bindings.p2MoveLeft ||
      code === bindings.p2MoveRight ||
      code === bindings.p2Jump ||
      code === bindings.p2Attack ||
      code === bindings.p2Skill ||
      code === bindings.p2Ultimate ||
      code === bindings.p2WeaponPrev ||
      code === bindings.p2WeaponNext ||
      code === 'Space' ||
      p2ConfirmAlias
    ) {
      // Also covers Numpad1-9 / NumpadEnter while NumLock is off, where the
      // browser would otherwise scroll the page on a keypress.
      e.preventDefault();
    }

    if (!e.repeat) {
      const tapNow =
        typeof performance !== 'undefined' ? performance.now() : Date.now();
      if (code === bindings.p1MoveLeft || code === bindings.p1MoveRight) {
        const dir: -1 | 1 =
          code === bindings.p1MoveRight ? 1 : -1;
        if (tapNow - this.lastP1TapMs <= 220 && this.lastP1TapDir === dir) {
          this.dashQueued = dir;
          this.lastP1TapMs = 0;
        } else {
          this.lastP1TapDir = dir;
          this.lastP1TapMs = tapNow;
        }
      } else if (
        this.twoPlayerEnabled &&
        (code === bindings.p2MoveLeft || code === bindings.p2MoveRight)
      ) {
        const dir: -1 | 1 =
          code === bindings.p2MoveRight ? 1 : -1;
        if (tapNow - this.lastP2TapMs <= 220 && this.lastP2TapDir === dir) {
          this.p2DashQueued = dir;
          this.lastP2TapMs = 0;
        } else {
          this.lastP2TapDir = dir;
          this.lastP2TapMs = tapNow;
        }
      } else if (code === bindings.p1Jump) {
        this.jumpQueued = true;
      } else if (code === bindings.p1Attack || code === 'Space') {
        this.swingQueued = true;
      } else if (code === bindings.p1Skill) {
        this.skillQueued = true;
      } else if (code === bindings.p1Ultimate) {
        this.ultimateQueued = true;
      } else if (code === bindings.p1WeaponPrev) {
        this.queueWeaponCycle(-1, 1);
      } else if (code === bindings.p1WeaponNext) {
        this.queueWeaponCycle(1, 1);
      } else if (
        code === bindings.p1MoveLeft ||
        code === bindings.p1MoveRight
      ) {
        // Movement keys are sampled via downCodes; do not fall through to solo ArrowUp jump.
      } else if (this.twoPlayerEnabled && code === bindings.p2Jump) {
        this.p2JumpQueued = true;
      } else if (this.twoPlayerEnabled && code === bindings.p2Attack) {
        this.p2SwingQueued = true;
      } else if (this.twoPlayerEnabled && code === bindings.p2Skill) {
        this.p2SkillQueued = true;
      } else if (this.twoPlayerEnabled && code === bindings.p2Ultimate) {
        this.p2UltimateQueued = true;
      } else if (this.twoPlayerEnabled && code === bindings.p2WeaponPrev) {
        this.queueWeaponCycle(-1, 2);
      } else if (this.twoPlayerEnabled && code === bindings.p2WeaponNext) {
        this.queueWeaponCycle(1, 2);
      } else if (p2ConfirmAlias) {
        // NumpadEnter is not bound to anything: treat it as P2 attack.
        this.p2SwingQueued = true;
      } else if (!this.twoPlayerEnabled && code === 'ArrowUp') {
        this.jumpQueued = true;
      } else if (!e.ctrlKey && !e.metaKey && !e.altKey) {
        if (code === 'KeyR') {
          this.resetQueued = true;
        } else if (code === 'KeyO') {
          this.settingsQueued = true;
        } else if (/^Digit[1-6]$/.test(code)) {
          this.weaponSlotQueued = Number(code.slice(5));
        }
      }
    }

    this.downCodes.add(code);
  };

  private readonly onKeyUp = (e: KeyboardEvent): void => {
    this.downCodes.delete(e.code);
  };

  private isUiControlEvent(e: PointerEvent): boolean {
    const target = (e.target ?? null) as
      | { closest?: (selector: string) => unknown }
      | null;
    if (target != null && typeof target.closest === 'function') {
      if (target.closest(UI_CONTROL_SELECTOR) != null) {
        return true;
      }
    }
    return this.uiHitTest?.(e.clientX, e.clientY) === true;
  }

  private readonly onPointerDown = (e: PointerEvent): void => {
    if (e.pointerType === 'touch') {
      return;
    }
    if (this.isUiControlEvent(e)) {
      this.ignoredPointerIds.add(e.pointerId);
      return;
    }
    this.updatePointerWorld(e.clientX, e.clientY);
    if (e.button === 0) {
      // Local 2P is keyboard-only; Sandbox & Online allow left-click attack + mouse aim.
      if (!this.twoPlayerEnabled || this.manualMouseAimEnabled) {
        this.swingQueued = true;
      }
    }
  };

  private readonly onPointerMove = (e: PointerEvent): void => {
    if (e.pointerType === 'touch') {
      return;
    }
    if (this.ignoredPointerIds.has(e.pointerId)) {
      return;
    }
    this.updatePointerWorld(e.clientX, e.clientY);
  };

  private readonly onPointerUp = (e: PointerEvent): void => {
    if (this.ignoredPointerIds.has(e.pointerId)) {
      this.ignoredPointerIds.delete(e.pointerId);
      return;
    }
  };

  private readonly onWindowBlur = (): void => {
    this.downCodes.clear();
    this.jumpQueued = false;
    this.swingQueued = false;
    this.p2JumpQueued = false;
    this.p2SwingQueued = false;
    this.skillQueued = false;
    this.ultimateQueued = false;
    this.p2SkillQueued = false;
    this.p2UltimateQueued = false;
    this.weaponSlotQueued = 0;
    this.weaponCycleQueued = 0;
    this.p2WeaponCycleQueued = 0;
    this.resetQueued = false;
    this.settingsQueued = false;
    this.ignoredPointerIds.clear();
  };

  setViewportTransform(
    offsetX: number,
    offsetY: number,
    scalePxPerMeter: number,
    arenaHeightM = ARENA_HEIGHT_M,
  ): void {
    this.offsetX = offsetX;
    this.offsetY = offsetY;
    this.scalePxPerMeter =
      scalePxPerMeter > 0 ? scalePxPerMeter : PIXELS_PER_METER;
    this.arenaHeightM = arenaHeightM > 0 ? arenaHeightM : ARENA_HEIGHT_M;
  }

  /** Apply desktop key remapping without re-attaching listeners. */
  setKeyBindings(bindings: KeyBindings): void {
    this.keyBindings = { ...bindings };
    this.downCodes.clear();
  }

  getKeyBindings(): KeyBindings {
    return { ...this.keyBindings };
  }

  setUiHitTest(fn: ((clientX: number, clientY: number) => boolean) | null): void {
    this.uiHitTest = fn;
  }

  /** Route Arrow keys to P2 while local 2P is active; sandbox keeps them on P1. */
  setTwoPlayerEnabled(enabled: boolean): void {
    if (this.twoPlayerEnabled === enabled) {
      return;
    }
    this.twoPlayerEnabled = enabled;
    this.downCodes.clear();
    this.jumpQueued = false;
    this.p2JumpQueued = false;
    this.p2SwingQueued = false;
    this.skillQueued = false;
    this.ultimateQueued = false;
    this.p2SkillQueued = false;
    this.p2UltimateQueued = false;
    this.p2WeaponCycleQueued = 0;
  }

  /** Enables manual mouse pointer aiming for online matches (Host, Guest, Bot). */
  setManualMouseAimEnabled(enabled: boolean): void {
    this.manualMouseAimEnabled = enabled;
  }

  private isDown(...codes: string[]): boolean {
    for (let i = 0; i < codes.length; i++) {
      if (this.downCodes.has(codes[i])) {
        return true;
      }
    }
    return false;
  }

  /** True when `code` is already claimed by any gameplay action. */
  private isBoundCode(code: string): boolean {
    if (code === 'Space') {
      return true;
    }
    const bindings = this.keyBindings;
    for (let i = 0; i < KEY_ACTIONS.length; i++) {
      if (bindings[KEY_ACTIONS[i]] === code) {
        return true;
      }
    }
    return false;
  }

  /**
   * `NumpadEnter` acts as a P2 attack alias only for the default Numpad
   * layout, in local 2P, and only while no action has claimed the key (so a
   * custom bind never double-fires).
   */
  private isP2NumpadEnterAlias(code: string): boolean {
    return (
      code === 'NumpadEnter' &&
      this.twoPlayerEnabled &&
      this.keyBindings.p2Attack === DEFAULT_KEY_BINDINGS.p2Attack &&
      !this.isBoundCode('NumpadEnter')
    );
  }

  private readMoveAxis(leftCode: string, rightCode: string): number {
    const left = this.isDown(leftCode) ? -1 : 0;
    const right = this.isDown(rightCode) ? 1 : 0;
    return left + right;
  }

  pollInput(out: InputState): void {
    const b = this.keyBindings;
    let arrowMove = 0;
    if (!this.twoPlayerEnabled) {
      const arrowLeftBoundToP1 =
        b.p1MoveLeft === 'ArrowLeft' ||
        b.p1MoveRight === 'ArrowLeft' ||
        b.p1Jump === 'ArrowLeft' ||
        b.p1Attack === 'ArrowLeft' ||
        b.p1Skill === 'ArrowLeft' ||
        b.p1Ultimate === 'ArrowLeft' ||
        b.p1WeaponPrev === 'ArrowLeft' ||
        b.p1WeaponNext === 'ArrowLeft';
      const arrowRightBoundToP1 =
        b.p1MoveLeft === 'ArrowRight' ||
        b.p1MoveRight === 'ArrowRight' ||
        b.p1Jump === 'ArrowRight' ||
        b.p1Attack === 'ArrowRight' ||
        b.p1Skill === 'ArrowRight' ||
        b.p1Ultimate === 'ArrowRight' ||
        b.p1WeaponPrev === 'ArrowRight' ||
        b.p1WeaponNext === 'ArrowRight';
      const left = !arrowLeftBoundToP1 && this.isDown('ArrowLeft') ? -1 : 0;
      const right = !arrowRightBoundToP1 && this.isDown('ArrowRight') ? 1 : 0;
      arrowMove = left + right;
    }
    out.moveX = this.readMoveAxis(b.p1MoveLeft, b.p1MoveRight) + arrowMove;

    out.jumpPressed = this.jumpQueued;
    this.jumpQueued = false;

    out.resetPressed = this.resetQueued;
    this.resetQueued = false;

    out.swingTriggered = this.swingQueued;
    this.swingQueued = false;

    out.skillTriggered = this.skillQueued;
    this.skillQueued = false;

    out.ultimateTriggered = this.ultimateQueued;
    this.ultimateQueued = false;

    out.dashTriggered = this.dashQueued !== 0;
    out.dashDir = this.dashQueued;
    this.dashQueued = 0;

    out.isTouchActive = false;
    out.aimActive = false;
    out.aimAngleRad = 0;
    out.pointerWorldX = this.pointerWorldX;
    out.pointerWorldY = this.pointerWorldY;

    out.weaponSlotPressed = this.weaponSlotQueued;
    this.weaponSlotQueued = 0;
    out.weaponCycle = this.weaponCycleQueued;
    this.weaponCycleQueued = 0;
    out.autoAim = !this.manualMouseAimEnabled;
  }

  pollSecondPlayerInput(out: InputState): void {
    const b = this.keyBindings;
    out.moveX = this.readMoveAxis(b.p2MoveLeft, b.p2MoveRight);

    out.jumpPressed = this.p2JumpQueued;
    this.p2JumpQueued = false;

    out.resetPressed = false;

    out.swingTriggered = this.p2SwingQueued;
    this.p2SwingQueued = false;

    out.skillTriggered = this.p2SkillQueued;
    this.p2SkillQueued = false;

    out.ultimateTriggered = this.p2UltimateQueued;
    this.p2UltimateQueued = false;

    out.dashTriggered = this.p2DashQueued !== 0;
    out.dashDir = this.p2DashQueued;
    this.p2DashQueued = 0;

    out.isTouchActive = false;
    out.aimActive = false;
    out.aimAngleRad = 0;
    out.pointerWorldX = this.pointerWorldX;
    out.pointerWorldY = this.pointerWorldY;
    out.weaponSlotPressed = 0;
    out.weaponCycle = this.p2WeaponCycleQueued;
    this.p2WeaponCycleQueued = 0;
    out.autoAim = true;
  }

  queueWeaponSlot(slot: number): void {
    this.weaponSlotQueued = slot;
  }

  queueReset(): void {
    this.resetQueued = true;
  }

  queueTouchJump(): void {
    this.jumpQueued = true;
  }

  queueTouchSwing(): void {
    this.swingQueued = true;
  }

  queueTouchSkill(): void {
    this.skillQueued = true;
  }

  queueTouchUltimate(): void {
    this.ultimateQueued = true;
  }

  /** `O` opens the accessibility settings panel. */
  consumeSettingsPressed(): boolean {
    const pressed = this.settingsQueued;
    this.settingsQueued = false;
    return pressed;
  }

  consumeResetPressed(): boolean {
    const pressed = this.resetQueued;
    this.resetQueued = false;
    return pressed;
  }

  private updatePointerWorld(clientX: number, clientY: number): void {
    this.pointerWorldX =
      (clientX - this.offsetX) / this.scalePxPerMeter;
    this.pointerWorldY =
      this.arenaHeightM - (clientY - this.offsetY) / this.scalePxPerMeter;
  }

  destroy(): void {
    if (this.attached && typeof window !== 'undefined') {
      window.removeEventListener('keydown', this.onKeyDown);
      window.removeEventListener('keyup', this.onKeyUp);
      window.removeEventListener('pointerdown', this.onPointerDown);
      window.removeEventListener('pointermove', this.onPointerMove);
      window.removeEventListener('pointerup', this.onPointerUp);
      window.removeEventListener('pointercancel', this.onPointerUp);
      window.removeEventListener('blur', this.onWindowBlur);
      this.attached = false;
    }
  }
}
