# OPENCODE_CONTEXT.md — Ragdoll Rift handoff (Week 5 done, Week 6 next)

> Written 2026-12-05 so another agent (opencode) can continue while the Antigravity `/teamwork` quota recovers.
> Read this file first, then `Context.md` (spec, source of truth) and `Lộ trình.md` (roadmap). Reply in Vietnamese to the user.

## 1. Project
- **Ragdoll Rift** (formerly "Wobble Brawl: Rogue Arena"): 2D ragdoll-physics roguelite brawler for **CrazyGames** (web, desktop + mobile).
- Stack (locked): TypeScript strict + Vite (`base: './'`), `pixi.js` v8, `planck` (Box2D), `howler`, Cloudflare Worker + D1 telemetry. **No Matter.js.**
- **Repo**: `https://github.com/trnhatminh2007-cmyk/ragdoll-rift.git`, branch `main`, last pushed commit `0cc1f49` (end of Week 5 + 3-tier stress FPS log).
- Live telemetry Worker: `https://wobble-brawl-telemetry.wobble-brawl.workers.dev` (D1 `wobble_brawl_telemetry`).

## 2. Hard rules from the user (never break)
1. **Work one week at a time.** Move to the next week only when every task of the current week is done, error-free and working. Week 6 is the current phase — start it only when the user says so.
2. Stop at each week gate and wait for the user to playtest and say **"go chốt tuần N"**. Only then: update `Context.md` §0 phase, tick `Lộ trình.md`, run `trail build`, commit, push.
3. **Week 5 is closed and pushed** (`2621948`, then `0cc1f49` for the FPS log). Don't touch `Context.md` §0 until Week 6 is signed off.
4. Scope lock: max **16 upgrade cards**, EN-only strings, no online multiplayer, new ideas go to `BACKLOG.md`.
5. Keep answers short. Give file links. Don't dump long logs.

## 3. Architecture rules (checked by `tests/architecture.test.ts`)
- `src/core/` and `src/gameplay/` must **not** import `pixi.js`, `howler`, `AudioManager` or `CrazyGames`, and must not reference `STRINGS` or hardcode UI copy.
- Zero allocation in hot paths (`step`, `update`, `render`): reuse scratch vectors and `ObjectPool`.
- All UI strings live in `src/config/strings.ts`, ASCII English only.
- Physics runs only in the 60 Hz fixed-timestep accumulator. Planck bodies are destroyed outside `world.step()`.
- PEGI 12: no red blood. Colorblind palette (player cyan/gold, enemies orange/purple). Assets via relative `./assets/...`.
- `MAX_ACTIVE_RAGDOLLS = 10`. Budgets: `dist/` ≤ 3.00 MB until Week 8, audio ≤ 2.00 MB.

## 4. Layout
```
src/main.ts                  boot, fixed-step loop, wires systems
src/config/constants.ts      all tuning + archetypes + card/boss constants
src/config/strings.ts        EN UI strings
src/core/                    PhysicsWorld, RagdollFactory, InputManager, FixedTimestep, ObjectPool
src/gameplay/                WaveManager, WaveTypes, WeaponSystem, UpgradeSystem
src/audio/AudioManager.ts    Howler wrapper (outside core/gameplay)
src/scenes/ArenaScene.ts     PixiJS render, HUD, VFX
src/ui/DraftModal.ts         Week 5 card draft modal (PixiJS)
tests/                       Vitest (12 files)
workers/                     Cloudflare telemetry worker + schema.sql
BALANCE.md  BUILD_LOG.md  BACKLOG.md  CREDITS.md  WEEK1_RESOLUTION_REPORT.md  WEEK2_GATE_REPORT.md
```
Query modes: default combat Wave 1–10, `?stress=10`, `?mode=sandbox`, `?stress=wave10`.
Trailcode is installed: prefer `trail ask "<question>" --source`, `trail skeleton <file>`, `trail callers <symbol>` over reading whole files (`AGENTS.md` has the instructions). Run `trail build` after big edits.

## 5. Week status
| Week | Status |
|---|---|
| 1–5 | Done, user signed off, pushed (`2621948`) |
| **6 2P Local & Mobile Touch** | **Current phase, not started** |
| 7+ | Not started (playtests, SDK, launch — see `Lộ trình.md`) |

### Week 5 scope (approved plan)
1. **16 stackable cards** (max 3 stacks each) in `src/gameplay/UpgradeSystem.ts`:
   - Offense 6: Giant Weapon, Split Strike, Crit Lifesteal, Chain Lightning, Crit Rate +15%, Explosive Kills.
   - Defense 5: Kinetic Shield, Max HP +30%, HP Regen, Damage Reduction, Revive (1 per run).
   - Utility 5: Low Gravity, Extra Jump, Cooldown -20%, Magnet, XP/Gold +50%.
   - Draft 1-of-3 after waves 2, 4, 6, 8 (`RunState = 'drafting'` pauses physics/spawns). Pity: after 3 drafts with no Defense card, the 4th guarantees one. Reroll max 1 per draft (Week 9 will hook Rewarded Ad; grant immediately in dev).
