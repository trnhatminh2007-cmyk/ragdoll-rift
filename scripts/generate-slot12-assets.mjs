import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import sharp from 'sharp';

const root = process.cwd();
const weaponsDir = join(root, 'public', 'assets', 'weapons');
const skillsDir = join(root, 'public', 'assets', 'skills');
const vfxDir = join(root, 'public', 'assets', 'vfx');

for (const dir of [weaponsDir, skillsDir, vfxDir]) {
  mkdirSync(dir, { recursive: true });
}

const WEAPONS = {
  shadow_scythe: {
    color: '#b388ff',
    accent: '#ff6ad5',
    draw: `
      <path d="M54 96 C 96 88 150 70 214 26 C 196 74 160 104 118 104 Z"
        fill="url(#g)" stroke="#2a1840" stroke-width="4" stroke-linejoin="round"/>
      <path d="M64 92 C 108 82 152 62 202 32" stroke="#f0dcff" stroke-width="3"
        stroke-linecap="round" opacity="0.85" fill="none"/>
      <rect x="26" y="92" width="46" height="9" rx="4" fill="#2a1840" transform="rotate(-32 26 92)"/>
    `,
  },
  rocket_gauntlet: {
    color: '#ff7043',
    accent: '#ffd54f',
    draw: `
      <path d="M66 28 H150 C176 28 192 44 192 66 V82 C192 102 176 114 152 114 H70 Z"
        fill="url(#g)" stroke="#301a12" stroke-width="4" stroke-linejoin="round"/>
      <rect x="76" y="40" width="96" height="56" rx="10" fill="#301a12" opacity="0.55"/>
      <path d="M98 54 H158 M98 68 H150 M98 82 H142" stroke="#ffd54f" stroke-width="6"
        stroke-linecap="round"/>
      <path d="M188 44 L212 30 M188 74 L216 74 M188 102 L212 114" stroke="#ffd54f"
        stroke-width="6" stroke-linecap="round"/>
      <path d="M52 46 L34 34 M52 74 L28 74 M52 100 L34 112" stroke="#ff7043"
        stroke-width="5" stroke-linecap="round" opacity="0.75"/>
    `,
  },
  tesla_staff: {
    color: '#ffee58',
    accent: '#80ffff',
    draw: `
      <rect x="34" y="60" width="160" height="9" rx="4" fill="#4a420e" transform="rotate(-14 34 60)"/>
      <circle cx="196" cy="52" r="22" fill="#3a3410" stroke="#ffee58" stroke-width="4"/>
      <circle cx="196" cy="52" r="11" fill="#ffe95c" opacity="0.55"/>
      <path d="M196 18 L176 48 L196 54 L172 84" stroke="#80ffff" stroke-width="5"
        stroke-linecap="round" stroke-linejoin="round" fill="none"/>
      <path d="M72 74 L104 68 M104 68 L126 74 M126 74 L150 66" stroke="#e6ff6f"
        stroke-width="3" stroke-linecap="round" opacity="0.8"/>
    `,
  },
  storm_chakram: {
    color: '#26e0c8',
    accent: '#e0f7fa',
    draw: `
      <circle cx="128" cy="64" r="44" fill="none" stroke="#e0f7fa" stroke-width="12"/>
      <circle cx="128" cy="64" r="24" fill="#0f3f3a" stroke="#26e0c8" stroke-width="6"/>
      <circle cx="128" cy="64" r="8" fill="#26e0c8"/>
      <g fill="url(#g)" stroke="#0c2f2b" stroke-width="3">
        <path d="M128 8 L146 38 L110 38 Z"/>
        <path d="M128 120 L110 90 L146 90 Z"/>
        <path d="M72 64 L102 46 L102 82 Z"/>
        <path d="M184 64 L154 82 L154 46 Z"/>
      </g>
    `,
  },
  frost_scepter: {
    color: '#81d4fa',
    accent: '#e1f5fe',
    draw: `
      <rect x="38" y="74" width="160" height="9" rx="4" fill="#1d3d4c" transform="rotate(-10 38 74)"/>
      <path d="M196 18 L214 46 L196 78 L178 46 Z" fill="#bfe9ff" stroke="#e1f5fe" stroke-width="4"
        stroke-linejoin="round"/>
      <path d="M196 30 L206 46 L196 64 L186 46 Z" fill="#ffffff" opacity="0.8"/>
      <path d="M60 84 L58 60 M84 80 L84 52 M108 77 L110 48" stroke="#81d4fa"
        stroke-width="5" stroke-linecap="round" opacity="0.8"/>
      <path d="M136 86 C150 62 166 62 180 86" stroke="#e1f5fe" stroke-width="3"
        stroke-linecap="round" fill="none" opacity="0.8"/>
    `,
  },
  gravity_railgun: {
    color: '#9c6ade',
    accent: '#ea80fc',
    draw: `
      <rect x="42" y="46" width="150" height="34" rx="6" fill="url(#g)" stroke="#241238" stroke-width="4"/>
      <rect x="58" y="38" width="76" height="12" rx="5" fill="#2b1742" stroke="#9c6ade" stroke-width="3"/>
      <path d="M192 46 H224 M192 80 H224" stroke="#ea80fc" stroke-width="7" stroke-linecap="round"/>
      <circle cx="150" cy="63" r="13" fill="#2b1742" stroke="#ea80fc" stroke-width="4"/>
      <circle cx="150" cy="63" r="5" fill="#ea80fc"/>
      <path d="M62 88 L58 112 M96 88 L96 108 M130 88 L134 106" stroke="#9c6ade"
        stroke-width="5" stroke-linecap="round"/>
    `,
  },
};

