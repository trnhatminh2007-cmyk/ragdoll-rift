/// <reference types="vite/client" />
import { describe, expect, it } from 'vitest';

interface NodeFsBuiltin {
  existsSync(filePath: string): boolean;
  statSync(filePath: string): { readonly size: number };
  readdirSync(dirPath: string): string[];
}

interface NodePathBuiltin {
  resolve(...segments: string[]): string;
  join(...segments: string[]): string;
}

interface NodeProcessLike {
  cwd(): string;
  getBuiltinModule?(id: string): unknown;
}

function getNodeProcess(): NodeProcessLike {
  const proc = (globalThis as { process?: NodeProcessLike }).process;
  if (proc === undefined || typeof proc.cwd !== 'function') {
    throw new Error('Node process API is unavailable in test environment.');
  }
  return proc;
}

function getBuiltinModule<T>(id: string): T {
  const proc = getNodeProcess();
  if (typeof proc.getBuiltinModule !== 'function') {
    throw new Error(`process.getBuiltinModule is unavailable for "${id}".`);
  }
  return proc.getBuiltinModule(id) as T;
}
import {
  ARENA_HEIGHT_M,
  ARENA_PLATFORMS,
  ARENA_WIDTH_M,
  MAX_ACTIVE_RAGDOLLS,
  STRESS_DUMMY_COUNT,
  STRESS_DUMMY_SPAWNS,
} from '../src/config/constants';
import { STRINGS } from '../src/config/strings';

const coreFiles = import.meta.glob<string>('/src/core/**/*.ts', {
  query: '?raw',
  import: 'default',
  eager: true,
});

const gameplayFiles = import.meta.glob<string>('/src/gameplay/**/*.ts', {
  query: '?raw',
  import: 'default',
  eager: true,
});

const configFiles = import.meta.glob<string>('/src/config/**/*.ts', {
  query: '?raw',
  import: 'default',
  eager: true,
});

const rootConfigFiles = import.meta.glob<string>(
  ['/tsconfig.json', '/workers/tsconfig.json', '/vite.config.ts', '/Context.md', '/CREDITS.md'],
  {
    query: '?raw',
    import: 'default',
    eager: true,
  },
);

const sceneFiles = import.meta.glob<string>('/src/scenes/**/*.ts', {
  query: '?raw',
  import: 'default',
  eager: true,
});

const PROHIBITED_IMPORT_PATTERNS: readonly { label: string; regex: RegExp }[] = [
  { label: 'pixi.js', regex: /\bpixi\.js\b/i },
  { label: 'pixi-filters', regex: /\bpixi-filters\b/i },
  { label: 'howler', regex: /\bhowler\b/i },
  { label: 'AudioManager', regex: /\bAudioManager\b/ },
  { label: 'CrazyGames', regex: /\bCrazyGames\b/ },
  { label: 'matter-js', regex: /\bmatter-js\b/i },
];

/**
 * Extracts quoted string literals ('...', "...") and static segments of template
 * literals (`...`) while skipping comments and import/export module specifiers.
 */
