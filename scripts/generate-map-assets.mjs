import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';

const root = process.cwd();
const propsDir = join(root, 'public', 'assets', 'props');
const mapsDir = join(root, 'public', 'assets', 'maps');
mkdirSync(propsDir, { recursive: true });
mkdirSync(mapsDir, { recursive: true });

const glow = (color) => `
  <defs><filter id="g" x="-40%" y="-40%" width="180%" height="180%">
    <feGaussianBlur stdDeviation="3" result="b"/>
    <feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
  </filter></defs>`;

const PROPS = {
  moving_platform: {
    w: 320, h: 80,
    body: `<rect x="8" y="26" width="304" height="28" rx="14" fill="#26374d" stroke="#26e0c8" stroke-width="4"/>
      <rect x="20" y="32" width="280" height="8" rx="4" fill="#26e0c8" opacity="0.7"/>
      <path d="M40 64 L70 52 M160 64 L190 52 M250 64 L280 52" stroke="#80ffea" stroke-width="5" stroke-linecap="round"/>`,
  },
  crumble_platform: {
    w: 300, h: 80,
    body: `<path d="M8 30 L96 22 L150 34 L212 20 L292 30 L292 50 L210 58 L150 46 L92 58 L8 50 Z"
        fill="#4a2a1c" stroke="#ffab40" stroke-width="4" stroke-linejoin="round"/>
      <path d="M70 24 L86 54 M150 22 L150 54 M224 24 L210 56" stroke="#ffe0b2" stroke-width="3" opacity="0.8"/>`,
  },
  saw_blade: {
    w: 160, h: 160,
    body: `<g transform="translate(80 80)">
      <circle r="62" fill="#2b3038" stroke="#ff7043" stroke-width="5"/>
      <circle r="22" fill="#141922" stroke="#ffd54f" stroke-width="4"/>
      ${Array.from({ length: 10 }, (_, i) => {
        const a = (i / 10) * Math.PI * 2;
        return `<path d="M${Math.cos(a) * 52} ${Math.sin(a) * 52} L${Math.cos(a) * 74} ${Math.sin(a) * 74} L${Math.cos(a + 0.35) * 52} ${Math.sin(a + 0.35) * 52} Z" fill="#ffd54f" stroke="#301a12" stroke-width="2"/>`;
      }).join('')}
    </g>`,
  },
  teleporter_pad: {
    w: 160, h: 96,
    body: `<ellipse cx="80" cy="62" rx="64" ry="22" fill="#2a1240" stroke="#ea80fc" stroke-width="5"/>
      <ellipse cx="80" cy="56" rx="44" ry="14" fill="none" stroke="#ffffff" stroke-width="3" opacity="0.85"/>
      <path d="M80 18 L92 44 L80 40 L68 44 Z" fill="#ea80fc"/>`,
  },
  bumper_orb: {
    w: 140, h: 140,
    body: `<circle cx="70" cy="70" r="54" fill="#1b3340" stroke="#80ffff" stroke-width="5"/>
      <circle cx="70" cy="70" r="30" fill="none" stroke="#26e0c8" stroke-width="6"/>
      <circle cx="70" cy="70" r="10" fill="#ffffff"/>
      <path d="M70 6 V24 M70 116 V134 M6 70 H24 M116 70 H134" stroke="#80ffff" stroke-width="6" stroke-linecap="round"/>`,
  },
  wind_zone: {
    w: 160, h: 240,
    body: `${Array.from({ length: 4 }, (_, i) => {
      const y = 40 + i * 52;
      return `<path d="M24 ${y} C60 ${y - 18} 92 ${y + 18} 136 ${y}" stroke="#80ffea" stroke-width="6" stroke-linecap="round" opacity="${0.75 - i * 0.12}" fill="none"/>`;
    }).join('')}`,
  },
  buff_fury: {
    w: 96, h: 96,
    body: `<circle cx="48" cy="48" r="38" fill="#3a1414" stroke="#ff5252" stroke-width="5"/>
      <path d="M48 16 L58 40 L82 48 L58 56 L48 80 L38 56 L14 48 L38 40 Z" fill="#ff8a65" stroke="#ffe0b2" stroke-width="3"/>`,
  },
  buff_shield: {
    w: 96, h: 96,
    body: `<path d="M48 10 L82 24 V48 C82 68 66 80 48 86 C30 80 14 68 14 48 V24 Z" fill="#123048" stroke="#80deea" stroke-width="5"/>
      <path d="M48 26 L66 34 V48 C66 60 58 68 48 72 C38 68 30 60 30 48 V34 Z" fill="#80deea" opacity="0.55"/>`,
  },
  buff_haste: {
    w: 96, h: 96,
    body: `<circle cx="48" cy="48" r="38" fill="#1b3320" stroke="#76ff03" stroke-width="5"/>
      <path d="M54 14 L30 50 H46 L40 82 L66 42 H50 Z" fill="#d4ff7a" stroke="#ffffff" stroke-width="2"/>`,
  },
};

