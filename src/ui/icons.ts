import { getWeaponSpritePath } from '../config/assetPaths';
import type { WeaponId, WeaponSkillId, WeaponUltimateId } from '../config/weapons';

const SVG_NS = 'http://www.w3.org/2000/svg';

export type UiIconKind =
  | 'damage'
  | 'speed'
  | 'knockback'
  | 'range'
  | 'cooldown'
  | 'lock'
  | 'play_ad'
  | 'check'
  | 'audio_on'
  | 'audio_off'
  | 'pause'
  | 'local_2p'
  | 'online'
  | 'armory'
  | 'settings'
  | 'bot'
  | 'training';

const WEAPON_DEFAULT_COLORS: Record<WeaponId, string> = {
  knight_sword: '#ffd54f',
  war_hammer: '#ffab40',
  long_spear: '#80deea',
  frying_pan: '#cfd8dc',
  laser_sword: '#b388ff',
  grenade_launcher: '#ffb300',
  shadow_scythe: '#b388ff',
  rocket_gauntlet: '#ff7043',
  tesla_staff: '#ffee58',
  storm_chakram: '#26e0c8',
  frost_scepter: '#81d4fa',
  gravity_railgun: '#9c6ade',
};

const SKILL_DEFAULT_COLORS: Record<WeaponSkillId, string> = {
  parry_dash: '#00e5ff',
  seismic_slam: '#ffab40',
  piercing_lunge: '#80deea',
  mega_bonk: '#ffd54f',
  plasma_wave: '#b388ff',
  cluster_burst: '#ff8a65',
  soul_reap: '#b388ff',
  rocket_uppercut: '#ff7043',
  arc_tether: '#ffee58',
  ricochet_toss: '#26e0c8',
  glacial_wall: '#81d4fa',
  gravity_well: '#9c6ade',
};

const ULTIMATE_DEFAULT_COLORS: Record<WeaponUltimateId, string> = {
  blade_storm: '#80ffff',
  meteor_smash: '#ff9800',
  rift_impaler: '#00e5ff',
  chefs_wrath: '#ffd54f',
  hyper_beam: '#d1c4e9',
  nuke_barrage: '#ffab40',
  death_spiral: '#b388ff',
  giga_piledriver: '#ff7043',
  thunder_cage: '#fff176',
  blade_vortex: '#26e0c8',
  blizzard_nova: '#a5e7ff',
  orbital_strike: '#ea80fc',
};

function svgEl(tag: string, attrs?: Record<string, string>): SVGElement {
  const el =
    typeof document.createElementNS === 'function'
      ? (document.createElementNS(SVG_NS, tag) as SVGElement)
      : (document.createElement(tag) as unknown as SVGElement);
  if (attrs !== undefined) {
    for (const [k, v] of Object.entries(attrs)) {
      el.setAttribute(k, v);
    }
  }
  return el;
}

function createSvgRoot(size: number, color: string, viewBox = '0 0 24 24'): SVGElement {
  const root = svgEl('svg', {
    width: String(size),
    height: String(size),
    viewBox,
    fill: 'none',
    'aria-hidden': 'true',
    focusable: 'false',
  });
  root.style.display = 'block';
  root.style.flexShrink = '0';
  root.style.color = color;
  return root;
}

/**
 * Formats a KeyboardEvent.code into a crisp keycap label.
 * Matches `RShift` across Lobby, HUD, and SettingsModal. Numpad labels stay
 * terse so the HUD keycap pills (textWidth + 8px) never overflow.
 */
export function formatKeyCodeLabel(code: string): string {
  if (code === 'Space') return 'Space';
  if (code === 'Enter') return 'Enter';
  if (code === 'Comma') return ',';
  if (code === 'Period') return '.';
  if (code === 'Slash') return '/';
  if (code === 'Backslash') return '\\';
  if (code === 'BracketLeft') return '[';
  if (code === 'BracketRight') return ']';
  if (code === 'Semicolon') return ';';
  if (code === 'Quote') return "'";
  if (code === 'ShiftRight') return 'RShift';
  if (code === 'ShiftLeft') return 'LShift';
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  // Explicit numpad names first, so they win over the generic `Num<digit>`
  // fallback used for Numpad0..Numpad9.
  if (code === 'NumpadEnter') return 'NumEnt';
  if (code === 'NumpadDecimal') return 'Num.';
  if (code === 'NumpadAdd') return 'Num+';
  if (code === 'NumpadSubtract') return 'Num-';
  if (code === 'NumpadMultiply') return 'Num*';
  if (code === 'NumpadDivide') return 'Num/';
  if (code.startsWith('Numpad')) return `Num${code.slice(6)}`;
  if (code.startsWith('Arrow')) return code.slice(5);
  return code;
}

/** Crisp dark keycap pill (`<kbd>`). */
export function createKeycapEl(label: string, color?: string): HTMLElement {
  const kbd = document.createElement('kbd');
  kbd.className = 'arcade-kbd';
  kbd.textContent = label;
  if (color !== undefined) {
    kbd.style.borderColor = `${color}88`;
    kbd.style.color = color;
  }
  return kbd;
}

/** Relative path to the actual in-game weapon sprite PNG held by fighters. */
export function getWeaponSpriteUrl(id: WeaponId): string {
  return getWeaponSpritePath(id);
}

/**
 * Renders the actual in-game weapon PNG sprite used by fighters in the arena.
 * Preserves `data-weapon-icon` and `width`/`height` attributes for UI & tests.
 */