function extractStringLiterals(source: string): string[] {
  const literals: string[] = [];
  const len = source.length;
  let i = 0;
  let lastWord = '';
  let inImportOrExportStatement = false;
  let braceDepthStack: number[] = [];

  const isIdentChar = (ch: string): boolean => /[A-Za-z0-9_$]/.test(ch);

  while (i < len) {
    const ch = source[i];
    const next = i + 1 < len ? source[i + 1] : '';

    // Skip single-line comments
    if (ch === '/' && next === '/') {
      i += 2;
      while (i < len && source[i] !== '\n') {
        i += 1;
      }
      continue;
    }

    // Skip multi-line comments
    if (ch === '/' && next === '*') {
      i += 2;
      while (i + 1 < len && !(source[i] === '*' && source[i + 1] === '/')) {
        i += 1;
      }
      i += 2;
      continue;
    }

    // Handle closing brace inside template interpolation
    if (ch === '}' && braceDepthStack.length > 0) {
      const top = braceDepthStack[braceDepthStack.length - 1];
      if (top === 0) {
        braceDepthStack.pop();
        i += 1;
        let segment = '';
        while (i < len) {
          const tc = source[i];
          if (tc === '\\' && i + 1 < len) {
            segment += source[i + 1];
            i += 2;
            continue;
          }
          if (tc === '$' && i + 1 < len && source[i + 1] === '{') {
            if (segment.length > 0) {
              literals.push(segment);
            }
            braceDepthStack.push(0);
            i += 2;
            break;
          }
          if (tc === '`') {
            if (segment.length > 0) {
              literals.push(segment);
            }
            i += 1;
            break;
          }
          segment += tc;
          i += 1;
        }
        continue;
      }
      braceDepthStack[braceDepthStack.length - 1] = top - 1;
      i += 1;
      continue;
    }

    if (ch === '{' && braceDepthStack.length > 0) {
      braceDepthStack[braceDepthStack.length - 1] += 1;
      i += 1;
      continue;
    }

    // Track import/export statements so `from '...'` and `import '...'` specifiers are ignored
    if (isIdentChar(ch)) {
      let end = i + 1;
      while (end < len && isIdentChar(source[end])) {
        end += 1;
      }
      const word = source.slice(i, end);
      if (word === 'import' || word === 'export') {
        inImportOrExportStatement = true;
      }
      lastWord = word;
      i = end;
      continue;
    }

    if (ch === ';') {
      inImportOrExportStatement = false;
      lastWord = '';
      i += 1;
      continue;
    }

    if (ch === "'" || ch === '"') {
      const quote = ch;
      const isModuleSpecifier =
        inImportOrExportStatement &&
        (lastWord === 'from' || lastWord === 'import');
      i += 1;
      let content = '';
      while (i < len && source[i] !== quote) {
        if (source[i] === '\\' && i + 1 < len) {
          content += source[i + 1];
          i += 2;
          continue;
        }
        content += source[i];
        i += 1;
      }
      i += 1; // skip closing quote
      if (!isModuleSpecifier) {
        literals.push(content);
      } else {
        inImportOrExportStatement = false;
      }
      lastWord = '';
      continue;
    }

    if (ch === '`') {
      i += 1;
      let segment = '';
      while (i < len) {
        const tc = source[i];
        if (tc === '\\' && i + 1 < len) {
          segment += source[i + 1];
          i += 2;
          continue;
        }
        if (tc === '$' && i + 1 < len && source[i + 1] === '{') {
          if (segment.length > 0) {
            literals.push(segment);
          }
          braceDepthStack.push(0);
          i += 2;
          break;
        }
        if (tc === '`') {
          if (segment.length > 0) {
            literals.push(segment);
          }
          i += 1;
          break;
        }
        segment += tc;
        i += 1;
      }
      lastWord = '';
      continue;
    }

    if (!/\s/.test(ch)) {
      lastWord = '';
    }
    i += 1;
  }

  return literals;
}

