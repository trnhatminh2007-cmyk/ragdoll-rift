export function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

export function normalizeAngle(angleRad: number): number {
  return Math.atan2(Math.sin(angleRad), Math.cos(angleRad));
}

/**
 * Week 6 mobile touch: if the drag aim is within `maxAssistRad` of the nearest
 * enemy, snap onto it so touch swings stay usable without pixel-perfect aim.
 */
export function applyAimAssist(
  aimAngleRad: number,
  targetAngleRad: number,
  maxAssistRad: number,
): number {
  const diff = normalizeAngle(targetAngleRad - aimAngleRad);
  return Math.abs(diff) <= maxAssistRad ? targetAngleRad : aimAngleRad;
}