export function createWeaponSpriteImg(
  id: WeaponId,
  size: number,
  locked = false,
  displayWidthPx?: number,
  tiltDeg = -8,
): HTMLImageElement {
  const img = document.createElement('img');
  img.setAttribute('src', getWeaponSpriteUrl(id));
  img.setAttribute('alt', '');
  img.setAttribute('width', String(size));
  img.setAttribute('height', String(size));
  img.setAttribute('data-weapon-icon', id);
  img.setAttribute('aria-hidden', 'true');
  img.draggable = false;
  const cssW = displayWidthPx ?? Math.round(size * 1.65);
  img.style.cssText = [
    `width:${cssW}px`,
    `max-width:92%`,
    `height:${size}px`,
    'object-fit:contain',
    'display:block',
    'flex-shrink:0',
    'pointer-events:none',
    'user-select:none',
    tiltDeg !== 0 ? `transform:rotate(${tiltDeg}deg)` : '',
    locked
      ? 'filter:grayscale(0.85) brightness(0.62)'
      : 'filter:drop-shadow(0 3px 8px rgba(0,0,0,0.7))',
  ]
    .filter(Boolean)
    .join(';');
  return img;
}

/** Six recognizable weapon silhouettes built with XSS-safe SVG primitives. */
export function createWeaponIconSvg(
  id: WeaponId,
  size: number,
  color?: string,
): SVGElement {
  const stroke = color ?? WEAPON_DEFAULT_COLORS[id];
  const root = createSvgRoot(size, stroke);
  root.setAttribute('data-weapon-icon', id);

  switch (id) {
    case 'knight_sword': {
      // Winged crossguard broadsword angled 45 deg
      root.appendChild(
        svgEl('polygon', {
          points: '20,4 16.5,4.6 8.2,12.9 11.1,15.8 19.4,7.5',
          fill: stroke,
          'fill-opacity': '0.24',
          stroke,
          'stroke-width': '1.8',
          'stroke-linejoin': 'round',
        }),
      );
      root.appendChild(
        svgEl('line', {
          x1: '10.6',
          y1: '13.4',
          x2: '17.6',
          y2: '6.4',
          stroke: '#ffffff',
          'stroke-width': '1.3',
          'stroke-linecap': 'round',
        }),
      );
      // Winged crossguard
      root.appendChild(
        svgEl('path', {
          d: 'M6.2 11.4 L12.6 17.8 M6.2 11.4 L4.8 10.2 M12.6 17.8 L13.8 19.2',
          stroke,
          'stroke-width': '2.3',
          'stroke-linecap': 'round',
        }),
      );
      // Grip + pommel
      root.appendChild(
        svgEl('line', {
          x1: '8.7',
          y1: '15.3',
          x2: '5.1',
          y2: '18.9',
          stroke,
          'stroke-width': '2.2',
          'stroke-linecap': 'round',
        }),
      );
      root.appendChild(
        svgEl('circle', {
          cx: '4.4',
          cy: '19.6',
          r: '1.5',
          fill: stroke,
        }),
      );
      break;
    }
    case 'war_hammer': {
      // Long angled haft
      root.appendChild(
        svgEl('line', {
          x1: '4.2',
          y1: '19.8',
          x2: '15.5',
          y2: '8.5',
          stroke,
          'stroke-width': '2.4',
          'stroke-linecap': 'round',
        }),
      );
      // Heavy double-headed mallet block
      root.appendChild(
        svgEl('polygon', {
          points: '9.8,5.2 13.8,2.8 21.2,10.2 18.8,14.2 16.4,13.6 10.4,7.6',
          fill: stroke,
          'fill-opacity': '0.32',
          stroke,
          'stroke-width': '1.9',
          'stroke-linejoin': 'round',
        }),
      );
      // Impact face plates
      root.appendChild(
        svgEl('line', {
          x1: '11.4',
          y1: '4.2',
          x2: '19.8',
          y2: '12.6',
          stroke: '#ffe0b2',
          'stroke-width': '1.2',
        }),
      );
      root.appendChild(
        svgEl('circle', {
          cx: '15.6',
          cy: '8.4',
          r: '1.4',
          fill: '#ffe0b2',
        }),
      );
      break;
    }
    case 'long_spear': {
      // Long diagonal shaft
      root.appendChild(
        svgEl('line', {
          x1: '3.2',
          y1: '20.8',
          x2: '15.6',
          y2: '8.4',
          stroke,
          'stroke-width': '2.1',
          'stroke-linecap': 'round',
        }),
      );
      // Collar ring
      root.appendChild(
        svgEl('line', {
          x1: '13.4',
          y1: '7.4',
          x2: '16.6',
          y2: '10.6',
          stroke: '#ffffff',
          'stroke-width': '2.2',
          'stroke-linecap': 'round',
        }),
      );
      // Barbed lance head
      root.appendChild(
        svgEl('polygon', {
          points: '21.2,2.8 14.0,6.8 15.6,8.4 17.2,10.0',
          fill: stroke,
          'fill-opacity': '0.35',
          stroke: '#ffffff',
          'stroke-width': '1.7',
          'stroke-linejoin': 'round',
        }),
      );
      break;
    }
    case 'frying_pan': {
      // Skillet bowl
      root.appendChild(
        svgEl('circle', {
          cx: '14.5',
          cy: '9.5',
          r: '6.2',
          fill: stroke,
          'fill-opacity': '0.28',
          stroke,
          'stroke-width': '2',
        }),
      );
      // Inner pan rim + glint
      root.appendChild(
        svgEl('circle', {
          cx: '14.5',
          cy: '9.5',
          r: '3.9',
          stroke: '#ff8a65',
          'stroke-width': '1.2',
          'stroke-opacity': '0.85',
        }),
      );
      root.appendChild(
        svgEl('path', {
          d: 'M12.2 7.2 A3.2 3.2 0 0 1 16.5 6.8',
          stroke: '#ffffff',
          'stroke-width': '1.3',
          'stroke-linecap': 'round',
        }),
      );
      // Handle + hanging loop
      root.appendChild(
        svgEl('line', {
          x1: '9.8',
          y1: '14.2',
          x2: '4.0',
          y2: '20.0',
          stroke,
          'stroke-width': '2.8',
          'stroke-linecap': 'round',
        }),
      );
      root.appendChild(
        svgEl('circle', {
          cx: '4.4',
          cy: '19.6',
          r: '0.9',
          fill: '#0f141e',
        }),
      );
      break;
    }
    case 'laser_sword': {
      // Outer plasma glow blade
      root.appendChild(
        svgEl('line', {
          x1: '9.4',
          y1: '14.6',
          x2: '20.2',
          y2: '3.8',
          stroke,
          'stroke-width': '4.2',
          'stroke-linecap': 'round',
          'stroke-opacity': '0.45',
        }),
      );
      // White hot core beam
      root.appendChild(
        svgEl('line', {
          x1: '9.4',
          y1: '14.6',
          x2: '20.2',
          y2: '3.8',
          stroke: '#ffffff',
          'stroke-width': '1.8',
          'stroke-linecap': 'round',
        }),
      );
      // Emitter guard
      root.appendChild(
        svgEl('line', {
          x1: '7.4',
          y1: '12.6',
          x2: '11.4',
          y2: '16.6',
          stroke: '#e1bee7',
          'stroke-width': '2.3',
          'stroke-linecap': 'round',
        }),
      );
      // Metallic hilt
      root.appendChild(
        svgEl('line', {
          x1: '8.8',
          y1: '15.2',
          x2: '4.4',
          y2: '19.6',
          stroke: '#cfd8dc',
          'stroke-width': '2.8',
          'stroke-linecap': 'round',
        }),
      );
      break;
    }
    case 'grenade_launcher': {
      // Thick barrel
      root.appendChild(
        svgEl('rect', {
          x: '11',
          y: '7',
          width: '10',
          height: '4.4',
          rx: '1.2',
          fill: stroke,
          'fill-opacity': '0.28',
          stroke,
          'stroke-width': '1.8',
        }),
      );
      // Revolving drum cylinder
      root.appendChild(
        svgEl('circle', {
          cx: '10',
          cy: '11.2',
          r: '4.2',
          fill: stroke,
          'fill-opacity': '0.3',
          stroke,
          'stroke-width': '1.8',
        }),
      );
      root.appendChild(
        svgEl('circle', {
          cx: '10',
          cy: '11.2',
          r: '1.3',
          fill: '#ffb300',
        }),
      );
      // Stock + grip
      root.appendChild(
        svgEl('path', {
          d: 'M6 12 L3 14.5 L3 18 L6.2 15.6 M12.2 15 L11.2 19.5',
          stroke,
          'stroke-width': '2.2',
          'stroke-linecap': 'round',
          'stroke-linejoin': 'round',
        }),
      );
      break;
    }
    case 'shadow_scythe': {
      root.appendChild(
        svgEl('path', {
          d: 'M19.5 4.5 A9 9 0 0 0 4 13',
          stroke,
          'stroke-width': '2.6',
          'stroke-linecap': 'round',
          fill: 'none',
        }),
      );
      root.appendChild(
        svgEl('path', {
          d: 'M12 11 L5 20.5',
          stroke: '#ffffff',
          'stroke-width': '2',
          'stroke-linecap': 'round',
        }),
      );
      break;
    }
    case 'rocket_gauntlet': {
      root.appendChild(
        svgEl('rect', {
          x: '8',
          y: '7',
          width: '9',
          height: '9',
          rx: '2.6',
          fill: stroke,
          'fill-opacity': '0.3',
          stroke,
          'stroke-width': '2',
        }),
      );
      root.appendChild(
        svgEl('path', {
          d: 'M10.5 10.5 H15 M10.5 13 H14.5 M6 19 L9 16 L12 19',
          stroke: '#ffffff',
          'stroke-width': '1.6',
          'stroke-linecap': 'round',
        }),
      );
      break;
    }
    case 'tesla_staff': {
      root.appendChild(
        svgEl('path', {
          d: 'M5 20 L19 4 M15.5 3 L11.5 9 L15.5 12 L11.5 18',
          stroke,
          'stroke-width': '1.9',
          'stroke-linecap': 'round',
          'stroke-linejoin': 'round',
        }),
      );
      break;
    }
    case 'storm_chakram': {
      root.appendChild(
        svgEl('circle', {
          cx: '12',
          cy: '12',
          r: '7.6',
          stroke,
          'stroke-width': '2',
          fill: 'none',
        }),
      );
      root.appendChild(
        svgEl('path', {
          d: 'M12 3 V7 M12 17 V21 M3 12 H7 M17 12 H21',
          stroke: '#ffffff',
          'stroke-width': '1.8',
          'stroke-linecap': 'round',
        }),
      );
      break;
    }
    case 'frost_scepter': {
      root.appendChild(
        svgEl('path', {
          d: 'M12 3 V21 M4 7.5 L20 16.5 M20 7.5 L4 16.5',
          stroke,
          'stroke-width': '1.9',
          'stroke-linecap': 'round',
        }),
      );
      root.appendChild(
        svgEl('circle', { cx: '12', cy: '12', r: '2', fill: '#ffffff' }),
      );
      break;
    }
    case 'gravity_railgun': {
      root.appendChild(
        svgEl('rect', {
          x: '4',
          y: '9',
          width: '15',
          height: '4',
          rx: '1',
          fill: stroke,
          'fill-opacity': '0.3',
          stroke,
          'stroke-width': '1.8',
        }),
      );
      root.appendChild(
        svgEl('path', {
          d: 'M19 11 H22 M7 15.5 V19 M12 15.5 V19',
          stroke: '#ea80fc',
          'stroke-width': '1.8',
          'stroke-linecap': 'round',
        }),
      );
      break;
    }
  }
  return root;
}

