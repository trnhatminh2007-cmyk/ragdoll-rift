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
  DUEL_WINS_NEEDED,
  MAX_ACTIVE_RAGDOLLS,
} from '../src/config/constants';
import {
  FREE_WEAPON_IDS,
  WEAPON_SLOT_ORDER,
  WEAPONS,
} from '../src/config/weapons';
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

const allSourceFiles = import.meta.glob<string>('/src/**/*.ts', {
  query: '?raw',
  import: 'default',
  eager: true,
});

const rootConfigFiles = import.meta.glob<string>(
  [
    '/tsconfig.json',
    '/workers/tsconfig.json',
    '/vite.config.ts',
    '/CREDITS.md',
  ],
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
  { label: 'AudioManager', regex: /\bAudioManager\b/ },
  { label: 'CrazyGames', regex: /\bCrazyGames\b/ },
  { label: 'matter-js', regex: /\bmatter-js\b/i },
  { label: 'WebSocket', regex: /\bWebSocket\b/ },
];

/** Extracts quoted string literals while skipping comments/import specifiers. */
function extractStringLiterals(source: string): string[] {
  const literals: string[] = [];
  const len = source.length;
  let i = 0;
  let lastWord = '';
  let inImportOrExportStatement = false;
  const braceDepthStack: number[] = [];

  const isIdentChar = (ch: string): boolean => /[A-Za-z0-9_$]/.test(ch);

  while (i < len) {
    const ch = source[i];
    const next = i + 1 < len ? source[i + 1] : '';

    if (ch === '/' && next === '/') {
      i += 2;
      while (i < len && source[i] !== '\n') i += 1;
      continue;
    }
    if (ch === '/' && next === '*') {
      i += 2;
      while (i + 1 < len && !(source[i] === '*' && source[i + 1] === '/')) {
        i += 1;
      }
      i += 2;
      continue;
    }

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
            if (segment.length > 0) literals.push(segment);
            braceDepthStack.push(0);
            i += 2;
            break;
          }
          if (tc === '`') {
            if (segment.length > 0) literals.push(segment);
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

    if (isIdentChar(ch)) {
      let end = i + 1;
      while (end < len && isIdentChar(source[end])) end += 1;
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
      i += 1;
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
          if (segment.length > 0) literals.push(segment);
          braceDepthStack.push(0);
          i += 2;
          break;
        }
        if (tc === '`') {
          if (segment.length > 0) literals.push(segment);
          i += 1;
          break;
        }
        segment += tc;
        i += 1;
      }
      lastWord = '';
      continue;
    }

    if (!/\s/.test(ch)) lastWord = '';
    i += 1;
  }

  return literals;
}

