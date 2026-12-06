import { ARENA_HEIGHT_M, ARENA_WIDTH_M, PIXELS_PER_METER } from '../config/constants';
import { DEFAULT_KEY_BINDINGS, type KeyBindings } from '../config/settings';

export interface InputState {
  moveX: number;
  jumpPressed: boolean;
  resetPressed: boolean;
  aimAngleRad: number;
  aimActive: boolean;
  swingTriggered: boolean;
  isTouchActive: boolean;
  pointerWorldX: number;
  pointerWorldY: number;
  weaponSlotPressed: number; // 0 = none, 1..6 = weapon slot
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
    isTouchActive: false,
    pointerWorldX: ARENA_WIDTH_M * 0.5,
    pointerWorldY: ARENA_HEIGHT_M * 0.5,
    weaponSlotPressed: 0,
    autoAim: false,
  };
}

const JOYSTICK_RADIUS_PX = 60;
const JOYSTICK_DEADZONE_PX = 8;
const JOYSTICK_JUMP_SWIPE_PX = -34;
const AIM_DRAG_MIN_SQ_PX = 16;

export class InputManager {
  private offsetX = 0;
  private offsetY = 0;
  private scalePxPerMeter = PIXELS_PER_METER;

  private keyA = false;
  private keyD = false;
  private keyLeft = false;
  private keyRight = false;
  private keyW = false;
  private keyUp = false;
  private keySpace = false;

  private jumpQueued = false;
  private swingQueued = false;
  private touchButtonSwingQueued = false;
  private resetQueued = false;
  private shopQueued = false;
  private settingsQueued = false;
  private weaponSlotQueued = 0;

  /** Week 8 accessibility: desktop key remapping (defaults keep WASD). */
  private keyBindings: KeyBindings = DEFAULT_KEY_BINDINGS;

  // Week 6: local P2 keyboard (Arrow keys + Enter). Arrows fall back to P1
  // movement in solo mode so existing accessibility bindings keep working.
  private twoPlayerEnabled = false;
  private keyP2Left = false;
  private keyP2Right = false;
  private keyP2Up = false;
  private p2JumpQueued = false;
  private p2SwingQueued = false;
  private enterDown = false;

  // PvP is meant to be keyboard-only, so both duelists auto-aim by default.
  // Tab optionally hands the mouse to P1 if they prefer manual aim. 0 means
  // nobody has the mouse and P1 auto-aims too.
  private mouseOwner: 0 | 1 = 1;
  private autoAimBoth = false;

  private uiHitTest: ((clientX: number, clientY: number) => boolean) | null = null;
  private readonly ignoredPointerIds = new Set<number>();

  private isTouchActive = false;
  private mouseAimActive = false;
  private pointerWorldX = ARENA_WIDTH_M * 0.5;
  private pointerWorldY = ARENA_HEIGHT_M * 0.5;

  private leftPointerId: number | null = null;
  private leftOriginX = 0;
  private leftOriginY = 0;
  private leftCurrentX = 0;
  private leftCurrentY = 0;
  private leftJumpTriggered = false;
  private touchMoveX = 0;

  private rightPointerId: number | null = null;
  private rightOriginX = 0;
  private rightOriginY = 0;
  private touchAimActive = false;
  private touchAimAngleRad = 0;

  private attached = false;