/** Six distinct normal skill icons. */
export function createSkillIconSvg(
  skillId: WeaponSkillId,
  size: number,
  color?: string,
): SVGElement {
  const stroke = color ?? SKILL_DEFAULT_COLORS[skillId];
  const root = createSvgRoot(size, stroke);
  root.setAttribute('data-skill-icon', skillId);

  switch (skillId) {
    case 'parry_dash': {
      // Curved shield arc + forward dash chevrons
      root.appendChild(
        svgEl('path', {
          d: 'M13.5 4.2 C18.2 6.8 18.2 17.2 13.5 19.8',
          stroke: '#ffffff',
          'stroke-width': '2.4',
          'stroke-linecap': 'round',
        }),
      );
      root.appendChild(
        svgEl('path', {
          d: 'M4 8.5 L8.5 12 L4 15.5 M8.5 8.5 L13 12 L8.5 15.5',
          stroke,
          'stroke-width': '2',
          'stroke-linecap': 'round',
          'stroke-linejoin': 'round',
        }),
      );
      break;
    }
    case 'seismic_slam': {
      // Downward impact arrow + radial floor shockwave arcs
      root.appendChild(
        svgEl('path', {
          d: 'M12 3.5 L12 13.5 M8.5 10 L12 13.8 L15.5 10',
          stroke: '#ffffff',
          'stroke-width': '2.2',
          'stroke-linecap': 'round',
          'stroke-linejoin': 'round',
        }),
      );
      root.appendChild(
        svgEl('path', {
          d: 'M4.5 18.5 Q12 14.5 19.5 18.5 M7 21 Q12 18.2 17 21',
          stroke,
          'stroke-width': '2',
          'stroke-linecap': 'round',
        }),
      );
      break;
    }
    case 'piercing_lunge': {
      // Spear thrust piercing through a broken shield ring
      root.appendChild(
        svgEl('path', {
          d: 'M14 5.5 A6.5 6.5 0 0 1 18.2 10.5 M18.2 13.5 A6.5 6.5 0 0 1 14 18.5',
          stroke: '#ff8a65',
          'stroke-width': '2',
          'stroke-linecap': 'round',
        }),
      );
      root.appendChild(
        svgEl('path', {
          d: 'M3 12 L19.5 12 M15.5 8.5 L20.5 12 L15.5 15.5',
          stroke,
          'stroke-width': '2.2',
          'stroke-linecap': 'round',
          'stroke-linejoin': 'round',
        }),
      );
      break;
    }
    case 'mega_bonk': {
      // Star impact + dizzy halo ring
      root.appendChild(
        svgEl('polygon', {
          points: '12,3 14.2,8.4 20,9 15.5,12.8 16.8,18.5 12,15.3 7.2,18.5 8.5,12.8 4,9 9.8,8.4',
          fill: stroke,
          'fill-opacity': '0.28',
          stroke,
          'stroke-width': '1.8',
          'stroke-linejoin': 'round',
        }),
      );
      root.appendChild(
        svgEl('ellipse', {
          cx: '12',
          cy: '20.2',
          rx: '5.5',
          ry: '1.6',
          stroke: '#ffffff',
          'stroke-width': '1.5',
        }),
      );
      break;
    }
    case 'plasma_wave': {
      // Triple crescent energy waves sweeping forward
      root.appendChild(
        svgEl('path', {
          d: 'M5.5 6.5 Q10.5 12 5.5 17.5',
          stroke,
          'stroke-width': '2',
          'stroke-linecap': 'round',
        }),
      );
      root.appendChild(
        svgEl('path', {
          d: 'M10.5 4.8 Q16.5 12 10.5 19.2',
          stroke,
          'stroke-width': '2.2',
          'stroke-linecap': 'round',
        }),
      );
      root.appendChild(
        svgEl('path', {
          d: 'M15.8 3.5 Q22.2 12 15.8 20.5',
          stroke: '#ffffff',
          'stroke-width': '2.2',
          'stroke-linecap': 'round',
        }),
      );
      break;
    }
    case 'cluster_burst': {
      // Three mini-grenades arcing outward
      root.appendChild(
        svgEl('path', {
          d: 'M6 18 Q9 11 12 6 M6 18 Q12 13 18.5 11.5 M6 18 Q12 17 17.5 18.5',
          stroke,
          'stroke-width': '1.5',
          'stroke-dasharray': '2 2',
        }),
      );
      root.appendChild(svgEl('circle', { cx: '12', cy: '5.5', r: '2.3', fill: stroke, stroke: '#ffffff', 'stroke-width': '1.2' }));
      root.appendChild(svgEl('circle', { cx: '18.5', cy: '11.5', r: '2.3', fill: stroke, stroke: '#ffffff', 'stroke-width': '1.2' }));
      root.appendChild(svgEl('circle', { cx: '17.5', cy: '18.5', r: '2.3', fill: stroke, stroke: '#ffffff', 'stroke-width': '1.2' }));
      break;
    }
    case 'soul_reap': {
      root.appendChild(
        svgEl('path', {
          d: 'M20 5 A9 9 0 0 0 8 17.5',
          stroke,
          'stroke-width': '2.4',
          'stroke-linecap': 'round',
          fill: 'none',
        }),
      );
      root.appendChild(
        svgEl('path', {
          d: 'M4 12 H11 M8 9 L11 12 L8 15',
          stroke: '#ffffff',
          'stroke-width': '1.9',
          'stroke-linecap': 'round',
          'stroke-linejoin': 'round',
        }),
      );
      break;
    }
    case 'rocket_uppercut': {
      root.appendChild(
        svgEl('path', {
          d: 'M12 20 V5 M7 10 L12 4 L17 10',
          stroke,
          'stroke-width': '2.2',
          'stroke-linecap': 'round',
          'stroke-linejoin': 'round',
        }),
      );
      root.appendChild(
        svgEl('circle', { cx: '12', cy: '19', r: '2.4', fill: '#ffd54f' }),
      );
      break;
    }
    case 'arc_tether': {
      root.appendChild(
        svgEl('path', {
          d: 'M4 5 L10 11 L7 13 L14 19 L20 12',
          stroke,
          'stroke-width': '2',
          'stroke-linecap': 'round',
          'stroke-linejoin': 'round',
        }),
      );
      root.appendChild(svgEl('circle', { cx: '4', cy: '5', r: '2', fill: '#ffffff' }));
      root.appendChild(svgEl('circle', { cx: '20', cy: '12', r: '2', fill: '#ffffff' }));
      break;
    }
    case 'ricochet_toss': {
      root.appendChild(
        svgEl('path', {
          d: 'M3 18 L9 8 L15 18 L21 7',
          stroke,
          'stroke-width': '1.7',
          'stroke-linecap': 'round',
          'stroke-linejoin': 'round',
          'stroke-dasharray': '3 2',
        }),
      );
      root.appendChild(
        svgEl('circle', { cx: '10', cy: '7', r: '3.4', stroke: '#ffffff', 'stroke-width': '1.8', fill: 'none' }),
      );
      break;
    }
    case 'glacial_wall': {
      root.appendChild(
        svgEl('path', {
          d: 'M4 20 V9 L7 4 L10 9 V20 M14 20 V11 L17 6 L20 11 V20',
          stroke,
          'stroke-width': '1.8',
          'stroke-linecap': 'round',
          'stroke-linejoin': 'round',
        }),
      );
      break;
    }
    case 'gravity_well': {
      root.appendChild(
        svgEl('circle', { cx: '12', cy: '12', r: '8.5', stroke, 'stroke-width': '1.6', fill: 'none', 'stroke-opacity': '0.6' }),
      );
      root.appendChild(
        svgEl('path', {
          d: 'M12 6.8 A5.2 5.2 0 1 1 6.8 12',
          stroke,
          'stroke-width': '2.1',
          'stroke-linecap': 'round',
          fill: 'none',
        }),
      );
      root.appendChild(svgEl('circle', { cx: '12', cy: '12', r: '2.3', fill: '#ffffff' }));
      break;
    }
  }
  return root;
}

