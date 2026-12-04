import { ARENA_HEIGHT_M, ARENA_WIDTH_M, PIXELS_PER_METER } from '../config/constants';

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
  weaponSlotPressed: number; // 0 = none, 1 | 2 | 3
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
  private resetQueued = false;
  private weaponSlotQueued = 0;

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
        if (!this.keyUp && !e.repeat) {
          this.jumpQueued = true;
        }
        this.keyUp = true;
        break;
      case 'ArrowDown':
        e.preventDefault();
        break;
      case 'ArrowLeft':
        e.preventDefault();
        this.keyLeft = true;
        break;
      case 'ArrowRight':
        e.preventDefault();
        this.keyRight = true;
        break;
      case 'KeyA':
        this.keyA = true;
        break;
      case 'KeyD':
        this.keyD = true;
        break;
      case 'KeyW':
        if (!this.keyW && !e.repeat) {
          this.jumpQueued = true;
        }
        this.keyW = true;
        break;
      case 'KeyR':
        if (!e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) {
          this.resetQueued = true;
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
      default:
        break;
    }
    this.isTouchActive = false;
  };

  private readonly onKeyUp = (e: KeyboardEvent): void => {
    switch (e.code) {
      case 'Space':
        e.preventDefault();
        this.keySpace = false;
        break;
      case 'ArrowUp':
        e.preventDefault();
        this.keyUp = false;
        break;
      case 'ArrowDown':
        e.preventDefault();
        break;
      case 'ArrowLeft':
        e.preventDefault();
        this.keyLeft = false;
        break;
      case 'ArrowRight':
        e.preventDefault();
        this.keyRight = false;
        break;
      case 'KeyA':
        this.keyA = false;
        break;
      case 'KeyD':
        this.keyD = false;
        break;
      case 'KeyW':
        this.keyW = false;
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
    this.mouseAimActive = false;
    this.leftPointerId = null;
    this.rightPointerId = null;
    this.touchMoveX = 0;
    this.touchAimActive = false;
    this.leftJumpTriggered = false;
    this.resetQueued = false;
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

  setUiHitTest(fn: ((clientX: number, clientY: number) => boolean) | null): void {
    this.uiHitTest = fn;
  }

  queueWeaponSlot(slot: 1 | 2 | 3): void {
    this.weaponSlotQueued = slot;
  }

  queueReset(): void {
    this.resetQueued = true;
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
    out.aimActive = this.isTouchActive ? this.touchAimActive : this.mouseAimActive;
    out.aimAngleRad = this.touchAimAngleRad;
    out.pointerWorldX = this.pointerWorldX;
    out.pointerWorldY = this.pointerWorldY;

    out.weaponSlotPressed = this.weaponSlotQueued;
    this.weaponSlotQueued = 0;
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