  private readonly onKeyDown = (e: KeyboardEvent): void => {
    const bindings = this.keyBindings;
    if (e.code === bindings.moveLeft) {
      e.preventDefault();
      this.keyA = true;
      this.isTouchActive = false;
      return;
    }
    if (e.code === bindings.moveRight) {
      e.preventDefault();
      this.keyD = true;
      this.isTouchActive = false;
      return;
    }
    if (e.code === bindings.jump) {
      e.preventDefault();
      if (!this.keyW && !e.repeat) {
        this.jumpQueued = true;
      }
      this.keyW = true;
      this.isTouchActive = false;
      return;
    }
    if (e.code === bindings.reset) {
      e.preventDefault();
      if (!e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) {
        this.resetQueued = true;
      }
      this.isTouchActive = false;
      return;
    }

    switch (e.code) {
      case 'Space':
        e.preventDefault();
        if (!this.keySpace && !e.repeat) {
          this.jumpQueued = true;
        }
        this.keySpace = true;
        break;
      case 'ArrowUp':
        e.preventDefault();
        if (this.twoPlayerEnabled) {
          if (!this.keyP2Up && !e.repeat) {
            this.p2JumpQueued = true;
          }
          this.keyP2Up = true;
        } else {
          if (!this.keyUp && !e.repeat) {
            this.jumpQueued = true;
          }
          this.keyUp = true;
        }
        break;
      case 'ArrowDown':
        // Reserved for P2 in two-player mode; auto-aim needs no aim-down key.
        e.preventDefault();
        break;
      case 'ArrowLeft':
        e.preventDefault();
        if (this.twoPlayerEnabled) {
          this.keyP2Left = true;
        } else {
          this.keyLeft = true;
        }
        break;
      case 'ArrowRight':
        e.preventDefault();
        if (this.twoPlayerEnabled) {
          this.keyP2Right = true;
        } else {
          this.keyRight = true;
        }
        break;
      case 'Enter':
        if (this.twoPlayerEnabled) {
          e.preventDefault();
          if (!this.enterDown && !e.repeat) {
            this.p2SwingQueued = true;
          }
          this.enterDown = true;
        }
        break;
      case 'Tab':
        if (this.twoPlayerEnabled) {
          e.preventDefault();
          if (!e.repeat) {
            // 0 (both auto-aim) <-> 1 (P1 manual mouse aim).
            this.mouseOwner = this.mouseOwner === 1 ? 0 : 1;
          }
        }
        break;
      case 'KeyB':
        if (!e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) {
          this.shopQueued = true;
        }
        break;
      case 'KeyO':
        if (!e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) {
          this.settingsQueued = true;
        }
        break;
      case 'Digit1':
        if (!e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) {
          this.weaponSlotQueued = 1;
        }
        break;
      case 'Digit2':
        if (!e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) {
          this.weaponSlotQueued = 2;
        }
        break;
      case 'Digit3':
        if (!e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) {
          this.weaponSlotQueued = 3;
        }
        break;
      case 'Digit4':
        if (!e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) {
          this.weaponSlotQueued = 4;
        }
        break;
      case 'Digit5':
        if (!e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) {
          this.weaponSlotQueued = 5;
        }
        break;
      case 'Digit6':
        if (!e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) {
          this.weaponSlotQueued = 6;
        }
        break;
      default:
        break;
    }
    this.isTouchActive = false;
  };

  private readonly onKeyUp = (e: KeyboardEvent): void => {
    const bindings = this.keyBindings;
    if (e.code === bindings.moveLeft) {
      e.preventDefault();
      this.keyA = false;
      return;
    }
    if (e.code === bindings.moveRight) {
      e.preventDefault();
      this.keyD = false;
      return;
    }
    if (e.code === bindings.jump) {
      e.preventDefault();
      this.keyW = false;
      return;
    }

    switch (e.code) {
      case 'Space':
        e.preventDefault();
        this.keySpace = false;
        break;
      case 'ArrowUp':
        e.preventDefault();
        if (this.twoPlayerEnabled) {
          this.keyP2Up = false;
        } else {
          this.keyUp = false;
        }
        break;
      case 'ArrowDown':
        e.preventDefault();
        break;
      case 'ArrowLeft':
        e.preventDefault();
        if (this.twoPlayerEnabled) {
          this.keyP2Left = false;
        } else {
          this.keyLeft = false;
        }
        break;
      case 'ArrowRight':
        e.preventDefault();
        if (this.twoPlayerEnabled) {
          this.keyP2Right = false;
        } else {
          this.keyRight = false;
        }
        break;
      case 'Enter':
        this.enterDown = false;
        break;
      default:
        break;
    }
  };

  private isUiControlEvent(e: PointerEvent): boolean {
    const target = (e.target ?? null) as
      | { closest?: (selector: string) => unknown }
      | null;
    if (target != null && typeof target.closest === 'function') {
      if (target.closest('[data-ui-control="true"]') != null) {
        return true;
      }
    }
    return this.uiHitTest?.(e.clientX, e.clientY) === true;
  }

  private readonly onPointerDown = (e: PointerEvent): void => {
    if (this.isUiControlEvent(e)) {
      this.ignoredPointerIds.add(e.pointerId);
      return;
    }

    if (e.pointerType === 'touch') {
      this.isTouchActive = true;
      const vw = typeof window !== 'undefined' && window.innerWidth > 0 ? window.innerWidth : 1280;
      if (e.clientX < vw * 0.45) {
        if (this.leftPointerId === null) {
          this.leftPointerId = e.pointerId;
          this.leftOriginX = e.clientX;
          this.leftOriginY = e.clientY;
          this.leftCurrentX = e.clientX;
          this.leftCurrentY = e.clientY;
          this.leftJumpTriggered = false;
          this.touchMoveX = 0;
        }
      } else if (this.rightPointerId === null) {
        this.rightPointerId = e.pointerId;
        this.rightOriginX = e.clientX;
        this.rightOriginY = e.clientY;
        this.touchAimActive = true;
      }
      return;
    }

    this.isTouchActive = false;
    this.updatePointerWorld(e.clientX, e.clientY);
    if (e.button === 0) {
      this.mouseAimActive = true;
      this.swingQueued = true;
    }
  };