/** Six distinct ultimate icons. */
export function createUltimateIconSvg(
  ultId: WeaponUltimateId,
  size: number,
  color?: string,
): SVGElement {
  const stroke = color ?? ULTIMATE_DEFAULT_COLORS[ultId];
  const root = createSvgRoot(size, stroke);
  root.setAttribute('data-ultimate-icon', ultId);

  switch (ultId) {
    case 'blade_storm': {
      // Crossed whirlwind slashes inside a storm vortex ring
      root.appendChild(
        svgEl('circle', {
          cx: '12',
          cy: '12',
          r: '8.5',
          stroke,
          'stroke-width': '1.8',
          'stroke-dasharray': '6 3',
        }),
      );
      root.appendChild(
        svgEl('path', {
          d: 'M5.5 6.5 L18.5 17.5 M18.5 6.5 L5.5 17.5 M12 4 L12 20',
          stroke: '#ffffff',
          'stroke-width': '2',
          'stroke-linecap': 'round',
        }),
      );
      break;
    }
    case 'meteor_smash': {
      // Blazing meteor + ground crater shock ring
      root.appendChild(
        svgEl('path', {
          d: 'M18.5 3.5 L13.5 8.5 M15.5 3 L11.5 7 M20 7 L15 12',
          stroke: '#ffe0b2',
          'stroke-width': '1.8',
          'stroke-linecap': 'round',
        }),
      );
      root.appendChild(
        svgEl('circle', {
          cx: '11.5',
          cy: '12',
          r: '4.4',
          fill: stroke,
          'fill-opacity': '0.4',
          stroke,
          'stroke-width': '2',
        }),
      );
      root.appendChild(
        svgEl('ellipse', {
          cx: '12',
          cy: '19.5',
          rx: '8.5',
          ry: '2.2',
          stroke: '#ffffff',
          'stroke-width': '1.8',
        }),
      );
      break;
    }
    case 'rift_impaler': {
      // Rift diamond tear + piercing spear beam
      root.appendChild(
        svgEl('polygon', {
          points: '12,3 17,12 12,21 7,12',
          fill: stroke,
          'fill-opacity': '0.22',
          stroke,
          'stroke-width': '1.8',
          'stroke-linejoin': 'round',
        }),
      );
      root.appendChild(
        svgEl('path', {
          d: 'M2.5 12 L21.5 12 M16.5 7.5 L21.5 12 L16.5 16.5',
          stroke: '#ffffff',
          'stroke-width': '2.2',
          'stroke-linecap': 'round',
          'stroke-linejoin': 'round',
        }),
      );
      break;
    }
    case 'chefs_wrath': {
      // 360 spinning pan + star crown
      root.appendChild(
        svgEl('circle', {
          cx: '12',
          cy: '12',
          r: '8.8',
          stroke,
          'stroke-width': '1.8',
          'stroke-dasharray': '5 3',
        }),
      );
      root.appendChild(
        svgEl('circle', {
          cx: '12',
          cy: '12',
          r: '4.2',
          fill: stroke,
          'fill-opacity': '0.32',
          stroke: '#ffffff',
          'stroke-width': '1.8',
        }),
      );
      root.appendChild(
        svgEl('path', {
          d: 'M15 9 L19.5 4.5 M12 2.5 L12 4.5 M12 19.5 L12 21.5 M2.5 12 L4.5 12',
          stroke: '#ff8a65',
          'stroke-width': '2',
          'stroke-linecap': 'round',
        }),
      );
      break;
    }
    case 'hyper_beam': {
      // Emitter lens + full-width beam blast
      root.appendChild(
        svgEl('circle', {
          cx: '5.5',
          cy: '12',
          r: '3.2',
          fill: stroke,
          stroke: '#ffffff',
          'stroke-width': '1.8',
        }),
      );
      root.appendChild(
        svgEl('rect', {
          x: '8',
          y: '7.8',
          width: '13.5',
          height: '8.4',
          rx: '2',
          fill: stroke,
          'fill-opacity': '0.38',
          stroke,
          'stroke-width': '1.6',
        }),
      );
      root.appendChild(
        svgEl('line', {
          x1: '7',
          y1: '12',
          x2: '21.5',
          y2: '12',
          stroke: '#ffffff',
          'stroke-width': '2.4',
          'stroke-linecap': 'round',
        }),
      );
      break;
    }
    case 'nuke_barrage': {
      // Explosion crown + 5 warhead dots
      root.appendChild(
        svgEl('polygon', {
          points: '4,19 6.5,12.5 9.5,15.5 12,10 14.5,15.5 17.5,12.5 20,19',
          fill: stroke,
          'fill-opacity': '0.35',
          stroke,
          'stroke-width': '1.8',
          'stroke-linejoin': 'round',
        }),
      );
      root.appendChild(svgEl('circle', { cx: '6', cy: '7.5', r: '1.6', fill: '#ffffff' }));
      root.appendChild(svgEl('circle', { cx: '12', cy: '5', r: '1.8', fill: '#ffffff' }));
      root.appendChild(svgEl('circle', { cx: '18', cy: '7.5', r: '1.6', fill: '#ffffff' }));
      root.appendChild(svgEl('circle', { cx: '9', cy: '9.5', r: '1.4', fill: stroke }));
      root.appendChild(svgEl('circle', { cx: '15', cy: '9.5', r: '1.4', fill: stroke }));
      break;
    }
    case 'death_spiral': {
      root.appendChild(
        svgEl('path', {
          d: 'M12 3.5 A8.5 8.5 0 1 1 4.5 16.5',
          stroke,
          'stroke-width': '2.2',
          'stroke-linecap': 'round',
          fill: 'none',
        }),
      );
      root.appendChild(
        svgEl('path', {
          d: 'M12 7 A5 5 0 1 0 17 12',
          stroke: '#ffffff',
          'stroke-width': '1.9',
          'stroke-linecap': 'round',
          fill: 'none',
        }),
      );
      root.appendChild(svgEl('circle', { cx: '12', cy: '12', r: '1.7', fill: stroke }));
      break;
    }
    case 'giga_piledriver': {
      root.appendChild(
        svgEl('path', {
          d: 'M12 3 V17 M7 12 L12 18 L17 12',
          stroke,
          'stroke-width': '2.4',
          'stroke-linecap': 'round',
          'stroke-linejoin': 'round',
        }),
      );
      root.appendChild(
        svgEl('ellipse', { cx: '12', cy: '20', rx: '7.5', ry: '1.9', stroke: '#ffffff', 'stroke-width': '1.6', fill: 'none' }),
      );
      break;
    }
    case 'thunder_cage': {
      root.appendChild(
        svgEl('path', {
          d: 'M5 3 L9 11 L6 12 L10 21 M19 3 L15 11 L18 12 L14 21',
          stroke,
          'stroke-width': '2',
          'stroke-linecap': 'round',
          'stroke-linejoin': 'round',
        }),
      );
      root.appendChild(
        svgEl('path', { d: 'M4 8 H20', stroke: '#ffffff', 'stroke-width': '1.3', 'stroke-opacity': '0.8' }),
      );
      break;
    }
    case 'blade_vortex': {
      root.appendChild(
        svgEl('circle', { cx: '12', cy: '12', r: '8.4', stroke, 'stroke-width': '1.6', 'stroke-opacity': '0.6', fill: 'none' }),
      );
      root.appendChild(svgEl('circle', { cx: '12', cy: '5', r: '2.5', stroke, 'stroke-width': '1.8', fill: 'none' }));
      root.appendChild(svgEl('circle', { cx: '6', cy: '17', r: '2.5', stroke, 'stroke-width': '1.8', fill: 'none' }));
      root.appendChild(svgEl('circle', { cx: '18', cy: '17', r: '2.5', stroke, 'stroke-width': '1.8', fill: 'none' }));
      root.appendChild(svgEl('circle', { cx: '12', cy: '12', r: '1.5', fill: '#ffffff' }));
      break;
    }
    case 'blizzard_nova': {
      root.appendChild(
        svgEl('path', {
          d: 'M12 3 V21 M4 7.5 L20 16.5 M20 7.5 L4 16.5',
          stroke: '#ffffff',
          'stroke-width': '1.8',
          'stroke-linecap': 'round',
        }),
      );
      root.appendChild(
        svgEl('circle', { cx: '12', cy: '12', r: '8.5', stroke, 'stroke-width': '1.6', 'stroke-opacity': '0.7', fill: 'none' }),
      );
      break;
    }
    case 'orbital_strike': {
      root.appendChild(
        svgEl('rect', { x: '11', y: '3', width: '2', height: '12', rx: '1', fill: stroke, 'fill-opacity': '0.7' }),
      );
      root.appendChild(
        svgEl('circle', { cx: '12', cy: '18', r: '4.2', stroke: '#ffffff', 'stroke-width': '1.8', fill: 'none' }),
      );
      root.appendChild(svgEl('circle', { cx: '12', cy: '18', r: '1.4', fill: stroke }));
      break;
    }
  }
  return root;
}

