import type { KeyBindings } from '../config/settings';
import { formatKeyCodeLabel } from './icons';

/**
 * Pure ASCII legend builders for the in-game controls hint.
 *
 * Kept free of DOM/Pixi so it can be unit-tested, and driven by the live
 * `KeyBindings` so a remap (e.g. `p1MoveLeft: 'KeyZ'`) is reflected in the HUD
 * on the very next frame instead of showing the stale default layout.
 */

/** Gap between the P1 and P2 halves in the compact (narrow viewport) hint. */
const SHORT_JOIN = '  |  ';

/** Gap between the P1 and P2 halves in the full (wide viewport) hint. */
const FULL_JOIN = '   |   ';

/** Space between two legend entries. */
const ITEM_GAP = '  ';

function label(code: string): string {
  return formatKeyCodeLabel(code);
}

/**
 * `A/D` style pair used for move and weapon-swap bindings. Plain numpad digits
 * share their prefix (`Num4/6`) so the compact hint keeps fitting narrow HUDs.
 */
function pair(prevCode: string, nextCode: string): string {
  const prevDigit = /^Numpad([0-9])$/.exec(prevCode);
  const nextDigit = /^Numpad([0-9])$/.exec(nextCode);
  if (prevDigit !== null && nextDigit !== null) {
    return `Num${prevDigit[1]}/${nextDigit[1]}`;
  }
  return `${label(prevCode)}/${label(nextCode)}`;
}

/**
 * P2 movement stays terse as `Arrows` while both bindings are arrow keys,
 * otherwise it falls back to the explicit `Left/Right` pair.
 */
function p2MoveLabel(bindings: KeyBindings): string {
  const left = bindings.p2MoveLeft;
  const right = bindings.p2MoveRight;
  if (left.startsWith('Arrow') && right.startsWith('Arrow')) {
    return 'Arrows';
  }
  return pair(left, right);
}

/**
 * Compacts a sequential numpad cluster into `Num1/2/3` so the compact hint
 * still fits under ~900 px viewports. Returns null when the three bindings are
 * not plain numpad digits, in which case the caller lists them separately.
 */
function compactNumpadTrio(
  attackCode: string,
  skillCode: string,
  ultimateCode: string,
): string | null {
  const codes = [attackCode, skillCode, ultimateCode];
  const digits: string[] = [];
  for (const code of codes) {
    const match = /^Numpad([0-9])$/.exec(code);
    if (match === null) {
      return null;
    }
    digits.push(match[1]);
  }
  return `Num${digits.join('/')}`;
}

/** `P1: Z/D W F/Space G H Q/E` (short) or the spelled-out variant (full). */
export function formatP1Legend(bindings: KeyBindings, short: boolean): string {
  const move = pair(bindings.p1MoveLeft, bindings.p1MoveRight);
  const jump = label(bindings.p1Jump);
  const attack = `${label(bindings.p1Attack)}/Space`;
  const skill = label(bindings.p1Skill);
  const ultimate = label(bindings.p1Ultimate);
  const weapon = pair(bindings.p1WeaponPrev, bindings.p1WeaponNext);

  if (short) {
    return `P1: ${[move, jump, attack, skill, ultimate, weapon].join(' ')}`;
  }
  return (
    'P1: ' +
    [
      `${move} move`,
      `${jump} jump`,
      `${attack} attack`,
      `${skill} skill`,
      `${ultimate} ult`,
      `${weapon} weapon`,
    ].join(ITEM_GAP)
  );
}

/** `P2: Arrows Up Num1/2/3 Num4/6` (short) or the spelled-out variant (full). */
export function formatP2Legend(bindings: KeyBindings, short: boolean): string {
  const move = p2MoveLabel(bindings);
  const jump = label(bindings.p2Jump);
  const attack = label(bindings.p2Attack);
  const skill = label(bindings.p2Skill);
  const ultimate = label(bindings.p2Ultimate);
  const weapon = pair(bindings.p2WeaponPrev, bindings.p2WeaponNext);

  if (short) {
    const trio = compactNumpadTrio(
      bindings.p2Attack,
      bindings.p2Skill,
      bindings.p2Ultimate,
    );
    const actions = trio ?? [attack, skill, ultimate].join(' ');
    return `P2: ${[move, jump, actions, weapon].join(' ')}`;
  }
  return (
    'P2: ' +
    [
      `${move} move`,
      `${jump} jump`,
      `${attack} attack`,
      `${skill} skill`,
      `${ultimate} ult`,
      `${weapon} weapon`,
    ].join(ITEM_GAP)
  );
}

/**
 * Full bottom-of-HUD hint for the current bindings.
 * `short` is used under 900 px viewport width, mirroring the old
 * `CONTROLS_HINT_PVP_SHORT` / `CONTROLS_HINT_PVP` split.
 */
export function formatControlsHint(
  bindings: KeyBindings,
  short: boolean,
): string {
  return (
    formatP1Legend(bindings, short) +
    (short ? SHORT_JOIN : FULL_JOIN) +
    formatP2Legend(bindings, short)
  );
}