  private readonly onPointerMove = (e: PointerEvent): void => {
    if (this.ignoredPointerIds.has(e.pointerId)) {
      return;
    }

    if (e.pointerType === 'touch') {
      this.isTouchActive = true;
      if (e.pointerId === this.leftPointerId) {
        this.leftCurrentX = e.clientX;
        this.leftCurrentY = e.clientY;
        const dx = e.clientX - this.leftOriginX;
        const dy = e.clientY - this.leftOriginY;
        if (Math.abs(dx) < JOYSTICK_DEADZONE_PX) {
          this.touchMoveX = 0;
        } else {
          const normalized = dx / JOYSTICK_RADIUS_PX;
          this.touchMoveX = normalized < -1 ? -1 : normalized > 1 ? 1 : normalized;
        }
        if (dy <= JOYSTICK_JUMP_SWIPE_PX && !this.leftJumpTriggered) {
          this.jumpQueued = true;
          this.leftJumpTriggered = true;
        }
      } else if (e.pointerId === this.rightPointerId) {
        const dx = e.clientX - this.rightOriginX;
        const dy = e.clientY - this.rightOriginY;
        if (dx * dx + dy * dy >= AIM_DRAG_MIN_SQ_PX) {
          this.touchAimAngleRad = Math.atan2(-dy, dx);
        }
      }
      return;
    }

    this.isTouchActive = false;
    this.updatePointerWorld(e.clientX, e.clientY);
  };

  private readonly onPointerUp = (e: PointerEvent): void => {
    if (this.ignoredPointerIds.has(e.pointerId)) {
      this.ignoredPointerIds.delete(e.pointerId);
      return;
    }

    if (e.pointerType === 'touch') {
      if (e.pointerId === this.leftPointerId) {
        this.leftPointerId = null;
        this.touchMoveX = 0;
        this.leftJumpTriggered = false;
      } else if (e.pointerId === this.rightPointerId) {
        const dx = e.clientX - this.rightOriginX;
        const dy = e.clientY - this.rightOriginY;
        if (dx * dx + dy * dy >= AIM_DRAG_MIN_SQ_PX) {
          this.touchAimAngleRad = Math.atan2(-dy, dx);
        }
        this.swingQueued = true;
        this.touchAimActive = false;
        this.rightPointerId = null;
      }
      return;
    }

    if (e.type === 'pointercancel' || e.button === 0) {
      this.mouseAimActive = false;
    }
  };

  private readonly onWindowBlur = (): void => {
    this.keyA = false;
    this.keyD = false;
    this.keyLeft = false;
    this.keyRight = false;
    this.keyW = false;
    this.keyUp = false;
    this.keySpace = false;
    this.keyP2Left = false;
    this.keyP2Right = false;
    this.keyP2Up = false;
    this.enterDown = false;
    this.jumpQueued = false;
    this.swingQueued = false;
    this.touchButtonSwingQueued = false;
    this.p2JumpQueued = false;
    this.p2SwingQueued = false;
    this.mouseAimActive = false;
    this.leftPointerId = null;
    this.rightPointerId = null;
    this.touchMoveX = 0;
    this.touchAimActive = false;
    this.leftJumpTriggered = false;
    this.resetQueued = false;
    this.shopQueued = false;
    this.settingsQueued = false;
    this.weaponSlotQueued = 0;
    this.ignoredPointerIds.clear();
  };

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

  setViewportTransform(offsetX: number, offsetY: number, scalePxPerMeter: number): void {
    this.offsetX = offsetX;
    this.offsetY = offsetY;
    this.scalePxPerMeter = scalePxPerMeter > 0 ? scalePxPerMeter : PIXELS_PER_METER;
  }

  /** Week 8: apply desktop key remapping without re-attaching listeners. */
  setKeyBindings(bindings: KeyBindings): void {
    this.keyBindings = { ...bindings };
    this.keyA = false;
    this.keyD = false;
    this.keyW = false;
  }

  setUiHitTest(fn: ((clientX: number, clientY: number) => boolean) | null): void {
    this.uiHitTest = fn;
  }

  /**
   * Week 7 hotfix: fixed on-screen buttons for touch devices. Jump is a plain
   * queued press. Swing auto-aims at the nearest enemy for the frame it fires,
   * so mobile players do not have to drag-aim before every attack.
   */
  queueTouchJump(): void {
    this.jumpQueued = true;
  }