/** Stat, status, audio, pause, and lobby action icons. */
export function createUiIconSvg(
  kind: UiIconKind,
  size: number,
  color = 'currentColor',
): SVGElement {
  const root = createSvgRoot(size, color);
  root.setAttribute('data-ui-icon', kind);

  switch (kind) {
    case 'damage':
      root.appendChild(
        svgEl('path', {
          d: 'M13 2 L4.5 13.5 L11.5 13.5 L10.5 22 L19.5 10.5 L12.5 10.5 Z',
          fill: color,
          'fill-opacity': '0.28',
          stroke: color,
          'stroke-width': '1.8',
          'stroke-linejoin': 'round',
        }),
      );
      break;
    case 'speed':
      root.appendChild(
        svgEl('path', {
          d: 'M3 8 H14 M5 12 H19 M3 16 H12 M15.5 8.5 L19.5 12 L15.5 15.5',
          stroke: color,
          'stroke-width': '2',
          'stroke-linecap': 'round',
          'stroke-linejoin': 'round',
        }),
      );
      break;
    case 'knockback':
      root.appendChild(
        svgEl('path', {
          d: 'M4 12 H15 M11.5 8 L16 12 L11.5 16 M19 5 V19',
          stroke: color,
          'stroke-width': '2.1',
          'stroke-linecap': 'round',
          'stroke-linejoin': 'round',
        }),
      );
      break;
    case 'range':
      root.appendChild(
        svgEl('path', {
          d: 'M4 12 H20 M7.5 8.5 L4 12 L7.5 15.5 M16.5 8.5 L20 12 L16.5 15.5',
          stroke: color,
          'stroke-width': '2',
          'stroke-linecap': 'round',
          'stroke-linejoin': 'round',
        }),
      );
      break;
    case 'cooldown':
      root.appendChild(
        svgEl('circle', {
          cx: '12',
          cy: '12',
          r: '8.5',
          stroke: color,
          'stroke-width': '1.9',
        }),
      );
      root.appendChild(
        svgEl('path', {
          d: 'M12 7.5 V12 L15.2 14',
          stroke: color,
          'stroke-width': '2',
          'stroke-linecap': 'round',
          'stroke-linejoin': 'round',
        }),
      );
      break;
    case 'lock':
      root.appendChild(
        svgEl('rect', {
          x: '5',
          y: '11',
          width: '14',
          height: '9.5',
          rx: '2',
          fill: color,
          'fill-opacity': '0.2',
          stroke: color,
          'stroke-width': '1.9',
        }),
      );
      root.appendChild(
        svgEl('path', {
          d: 'M8 11 V8 A4 4 0 0 1 16 8 V11',
          stroke: color,
          'stroke-width': '1.9',
          'stroke-linecap': 'round',
        }),
      );
      break;
    case 'play_ad':
      root.appendChild(
        svgEl('rect', {
          x: '2.5',
          y: '5',
          width: '19',
          height: '14',
          rx: '3',
          fill: color,
          'fill-opacity': '0.18',
          stroke: color,
          'stroke-width': '1.8',
        }),
      );
      root.appendChild(
        svgEl('polygon', {
          points: '10,8.8 16,12 10,15.2',
          fill: color,
        }),
      );
      break;
    case 'check':
      root.appendChild(
        svgEl('path', {
          d: 'M4.5 12.5 L9.5 17.5 L19.5 6.5',
          stroke: color,
          'stroke-width': '2.5',
          'stroke-linecap': 'round',
          'stroke-linejoin': 'round',
        }),
      );
      break;
    case 'audio_on':
      root.appendChild(
        svgEl('polygon', {
          points: '4,9.5 8.5,9.5 13.5,5.2 13.5,18.8 8.5,14.5 4,14.5',
          fill: color,
          'fill-opacity': '0.28',
          stroke: color,
          'stroke-width': '1.8',
          'stroke-linejoin': 'round',
        }),
      );
      root.appendChild(
        svgEl('path', {
          d: 'M16.5 8.8 A4.2 4.2 0 0 1 16.5 15.2 M19 6.2 A7.5 7.5 0 0 1 19 17.8',
          stroke: color,
          'stroke-width': '1.9',
          'stroke-linecap': 'round',
        }),
      );
      break;
    case 'audio_off':
      root.appendChild(
        svgEl('polygon', {
          points: '4,9.5 8.5,9.5 13.5,5.2 13.5,18.8 8.5,14.5 4,14.5',
          fill: color,
          'fill-opacity': '0.2',
          stroke: color,
          'stroke-width': '1.8',
          'stroke-linejoin': 'round',
        }),
      );
      root.appendChild(
        svgEl('path', {
          d: 'M16.5 9 L21 15 M21 9 L16.5 15',
          stroke: '#ff8a65',
          'stroke-width': '2.1',
          'stroke-linecap': 'round',
        }),
      );
      break;
    case 'pause':
      root.appendChild(
        svgEl('rect', { x: '6.5', y: '5', width: '4', height: '14', rx: '1', fill: color }),
      );
      root.appendChild(
        svgEl('rect', { x: '13.5', y: '5', width: '4', height: '14', rx: '1', fill: color }),
      );
      break;
    case 'local_2p':
      root.appendChild(svgEl('circle', { cx: '8', cy: '8', r: '2.8', stroke: color, 'stroke-width': '1.9' }));
      root.appendChild(svgEl('circle', { cx: '16', cy: '8', r: '2.8', stroke: color, 'stroke-width': '1.9' }));
      root.appendChild(
        svgEl('path', {
          d: 'M3.5 18.5 C3.5 15.2 6 13.5 8 13.5 C10 13.5 12.5 15.2 12.5 18.5 M11.5 18.5 C11.5 15.2 14 13.5 16 13.5 C18 13.5 20.5 15.2 20.5 18.5',
          stroke: color,
          'stroke-width': '1.9',
          'stroke-linecap': 'round',
        }),
      );
      break;
    case 'online':
      root.appendChild(svgEl('circle', { cx: '12', cy: '12', r: '8.5', stroke: color, 'stroke-width': '1.8' }));
      root.appendChild(svgEl('ellipse', { cx: '12', cy: '12', rx: '4', ry: '8.5', stroke: color, 'stroke-width': '1.5' }));
      root.appendChild(svgEl('line', { x1: '4', y1: '12', x2: '20', y2: '12', stroke: color, 'stroke-width': '1.5' }));
      break;
    case 'armory':
      root.appendChild(
        svgEl('path', {
          d: 'M5 19 L18 6 M15.5 4.5 L19.5 8.5 M5.5 6 L18.5 19 M4.5 8.5 L8.5 4.5',
          stroke: color,
          'stroke-width': '2',
          'stroke-linecap': 'round',
        }),
      );
      break;
    case 'settings':
      root.appendChild(svgEl('circle', { cx: '12', cy: '12', r: '3.2', stroke: color, 'stroke-width': '2' }));
      root.appendChild(
        svgEl('path', {
          d: 'M12 3 V5.5 M12 18.5 V21 M3 12 H5.5 M18.5 12 H21 M5.6 5.6 L7.4 7.4 M16.6 16.6 L18.4 18.4 M18.4 5.6 L16.6 7.4 M7.4 16.6 L5.6 18.4',
          stroke: color,
          'stroke-width': '2',
          'stroke-linecap': 'round',
        }),
      );
      break;
    case 'bot':
      root.appendChild(
        svgEl('rect', {
          x: '4.5',
          y: '7.5',
          width: '15',
          height: '11',
          rx: '3',
          stroke: color,
          'stroke-width': '1.9',
        }),
      );
      root.appendChild(svgEl('circle', { cx: '9', cy: '12.5', r: '1.6', fill: color }));
      root.appendChild(svgEl('circle', { cx: '15', cy: '12.5', r: '1.6', fill: color }));
      root.appendChild(
        svgEl('path', {
          d: 'M12 7.5 V4.5 M9.5 4.5 H14.5',
          stroke: color,
          'stroke-width': '1.9',
          'stroke-linecap': 'round',
        }),
      );
      break;
    case 'training':
      root.appendChild(svgEl('circle', { cx: '12', cy: '11', r: '6.2', stroke: color, 'stroke-width': '1.9' }));
      root.appendChild(svgEl('circle', { cx: '12', cy: '11', r: '3.1', stroke: color, 'stroke-width': '1.6' }));
      root.appendChild(svgEl('circle', { cx: '12', cy: '11', r: '1.1', fill: color }));
      root.appendChild(
        svgEl('path', {
          d: 'M12 17.2 V20.5 M8 20.5 H16',
          stroke: color,
          'stroke-width': '1.9',
          'stroke-linecap': 'round',
        }),
      );
      break;
  }
  return root;
}