describe('Architecture & Decoupling Guardrails (PvP-only)', () => {
  it('discovers all src/core, src/gameplay and src/config TypeScript modules', () => {
    expect(Object.keys(coreFiles).length).toBeGreaterThanOrEqual(5);
    expect(Object.keys(gameplayFiles).length).toBeGreaterThanOrEqual(2);
    expect(Object.keys(configFiles).length).toBeGreaterThanOrEqual(3);
  });

  it('enforces zero pixi/howler/AudioManager/CrazyGames/matter/WebSocket refs in core, gameplay and config', () => {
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

  it('keeps PvE systems out of the source tree entirely', () => {
    const bannedPaths = [
      '/src/gameplay/WaveManager.ts',
      '/src/gameplay/WaveTypes.ts',
      '/src/gameplay/UpgradeSystem.ts',
      '/src/gameplay/MetaProgression.ts',
      '/src/core/EnemyAI.ts',
      '/src/core/UpgradeState.ts',
      '/src/ui/DraftModal.ts',
      '/src/ui/MetaShopModal.ts',
      '/src/playtest/PlaytestLog.ts',
    ];
    for (const banned of bannedPaths) {
      expect(allSourceFiles[banned], `${banned} must be deleted`).toBeUndefined();
    }
    const bannedIdentifiers = [
      'WaveManager',
      'WaveTypes',
      'UpgradeSystem',
      'MetaProgression',
      'EnemyAI',
      'DraftModal',
      'MetaShopModal',
      'PlaytestLog',
    ];
    for (const [filePath, source] of Object.entries(allSourceFiles)) {
      for (const id of bannedIdentifiers) {
        expect(
          new RegExp(`\\b${id}\\b`).test(source),
          `Removed PvE system "${id}" still referenced in ${filePath}`,
        ).toBe(false);
      }
    }
  });

  it('enforces "strict": true, noUnusedLocals and noUnusedParameters in both tsconfigs', () => {
    const appTsconfig = JSON.parse(rootConfigFiles['/tsconfig.json'] ?? '{}') as {
      compilerOptions?: {
        strict?: boolean;
        noUnusedLocals?: boolean;
        noUnusedParameters?: boolean;
      };
    };
    const workerTsconfig = JSON.parse(
      rootConfigFiles['/workers/tsconfig.json'] ?? '{}',
    ) as {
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

  it("enforces base: './' in vite.config.ts for relative CrazyGames paths", () => {
    expect(rootConfigFiles['/vite.config.ts']).toMatch(/base:\s*['"]\.\/['"]/);
  });

  it('keeps src/config/strings.ts English-only ASCII and free of PvE copy', () => {
    const keys = Object.keys(STRINGS);
    expect(keys.length).toBeGreaterThan(0);
    for (const key of keys) {
      expect(key).not.toMatch(/(?:^|_)(?:ES|VI)(?:$|_)/i);
    }
    const stringsSource = configFiles['/src/config/strings.ts'];
    expect(stringsSource).toBeDefined();
    expect(stringsSource).not.toMatch(/\b(?:es|vi)\s*:/i);
    // Removed PvE copy must not linger.
    expect(stringsSource).not.toMatch(/\b(?:boss|draft|gold|shop)\b/i);
    expect(stringsSource).not.toMatch(/\bHUD_WAVE\b/);

    const allValues: string[] = [];
    for (const value of Object.values(STRINGS)) {
      expect(typeof value).toBe('string');
      allValues.push(value as string);
    }
    for (const value of allValues) {
      expect(value.trim().length).toBeGreaterThan(0);
      expect(value).toMatch(/^[\x20-\x7E]+$/);
    }

    expect(STRINGS.TITLE).toBe('Ragdoll Rift');
    expect(STRINGS.HUD_FPS).toBe('FPS');
    expect(STRINGS.DUEL_P1).toBe('P1');
    expect(STRINGS.DUEL_P2).toBe('P2');
    expect(STRINGS.HOME_HUB_LOCAL).toContain('LOCAL 2P');
    expect(STRINGS.HOME_HUB_ONLINE).toContain('ONLINE PVP');
    expect(STRINGS.HUD_MUTE_ON).toBe('Audio: OFF [M]');
    expect(STRINGS.HUD_MUTE_OFF).toBe('Audio: ON [M]');
    expect(STRINGS.CRIT_POPUP_PREFIX).toBe('CRIT ');

    const decoupledModules = { ...coreFiles, ...gameplayFiles };
    for (const [filePath, source] of Object.entries(decoupledModules)) {
      expect(source, `STRINGS leaked into ${filePath}`).not.toMatch(/\bSTRINGS\b/);
      const stringLiterals = extractStringLiterals(source);
      for (const literal of stringLiterals) {
        const trimmed = literal.trim();
        if (trimmed.length === 0) continue;
        for (const uiCopy of allValues) {
          const trimmedCopy = uiCopy.trim();
          // Single-character separators ("-") are impossible to attribute to
          // UI copy and would match unrelated literals.
          if (trimmedCopy.length < 3) continue;
          expect(
            trimmed.includes(trimmedCopy),
            `Hardcoded UI string "${trimmedCopy}" leaked into "${trimmed}" in ${filePath}`,
          ).toBe(false);
        }
      }
    }
  }, 30_000);

  it('keeps twelve weapons with four free starters and eight ad unlocks', () => {
    expect(WEAPON_SLOT_ORDER).toHaveLength(12);
    expect(Object.keys(WEAPONS)).toHaveLength(12);
    expect(FREE_WEAPON_IDS).toHaveLength(4);
    expect(WEAPON_SLOT_ORDER.filter((id) => WEAPONS[id].unlock === 'ad')).toHaveLength(8);
    for (const id of WEAPON_SLOT_ORDER) {
      const def = WEAPONS[id];
      expect(def.id).toBe(id);
      expect(def.damage).toBeGreaterThan(0);
      expect(def.reachM).toBeGreaterThan(0);
      expect(def.hitCooldownSec).toBeGreaterThan(0);
      expect(def.skillCooldownSec).toBeGreaterThan(0);
    }
    expect(DUEL_WINS_NEEDED).toBe(2);
  });

  it('enforces the ragdoll cap and the two static platforms', () => {
    expect(MAX_ACTIVE_RAGDOLLS).toBe(10);
    expect(ARENA_PLATFORMS).toHaveLength(2);
    for (const platform of ARENA_PLATFORMS) {
      expect(platform.width).toBeGreaterThan(0);
      expect(platform.height).toBeGreaterThan(0);
      expect(platform.centerX - platform.width * 0.5).toBeGreaterThan(1.0);
      expect(platform.centerX + platform.width * 0.5).toBeLessThan(
        ARENA_WIDTH_M - 1.0,
      );
      expect(platform.centerY - platform.height * 0.5).toBeGreaterThan(1.0);
      expect(platform.centerY + platform.height * 0.5).toBeLessThan(
        ARENA_HEIGHT_M - 1.0,
      );
    }
  });

  it('documents the 18 SFX/BGM files and keeps public/assets/audio/*.mp3 <= 2.00 MB', () => {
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
      'ultimate_ready.mp3',
      'ultimate_cast.mp3',
      'round_start.mp3',
      'ko.mp3',
      'bgm.mp3',
      'bgm_menu.mp3',
      'bgm_rift_colosseum.mp3',
      'bgm_sky_bridges.mp3',
      'bgm_magma_foundry.mp3',
      'bgm_cyber_lab.mp3',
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
      expect(fs.existsSync(fullPath), `Missing audio asset: ${fullPath}`).toBe(
        true,
      );
      totalBytes += fs.statSync(fullPath).size;
    }
    expect(totalBytes).toBeLessThanOrEqual(2 * 1024 * 1024);
  });

  it('isolates howler inside src/audio/AudioManager.ts', () => {
    const arenaSceneSource = allSourceFiles['/src/scenes/ArenaScene.ts'];
    expect(arenaSceneSource).toBeDefined();
    expect(arenaSceneSource).not.toMatch(/\bhowler\b/i);
  });

  it('keeps every src/**/*.ts module <= 1500 lines and main.ts <= 60', () => {
    const overBudget: string[] = [];
    for (const [filePath, source] of Object.entries(allSourceFiles)) {
      const lines = source.split('\n').length;
      if (lines > 1500) overBudget.push(`${filePath} (${lines})`);
    }
    expect(overBudget, 'god files over the 1500-line budget').toEqual([]);

    const mainSource = allSourceFiles['/src/main.ts'];
    expect(mainSource).toBeDefined();
    expect(mainSource.split('\n').length).toBeLessThanOrEqual(60);
    expect(mainSource).toContain('GameSessionController');
  });

  it('keeps the PvP modules wired (duel, input, physics, HUD, net boundary)', () => {
    const expectedModules = [
      '/src/gameplay/DuelManager.ts',
      '/src/gameplay/WeaponSystem.ts',
      '/src/gameplay/WeaponUnlocks.ts',
      '/src/gameplay/LoadoutState.ts',
      '/src/config/weapons.ts',
      '/src/core/PhysicsWorld.ts',
      '/src/core/InputManager.ts',
      '/src/core/CombatResolver.ts',
      '/src/core/ArenaHazards.ts',
      '/src/ui/CombatHud.ts',
      '/src/ui/HomeHubOverlay.ts',
      '/src/ui/ArmoryModal.ts',
      '/src/ui/LoadoutScreen.ts',
      '/src/ui/PauseModal.ts',
      '/src/scenes/ArenaScene.ts',
      '/src/scenes/FighterRenderer.ts',
      '/src/scenes/VfxRenderer.ts',
      '/src/app/GameSessionController.ts',
      '/src/app/CombatLoop.ts',
      '/src/app/CombatBuffers.ts',
      '/src/app/worldOptions.ts',
      '/src/sdk/CrazyManager.ts',
      '/src/sdk/Telemetry.ts',
    ];
    for (const modulePath of expectedModules) {
      expect(allSourceFiles[modulePath], `missing ${modulePath}`).toBeDefined();
    }

    const controller = allSourceFiles['/src/app/GameSessionController.ts'];
    expect(controller).toContain('new CrazyManager()');
    expect(controller).toContain('new Telemetry(');
    expect(controller).not.toMatch(/\bwindow\.CrazyGames\b/);
  });
});