const defs = (color, accent) => `
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${color}" stop-opacity="0.95"/>
      <stop offset="1" stop-color="${accent}" stop-opacity="0.55"/>
    </linearGradient>
    <filter id="glow" x="-40%" y="-40%" width="180%" height="180%">
      <feGaussianBlur stdDeviation="3" result="b"/>
      <feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
    </filter>
  </defs>
`;

function weaponSvg(def) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="128" viewBox="0 0 256 128">
    ${defs(def.color, def.accent)}
    <g filter="url(#glow)">${def.draw}</g>
  </svg>`;
}

const ICONS = {
  soul_reap: {
    color: '#b388ff',
    glyph: `<path d="M74 22 A40 40 0 0 0 30 64" fill="none" stroke="#b388ff" stroke-width="7" stroke-linecap="round"/>
      <path d="M26 50 H52 M40 38 L54 50 L40 62" fill="none" stroke="#ffffff" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>`,
  },
  rocket_uppercut: {
    color: '#ff7043',
    glyph: `<path d="M48 78 V26 M30 44 L48 24 L66 44" fill="none" stroke="#ff7043" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>
      <circle cx="48" cy="76" r="9" fill="#ffd54f"/>`,
  },
  arc_tether: {
    color: '#ffee58',
    glyph: `<path d="M18 22 L42 46 L32 54 L60 78 L80 44" fill="none" stroke="#ffee58" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>
      <circle cx="18" cy="22" r="7" fill="#ffffff"/><circle cx="80" cy="44" r="7" fill="#ffffff"/>`,
  },
  ricochet_toss: {
    color: '#26e0c8',
    glyph: `<path d="M14 74 L36 36 L56 74 L82 30" fill="none" stroke="#26e0c8" stroke-width="5" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="7 5"/>
      <circle cx="40" cy="30" r="14" fill="none" stroke="#ffffff" stroke-width="6"/>`,
  },
  glacial_wall: {
    color: '#81d4fa',
    glyph: `<path d="M20 82 V42 L32 20 L44 42 V82 M52 82 V50 L64 30 L76 50 V82" fill="none" stroke="#81d4fa" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>`,
  },
  gravity_well: {
    color: '#9c6ade',
    glyph: `<circle cx="48" cy="48" r="34" fill="none" stroke="#9c6ade" stroke-width="5" opacity="0.65"/>
      <path d="M48 24 A24 24 0 1 1 24 48" fill="none" stroke="#ea80fc" stroke-width="7" stroke-linecap="round"/>
      <circle cx="48" cy="48" r="9" fill="#ffffff"/>`,
  },
  death_spiral: {
    color: '#b388ff',
    glyph: `<path d="M48 16 A32 32 0 1 1 16 60" fill="none" stroke="#b388ff" stroke-width="8" stroke-linecap="round"/>
      <path d="M48 30 A18 18 0 1 0 66 48" fill="none" stroke="#ff6ad5" stroke-width="6" stroke-linecap="round"/>
      <circle cx="48" cy="48" r="6" fill="#ffffff"/>`,
  },
  giga_piledriver: {
    color: '#ff7043',
    glyph: `<path d="M48 18 V64 M30 48 L48 68 L66 48" fill="none" stroke="#ff7043" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/>
      <ellipse cx="48" cy="80" rx="30" ry="7" fill="none" stroke="#ffd54f" stroke-width="5"/>`,
  },
  thunder_cage: {
    color: '#fff176',
    glyph: `<path d="M20 16 L36 48 L26 52 L44 82 M76 16 L60 48 L70 52 L52 82" fill="none" stroke="#fff176" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M14 34 H82" stroke="#ffffff" stroke-width="4" opacity="0.8"/>`,
  },
  blade_vortex: {
    color: '#26e0c8',
    glyph: `<circle cx="48" cy="48" r="32" fill="none" stroke="#26e0c8" stroke-width="5" opacity="0.6"/>
      <circle cx="48" cy="20" r="10" fill="none" stroke="#26e0c8" stroke-width="6"/>
      <circle cx="24" cy="68" r="10" fill="none" stroke="#26e0c8" stroke-width="6"/>
      <circle cx="72" cy="68" r="10" fill="none" stroke="#26e0c8" stroke-width="6"/>
      <circle cx="48" cy="48" r="6" fill="#ffffff"/>`,
  },
  blizzard_nova: {
    color: '#a5e7ff',
    glyph: `<path d="M48 14 V82 M20 30 L76 66 M76 30 L20 66" stroke="#a5e7ff" stroke-width="5" stroke-linecap="round"/>
      <circle cx="48" cy="48" r="34" fill="none" stroke="#ffffff" stroke-width="4" opacity="0.7"/>`,
  },
  orbital_strike: {
    color: '#ea80fc',
    glyph: `<rect x="44" y="12" width="8" height="44" rx="4" fill="#ea80fc" opacity="0.85"/>
      <circle cx="48" cy="68" r="17" fill="none" stroke="#ffffff" stroke-width="6"/>
      <circle cx="48" cy="68" r="6" fill="#ea80fc"/>`,
  },
};