  queueTouchSwing(): void {
    this.swingQueued = true;
    this.touchButtonSwingQueued = true;
  }

  /**
   * Week 6: route Arrow keys to P2 while 2-player mode is active. In solo
   * mode the arrows keep driving P1 (existing keyboard accessibility).
   * `autoAimBoth` is used by PvP so neither duelist needs the mouse.
   */
  setTwoPlayerEnabled(enabled: boolean, autoAimBoth = false): void {
    if (this.twoPlayerEnabled === enabled && this.autoAimBoth === autoAimBoth) {
      return;
    }
    this.twoPlayerEnabled = enabled;
    this.autoAimBoth = autoAimBoth;
    this.mouseOwner = autoAimBoth ? 0 : 1;
    this.keyLeft = false;
    this.keyRight = false;
    this.keyUp = false;
    this.keyP2Left = false;
    this.keyP2Right = false;
    this.keyP2Up = false;
    this.jumpQueued = false;
    this.p2JumpQueued = false;
    this.p2SwingQueued = false;
    this.enterDown = false;
  }

  pollSecondPlayerInput(out: InputState): void {
    const moveLeft = this.keyP2Left ? -1 : 0;
    const moveRight = this.keyP2Right ? 1 : 0;
    out.moveX = moveLeft + moveRight;

    out.jumpPressed = this.p2JumpQueued;
    this.p2JumpQueued = false;

    out.resetPressed = false;

    out.swingTriggered = this.p2SwingQueued;
    this.p2SwingQueued = false;

    // P2 is always keyboard + auto-aim; only P1 can borrow the mouse.
    out.isTouchActive = false;
    out.aimActive = false;
    out.aimAngleRad = 0;
    out.autoAim = true;
    out.pointerWorldX = this.pointerWorldX;
    out.pointerWorldY = this.pointerWorldY;
    out.weaponSlotPressed = 0;
  }

  queueWeaponSlot(slot: number): void {
    this.weaponSlotQueued = slot;
  }

  queueReset(): void {
    this.resetQueued = true;
  }

  /** Week 8: `B` opens the meta shop from the game-over overlay. */
  consumeShopPressed(): boolean {
    const pressed = this.shopQueued;
    this.shopQueued = false;
    return pressed;
  }

  /** Week 8: `O` opens the accessibility settings panel. */
  consumeSettingsPressed(): boolean {
    const pressed = this.settingsQueued;
    this.settingsQueued = false;
    return pressed;
  }

  private updatePointerWorld(clientX: number, clientY: number): void {
    this.pointerWorldX = (clientX - this.offsetX) / this.scalePxPerMeter;
    this.pointerWorldY = ARENA_HEIGHT_M - (clientY - this.offsetY) / this.scalePxPerMeter;
  }

  get touchJoystickActive(): boolean {
    return this.leftPointerId !== null;
  }

  get touchJoystickOriginX(): number {
    return this.leftOriginX;
  }

  get touchJoystickOriginY(): number {
    return this.leftOriginY;
  }

  get touchJoystickCurrentX(): number {
    return this.leftCurrentX;
  }

  get touchJoystickCurrentY(): number {
    return this.leftCurrentY;
  }

  consumeResetPressed(): boolean {
    const pressed = this.resetQueued;
    this.resetQueued = false;
    return pressed;
  }

  pollInput(out: InputState): void {
    const moveLeft = this.keyA || this.keyLeft ? -1 : 0;
    const moveRight = this.keyD || this.keyRight ? 1 : 0;
    const combinedMove = moveLeft + moveRight + (this.isTouchActive ? this.touchMoveX : 0);
    out.moveX = combinedMove < -1 ? -1 : combinedMove > 1 ? 1 : combinedMove;

    out.jumpPressed = this.jumpQueued;
    this.jumpQueued = false;

    out.resetPressed = this.resetQueued;
    this.resetQueued = false;

    out.swingTriggered = this.swingQueued;
    this.swingQueued = false;

    out.isTouchActive = this.isTouchActive;
    const p1OwnsMouse = this.mouseOwner === 1 || !this.twoPlayerEnabled;
    out.aimActive = p1OwnsMouse
      ? this.isTouchActive
        ? this.touchAimActive
        : this.mouseAimActive
      : false;
    out.aimAngleRad = this.touchAimAngleRad;
    out.pointerWorldX = this.pointerWorldX;
    out.pointerWorldY = this.pointerWorldY;

    out.weaponSlotPressed = this.weaponSlotQueued;
    this.weaponSlotQueued = 0;
    out.autoAim = !p1OwnsMouse || this.touchButtonSwingQueued;
    this.touchButtonSwingQueued = false;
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