describe('Architecture & Decoupling Guardrails', () => {
  it('discovers all src/core, src/gameplay, and src/config TypeScript modules', () => {
    expect(Object.keys(coreFiles).length).toBeGreaterThanOrEqual(5);
    expect(Object.keys(gameplayFiles).length).toBeGreaterThanOrEqual(3);
    expect(Object.keys(configFiles).length).toBeGreaterThanOrEqual(2);
  });

  it('enforces zero pixi.js, pixi-filters, howler, AudioManager, CrazyGames, or matter-js references in src/core/, src/gameplay/, and src/config/', () => {
    const allModules = { ...coreFiles, ...gameplayFiles, ...configFiles };
    for (const [filePath, source] of Object.entries(allModules)) {
      for (const { label, regex } of PROHIBITED_IMPORT_PATTERNS) {
        expect(
          regex.test(source),
          `Prohibited reference "${label}" found in ${filePath}`,
        ).toBe(false);
      }
    }
  });

  it('keeps Week 5 UpgradeSystem.ts free of pixi.js, howler, AudioManager, CrazyGames, and STRINGS references', () => {
    const source = gameplayFiles['/src/gameplay/UpgradeSystem.ts'];
    expect(source).toBeDefined();
    expect(source).not.toMatch(/\bpixi(?:\.js|-filters)?\b/i);
    expect(source).not.toMatch(/\bhowler\b/i);
    expect(source).not.toMatch(/\bAudioManager\b/);
    expect(source).not.toMatch(/\bCrazyGames\b/);
    expect(source).not.toMatch(/\bSTRINGS\b/);
  });

  it('enforces "strict": true in tsconfig.json and workers/tsconfig.json', () => {
    const appTsconfigRaw = rootConfigFiles['/tsconfig.json'];
    const workerTsconfigRaw = rootConfigFiles['/workers/tsconfig.json'];

    expect(appTsconfigRaw).toBeDefined();
    expect(workerTsconfigRaw).toBeDefined();

    const appTsconfig = JSON.parse(appTsconfigRaw) as {
      compilerOptions?: {
        strict?: boolean;
        noUnusedLocals?: boolean;
        noUnusedParameters?: boolean;
      };
    };
    const workerTsconfig = JSON.parse(workerTsconfigRaw) as {
      compilerOptions?: {
        strict?: boolean;
        noUnusedLocals?: boolean;
        noUnusedParameters?: boolean;
      };
    };

    expect(appTsconfig.compilerOptions?.strict).toBe(true);
    expect(appTsconfig.compilerOptions?.noUnusedLocals).toBe(true);
    expect(appTsconfig.compilerOptions?.noUnusedParameters).toBe(true);

    expect(workerTsconfig.compilerOptions?.strict).toBe(true);
    expect(workerTsconfig.compilerOptions?.noUnusedLocals).toBe(true);
    expect(workerTsconfig.compilerOptions?.noUnusedParameters).toBe(true);
  });

  it("enforces base: './' in vite.config.ts for CrazyGames relative paths", () => {
    const viteConfigRaw = rootConfigFiles['/vite.config.ts'];
    expect(viteConfigRaw).toBeDefined();
    expect(viteConfigRaw).toMatch(/base:\s*['"]\.\/['"]/);
  });

  it('keeps src/config/strings.ts English-only with no ES/VI keys or UI copy leaks in src/core/ and src/gameplay/', () => {
    const keys = Object.keys(STRINGS);
    expect(keys.length).toBeGreaterThan(0);

    for (const key of keys) {
      expect(key).not.toMatch(/(?:^|_)(?:ES|VI)(?:$|_)/i);
    }

    const stringsSource = configFiles['/src/config/strings.ts'];
    expect(stringsSource).toBeDefined();
    expect(stringsSource).not.toMatch(/\b(?:es|vi)\s*:/i);

    const allValues: string[] = [];
    for (const value of Object.values(STRINGS)) {
      if (typeof value === 'string') {
        allValues.push(value);
      } else if (Array.isArray(value)) {
        // Phase 3 keeps the Rift wave titles/subtitles as string arrays.
        for (const item of value) {
          expect(typeof item).toBe('string');
          allValues.push(item as string);
        }
      } else {
        throw new Error(`Unexpected STRINGS value type: ${typeof value}`);
      }
    }
    for (const value of allValues) {
      expect(value.trim().length).toBeGreaterThan(0);
      // ASCII printable characters only (no Vietnamese/Spanish diacritics)
      expect(value).toMatch(/^[\x20-\x7E]+$/);
    }

    // Preserve Week 1-2 dictionary contracts
    expect(STRINGS.TITLE).toBe('Ragdoll Rift');
    expect(STRINGS.HUD_FPS).toBe('FPS');
    expect(STRINGS.HUD_WAVE).toContain('Wave 1');
    expect(STRINGS.HUD_DUMMIES_KNOCKED).toBe('Dummies Knocked');

    // Verify Week 3 HUD/Overlay strings exist
    expect(STRINGS.HUD_HP_LABEL).toBe('HP:');
    expect(STRINGS.WEAPON_KNIGHT_SWORD).toBe('Knight Sword');
    expect(STRINGS.WEAPON_WAR_HAMMER).toBe('War Hammer');
    expect(STRINGS.WEAPON_LONG_SPEAR).toBe('Long Spear');
    expect(STRINGS.OVERLAY_VICTORY_TITLE).toBe('VICTORY!');
    expect(STRINGS.OVERLAY_GAME_OVER_TITLE).toBe('GAME OVER');

    // Verify Week 4 audio HUD, stress preset & crit popup strings exist
    expect(STRINGS.HUD_MUTE_ON).toBe('Audio: OFF [M]');
    expect(STRINGS.HUD_MUTE_OFF).toBe('Audio: ON [M]');
    expect(STRINGS.HUD_STRESS_WAVE10_MODE).toBe('Wave 10 Stress (8 Enemies + Boss)');
    expect(STRINGS.CRIT_POPUP_PREFIX).toBe('CRIT ');

    // Ensure zero STRINGS references and zero hardcoded UI copy literals in src/core/ and src/gameplay/
    const decoupledModules = { ...coreFiles, ...gameplayFiles };
    for (const [filePath, source] of Object.entries(decoupledModules)) {
      expect(
        source,
        `Prohibited STRINGS reference found in ${filePath}`,
      ).not.toMatch(/\bSTRINGS\b/);

      const stringLiterals = extractStringLiterals(source);
      for (const literal of stringLiterals) {
        const trimmedLiteral = literal.trim();
        if (trimmedLiteral.length === 0) {
          continue;
        }
        for (const uiCopy of allValues) {
          const trimmedCopy = uiCopy.trim();
          expect(
            trimmedLiteral.includes(trimmedCopy),
            `Hardcoded UI string "${trimmedCopy}" leaked into literal "${trimmedLiteral}" in ${filePath}`,
          ).toBe(false);
        }
      }
    }
  });

  it('tracks Context.md §0 at WEEK 9 after Week 8 close-out (not WEEK 10 yet)', () => {
    const contextMd = rootConfigFiles['/Context.md'];
    expect(contextMd).toBeDefined();
    expect(contextMd).toMatch(/\*\*Current Phase:\*\*\s*`WEEK 9\b/);
    expect(contextMd).not.toMatch(/\*\*Current Phase:\*\*\s*`WEEK 10\b/);
  });

  it('enforces Week 2 LOD cap (MAX_ACTIVE_RAGDOLLS === 10) and dual static platforms (ARENA_PLATFORMS.length === 2)', () => {
    expect(MAX_ACTIVE_RAGDOLLS).toBe(10);
    expect(STRESS_DUMMY_COUNT).toBe(9);
    expect(STRESS_DUMMY_SPAWNS).toHaveLength(9);

    expect(ARENA_PLATFORMS).toHaveLength(2);
    for (const platform of ARENA_PLATFORMS) {
      expect(platform.width).toBeGreaterThan(0);
      expect(platform.height).toBeGreaterThan(0);
      expect(platform.centerX - platform.width * 0.5).toBeGreaterThan(1.0);
      expect(platform.centerX + platform.width * 0.5).toBeLessThan(ARENA_WIDTH_M - 1.0);
      expect(platform.centerY - platform.height * 0.5).toBeGreaterThan(1.0);
      expect(platform.centerY + platform.height * 0.5).toBeLessThan(ARENA_HEIGHT_M - 1.0);
    }
  });

  it('documents all 18 SFX/BGM files in CREDITS.md as Original/Owned and keeps public/assets/audio/*.mp3 <= 2.00 MB', () => {
    const creditsMd = rootConfigFiles['/CREDITS.md'];
    expect(creditsMd).toBeDefined();
    expect(creditsMd).toMatch(/Original\s*\/\s*Owned/i);

    const expectedAudioFiles = [
      'swing_knight_sword.mp3',
      'swing_war_hammer.mp3',
      'swing_long_spear.mp3',
      'swing_frying_pan.mp3',
      'swing_laser_sword.mp3',
      'swing_grenade_launcher.mp3',
      'hit.mp3',
      'death.mp3',
      'pickup.mp3',
      'player_hurt.mp3',
      'ui_click.mp3',
      'wave_start.mp3',
      'boss_spawn.mp3',
      'draft_open.mp3',
      'draft_pick.mp3',
      'victory.mp3',
      'game_over.mp3',
      'bgm.mp3',
    ] as const;

    const fs = getBuiltinModule<NodeFsBuiltin>('node:fs');
    const path = getBuiltinModule<NodePathBuiltin>('node:path');
    const proc = getNodeProcess();

    const audioDir = path.resolve(proc.cwd(), 'public', 'assets', 'audio');
    expect(fs.existsSync(audioDir)).toBe(true);

    let totalBytes = 0;
    for (const fileName of expectedAudioFiles) {
      expect(creditsMd).toContain(fileName);
      const fullPath = path.join(audioDir, fileName);
      expect(fs.existsSync(fullPath), `Missing audio asset: ${fullPath}`).toBe(true);
      const stats = fs.statSync(fullPath);
      expect(stats.size).toBeGreaterThan(0);
      totalBytes += stats.size;
    }

    const mp3Files = fs
      .readdirSync(audioDir)
      .filter((name: string) => name.toLowerCase().endsWith('.mp3'));
    expect(mp3Files.length).toBeGreaterThanOrEqual(expectedAudioFiles.length);
    expect(totalBytes).toBeLessThanOrEqual(2 * 1024 * 1024);
  });

  it('isolates howler inside src/audio/AudioManager.ts with zero direct howler imports in src/scenes/ArenaScene.ts', () => {
    const arenaSceneSource = sceneFiles['/src/scenes/ArenaScene.ts'];
    expect(arenaSceneSource).toBeDefined();
    expect(arenaSceneSource).not.toMatch(/\bhowler\b/i);
  });
});