function iconSvg(def) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 96 96">
    <rect x="2" y="2" width="92" height="92" rx="20" fill="#0b1220" stroke="${def.color}" stroke-width="3" stroke-opacity="0.75"/>
    <rect x="2" y="2" width="92" height="92" rx="20" fill="${def.color}" fill-opacity="0.08"/>
    ${def.glyph}
  </svg>`;
}

const SHEETS = {
  void_slash_sheet: {
    frames: 4,
    w: 192,
    h: 128,
    frame(i) {
      const t = i / 3;
      const r = 30 + t * 46;
      return `<path d="M${52 - t * 10} ${104 - t * 34} A ${r} ${r * 0.72} 0 0 1 ${150 + t * 12} ${104 - t * 34}"
        fill="none" stroke="#b388ff" stroke-width="${16 - i * 3}" stroke-linecap="round" opacity="${0.95 - i * 0.2}"/>
        <path d="M${62 - t * 8} ${104 - t * 34} A ${r - 10} ${r * 0.66} 0 0 1 ${142 + t * 10} ${104 - t * 34}"
        fill="none" stroke="#ff6ad5" stroke-width="${7 - i}" stroke-linecap="round" opacity="${0.9 - i * 0.2}"/>`;
    },
  },
  chakram_spin_sheet: {
    frames: 4,
    w: 96,
    h: 96,
    frame(i) {
      const a = (i * Math.PI) / 8;
      return `<g transform="rotate(${(a * 180) / Math.PI} 48 48)" stroke="#26e0c8" fill="none">
        <circle cx="48" cy="48" r="30" stroke-width="7"/>
        <circle cx="48" cy="48" r="15" stroke-width="5" stroke="#e0f7fa"/>
        <path d="M48 10 L56 30 L40 30 Z" fill="#26e0c8" stroke="none"/>
        <path d="M48 86 L40 66 L56 66 Z" fill="#26e0c8" stroke="none"/>
        <path d="M10 48 L30 40 L30 56 Z" fill="#26e0c8" stroke="none"/>
        <path d="M86 48 L66 56 L66 40 Z" fill="#26e0c8" stroke="none"/>
      </g>`;
    },
  },
  frost_nova_sheet: {
    frames: 4,
    w: 192,
    h: 192,
    frame(i) {
      const t = i / 3;
      const r = 24 + t * 64;
      let spikes = '';
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2;
        const x1 = 96 + Math.cos(a) * r * 0.35;
        const y1 = 112 + Math.sin(a) * r * 0.35;
        const x2 = 96 + Math.cos(a) * r;
        const y2 = 112 + Math.sin(a) * r * 0.62;
        spikes += `<path d="M${x1} ${y1} L${x2} ${y2}" stroke="#a5e7ff" stroke-width="${6 - i}" stroke-linecap="round" opacity="${0.95 - i * 0.2}"/>`;
      }
      return `<g>${spikes}
        <ellipse cx="96" cy="112" rx="${r}" ry="${r * 0.34}" fill="none" stroke="#81d4fa" stroke-width="${7 - i}" opacity="${0.9 - i * 0.2}"/>
        <ellipse cx="96" cy="112" rx="${r * 0.5}" ry="${r * 0.2}" fill="#ffffff" fill-opacity="${0.35 - i * 0.08}"/></g>`;
    },
  },
  gravity_well_sheet: {
    frames: 4,
    w: 128,
    h: 128,
    frame(i) {
      const rot = i * 45;
      return `<g transform="rotate(${rot} 64 64)">
        <circle cx="64" cy="64" r="40" fill="none" stroke="#9c6ade" stroke-width="5" opacity="0.65"/>
        <circle cx="64" cy="64" r="26" fill="none" stroke="#ea80fc" stroke-width="6" stroke-dasharray="10 7"/>
        <circle cx="64" cy="64" r="13" fill="#2a1240" stroke="#ea80fc" stroke-width="5"/>
        <circle cx="64" cy="64" r="5" fill="#ffffff"/>
        <path d="M64 8 L64 24 M64 104 L64 120" stroke="#ea80fc" stroke-width="5" stroke-linecap="round" opacity="0.8"/>
      </g>`;
    },
  },
};

async function main() {
  for (const [id, def] of Object.entries(WEAPONS)) {
    await sharp(Buffer.from(weaponSvg(def)))
      .png()
      .toFile(join(weaponsDir, `${id}.png`));
    console.log('weapon', id);
  }
  for (const [id, def] of Object.entries(ICONS)) {
    await sharp(Buffer.from(iconSvg(def)))
      .png()
      .toFile(join(skillsDir, `${id}.png`));
    console.log('icon', id);
  }
  for (const [id, sheet] of Object.entries(SHEETS)) {
    let cells = '';
    for (let i = 0; i < sheet.frames; i++) {
      cells += `<g transform="translate(${i * sheet.w} 0)">${sheet.frame(i)}</g>`;
    }
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${sheet.w * sheet.frames}" height="${sheet.h}" viewBox="0 0 ${sheet.w * sheet.frames} ${sheet.h}">${cells}</svg>`;
    await sharp(Buffer.from(svg))
      .png()
      .toFile(join(vfxDir, `${id}.png`));
    console.log('sheet', id);
  }
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
