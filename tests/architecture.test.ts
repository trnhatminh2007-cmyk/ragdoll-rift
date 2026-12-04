/// <reference types="vite/client" />
import { describe, expect, it } from 'vitest';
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

const configFiles = import.meta.glob<string>('/src/config/**/*.ts', {
  query: '?raw',
  import: 'default',
  eager: true,
});

const rootConfigFiles = import.meta.glob<string>(
  ['/tsconfig.json', '/workers/tsconfig.json', '/vite.config.ts', '/Context.md'],
  {
    query: '?raw',
    import: 'default',
    eager: true,
  },
);

const PROHIBITED_IMPORT_PATTERNS: readonly { label: string; regex: RegExp }[] = [
  { label: 'pixi.js', regex: /\bpixi\.js\b/i },
  { label: 'pixi-filters', regex: /\bpixi-filters\b/i },
  { label: 'howler', regex: /\bhowler\b/i },
  { label: 'CrazyGames', regex: /\bCrazyGames\b/ },
  { label: 'matter-js', regex: /\bmatter-js\b/i },
];

describe('Architecture & Decoupling Guardrails', () => {
  it('discovers all src/core and src/config TypeScript modules', () => {
    expect(Object.keys(coreFiles).length).toBeGreaterThanOrEqual(5);
    expect(Object.keys(configFiles).length).toBeGreaterThanOrEqual(2);
  });

  it('enforces zero pixi.js, pixi-filters, howler, CrazyGames, or matter-js references in src/core/ and src/config/', () => {
    const allModules = { ...coreFiles, ...configFiles };
    for (const [filePath, source] of Object.entries(allModules)) {
      for (const { label, regex } of PROHIBITED_IMPORT_PATTERNS) {
        expect(
          regex.test(source),
          `Prohibited reference "${label}" found in ${filePath}`,
        ).toBe(false);
      }
    }
  });

  it('enforces "strict": true in tsconfig.json and workers/tsconfig.json', () => {
    const appTsconfigRaw = rootConfigFiles['/tsconfig.json'];
    const workerTsconfigRaw = rootConfigFiles['/workers/tsconfig.json'];

    expect(appTsconfigRaw).toBeDefined();
    expect(workerTsconfigRaw).toBeDefined();

    const appTsconfig = JSON.parse(appTsconfigRaw) as {
      compilerOptions?: { strict?: boolean; noUnusedLocals?: boolean; noUnusedParameters?: boolean };
    };
    const workerTsconfig = JSON.parse(workerTsconfigRaw) as {
      compilerOptions?: { strict?: boolean; noUnusedLocals?: boolean; noUnusedParameters?: boolean };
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

  it('keeps src/config/strings.ts English-only with no ES/VI localization keys or UI copy leaks in src/core/', () => {
    const keys = Object.keys(STRINGS);
    expect(keys.length).toBeGreaterThan(0);

    for (const key of keys) {
      expect(key).not.toMatch(/(?:^|_)(?:ES|VI)(?:$|_)/i);
    }

    const stringsSource = configFiles['/src/config/strings.ts'];
    expect(stringsSource).toBeDefined();
    expect(stringsSource).not.toMatch(/\b(?:es|vi)\s*:/i);

    const allValues = Object.values(STRINGS);
    for (const value of allValues) {
      expect(typeof value).toBe('string');
      expect(value.trim().length).toBeGreaterThan(0);
      // ASCII printable characters only for Week 1 EN-only dictionary (no Vietnamese/Spanish diacritics)
      expect(value).toMatch(/^[\x20-\x7E]+$/);
    }

    expect(STRINGS.TITLE).toBe('Ragdoll Rift');
    expect(STRINGS.HUD_FPS).toBe('FPS');
    expect(STRINGS.HUD_WAVE).toContain('Wave 1');
    expect(STRINGS.HUD_DUMMIES_KNOCKED).toBe('Dummies Knocked');

    // Ensure none of the UI copy strings are hardcoded inside src/core/
    for (const [filePath, source] of Object.entries(coreFiles)) {
      for (const uiCopy of allValues) {
        expect(
          source.includes(uiCopy),
          `Hardcoded UI string "${uiCopy}" leaked into ${filePath}`,
        ).toBe(false);
      }
      expect(source).not.toMatch(/\bSTRINGS\b/);
    }
  });

  it('tracks Context.md §0 at WEEK 3 after Week 2 Gate GO (not WEEK 4 yet)', () => {
    const contextMd = rootConfigFiles['/Context.md'];
    expect(contextMd).toBeDefined();
    expect(contextMd).toMatch(/\*\*Current Phase:\*\*\s*`WEEK 3\b/);
    expect(contextMd).not.toMatch(/\*\*Current Phase:\*\*\s*`WEEK 4\b/);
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
});