const MAPS = {
  rift_colosseum: {
    bg: '#0b1622', accent: '#00e5ff',
    art: `<path d="M40 300 V120 Q80 70 120 120 V300" fill="none" stroke="#1d3448" stroke-width="16"/>
      <path d="M440 300 V120 Q480 70 520 120 V300" fill="none" stroke="#1d3448" stroke-width="16"/>
      <rect x="120" y="250" width="320" height="18" rx="9" fill="#26e0c8" opacity="0.6"/>
      <ellipse cx="280" cy="286" rx="120" ry="18" fill="#00e5ff" opacity="0.25"/>`,
  },
  sky_bridges: {
    bg: '#081826', accent: '#80deea',
    art: `<path d="M30 240 Q140 160 250 200 T530 150" fill="none" stroke="#26e0c8" stroke-width="10" opacity="0.5"/>
      <rect x="60" y="200" width="120" height="16" rx="8" fill="#80deea" opacity="0.7"/>
      <rect x="360" y="150" width="140" height="16" rx="8" fill="#80deea" opacity="0.7"/>
      <circle cx="280" cy="90" r="30" fill="#0f3448" stroke="#80ffff" stroke-width="4"/>`,
  },
  magma_foundry: {
    bg: '#1a0d0a', accent: '#ff7043',
    art: `<path d="M0 290 Q140 250 280 290 T560 280 V320 H0 Z" fill="#ff5722" opacity="0.55"/>
      <rect x="80" y="190" width="140" height="16" rx="8" fill="#ffab40" opacity="0.75"/>
      <rect x="340" y="160" width="140" height="16" rx="8" fill="#ffab40" opacity="0.75"/>
      <path d="M220 190 L250 150 L280 190" stroke="#ffd54f" stroke-width="8" fill="none"/>`,
  },
  cyber_lab: {
    bg: '#0d0a1a', accent: '#ea80fc',
    art: `<rect x="60" y="120" width="80" height="180" rx="12" fill="#1d1533" stroke="#ea80fc" stroke-width="4"/>
      <rect x="420" y="120" width="80" height="180" rx="12" fill="#1d1533" stroke="#ea80fc" stroke-width="4"/>
      <circle cx="100" cy="210" r="24" fill="#ea80fc" opacity="0.55"/>
      <circle cx="460" cy="210" r="24" fill="#ea80fc" opacity="0.55"/>
      <path d="M180 260 H380" stroke="#26e0c8" stroke-width="6" stroke-dasharray="14 10"/>`,
  },
};

async function main() {
  for (const [id, def] of Object.entries(PROPS)) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${def.w}" height="${def.h}" viewBox="0 0 ${def.w} ${def.h}">
      ${glow()}<g filter="url(#g)">${def.body}</g></svg>`;
    await sharp(Buffer.from(svg)).png().toFile(join(propsDir, `${id}.png`));
    console.log('prop', id);
  }
  for (const [id, def] of Object.entries(MAPS)) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="560" height="320" viewBox="0 0 560 320">
      <defs>
        <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="${def.bg}"/><stop offset="1" stop-color="#05070b"/>
        </linearGradient>
        <filter id="glow" x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="4" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
        </filter>
      </defs>
      <rect width="560" height="320" fill="url(#bg)"/>
      <rect x="6" y="6" width="548" height="308" rx="12" fill="none" stroke="${def.accent}" stroke-width="3" opacity="0.65"/>
      <g filter="url(#glow)">${def.art}</g>
    </svg>`;
    await sharp(Buffer.from(svg)).png().toFile(join(mapsDir, `${id}.png`));
    console.log('map', id);
  }
}

main().catch((err) => { console.error(err); process.exitCode = 1; });