2. **Draft Modal UI** `src/ui/DraftModal.ts`: 3 cards, fly-in, hover, click/tap + keys 1/2/3, Reroll button, touch targets ≥ 48×48 px with ≥ 12 px spacing, sounds via `AudioManager`.
3. **Bosses**: Wave 5 `boss_golem` (HP 500, mass ×5, armor plating, Slam + Charge) and Wave 10 `boss_dragon` (HP 1500, flying, Fireball via `ObjectPool` + Dive + Roar stun ~0.8 s). All attacks have a 0.5 s color-flash telegraph.
4. **Balance**: automated 5-run boss simulation (win rate band 40%–80%) and `BALANCE.md` update.

### What is already done (verified just now)
- Milestone 1 (cards, pity, reroll, `UpgradeModifiers`) — done.
- Milestone 2 (card effects + boss mechanics in `PhysicsWorld.ts`, `WaveManager.ts`, `WaveTypes.ts`, `RagdollFactory.ts`; `BALANCE.md`) — done.
- Milestone 3 code exists: `src/ui/DraftModal.ts` (~800 lines) is created and wired into `ArenaScene.ts` (`showDraftModal`, `hideDraftModal`, `hitTest`, layout, update) and `main.ts` (`UpgradeSystem` instance, `getCardStackCount`).
- 2026-12-05 verification: `npm run typecheck` + `typecheck:worker` 0 errors, `vitest` **13 files / 86 tests pass** (new `week5-draft-ui` 6 tests), `npm run build` **1.466 MiB**. Live preview: default combat + draft after Wave 2 (physics paused while drafting; pointer + keyboard pick applied a card and advanced the wave), 0 console errors. `?stress=wave10` measured with Playwright Chromium 158: **60.11 FPS Dev / 60.03 FPS 4x CPU throttle / 60.10 FPS Mobile 390x844 DPR 1.5 emulated** (10 s rAF, max frame 17.8 / 33.2 / 16.9 ms, 0 frames >50 ms), 72 bodies / 10 ragdolls, Fireball pool peaked at 2 then recycled to 0. `DraftModal.triggerPick` now rejects non-integer slot indices.

### Week 5 close-out
1. ~~Review M3 integration end to end~~ — verified in code + integration test (trigger waves, pause, pick modifiers, reroll cap, keyboard, touch layout, `R` reset via `startRun()` → `upgradeSystem.reset()`).
2. ~~Write `tests/week5-draft-ui.test.ts`~~ — done (6 tests).
3. ~~Architecture assertion for `UpgradeSystem.ts`~~ — explicit test added in `tests/architecture.test.ts`.
4. ~~Live verification~~ — done with Playwright Chromium 158.0.8127.108 on `?stress=wave10` (10 s rAF): **Tier 1 60.11 FPS**, **Tier 2 4x throttle 60.03 FPS**, **Tier 3 Mobile 390x844 DPR 1.5 60.10 FPS**, 0 frames >50 ms, Fireball pool peaks at 2 then recycles to 0, 0 console/page errors. All within C5 thresholds (≥58 / ≥55 / ≥50).
5. Build size confirmed 1.466 MiB ≤ 3.00 MB; old modes (`?stress=10`, `?mode=sandbox`) confirmed working.
6. ~~Update `BALANCE.md` / `BUILD_LOG.md`~~ — Week 5 FPS line now has the 3-tier numbers; balance numbers unchanged.
7. **Week 5 closed and pushed** (`2621948`) after the user said "go chốt tuần 5". Current phase is `WEEK 6`; start Week 6 only when the user asks.

## 6. Commands (Windows PowerShell 5.1: no `&&`, no `head`)
```powershell
npm run typecheck ; npm run typecheck:worker
npx vitest run --no-file-parallelism      # parallel run may hit 5 s timeouts on heavy sims
npm run build                              # check dist size
npm run dev -- --port 5173 --strictPort    # dev server
npm run preview -- --port 4173             # preview of dist/
trail build                                # refresh code map after big changes
```
`git` may not be on PATH. If missing use:
`$env:LOCALAPPDATA\Microsoft\WinGet\Packages\Git.MinGit_Microsoft.Winget.Source_8wekyb3d8bbwe\cmd\git.exe`
and set `$env:GIT_TERMINAL_PROMPT="0"` (GitHub login is already cached by Git Credential Manager).
`Lộ trình.md` has a non-ASCII name; if it ever shows as deleted run `git -c core.quotepath=false checkout HEAD -- "Lộ trình.md"`.

## 7. Closing a week (only after the user says "go chốt tuần N")
1. `Context.md` §0 `Current Phase` → next week; update the phase test in `tests/architecture.test.ts` (it currently expects `WEEK 6`, not `WEEK 7`).
2. Tick the week's checklist and Phase Overview in `Lộ trình.md`.
3. `npm run typecheck`, `npm test`, `npm run build`, `trail build`.
4. `git add -A`, commit with `[FEAT] ...`, `git push origin main`.

## 8. Known gotchas
- Two Week 3 sims are slow; use `--no-file-parallelism` or expect timeouts under load.
- Chrome remote debugging from the `browser` subagent fails with 403; use Playwright MCP.
- Dev server on 5173 may already be running; use 4173 for preview.
- Playwright MCP can only save files under its own `.playwright-mcp` output root.
