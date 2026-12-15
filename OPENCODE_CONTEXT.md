# OPENCODE_CONTEXT.md — Ragdoll Rift handoff (PvP Pivot Active — Gate P0 & P1 Closed `2026-12-15`)

> Current state (`2026-12-15`): **Gate P0 & P1 closed & pushed** (`26/26` Vitest files / `195/195` tests, clean `dist/` build). Next phase: **P2/P3 (Combat 3-Beat Polish & Art Sync)**.
> Pivoted from legacy PvE roguelite waves to **2D Physics PvP Arena Brawler** (**12 weapons** with Normal Skill + Ultimate + 3-beat `SkillChoreography`, **4 multi-route maps** `54–56m × 22–23m` with timed `MapEvents`, **Local 2P / VS AI (`BotAi` 3 difficulties + 1-click Quick Play) / Training (`TrainingToolbar` + `TrainingDummy`) / Online PvP DO**).
> Read `AGENTS.md` and `Context.md` first. Reply in Vietnamese to the user, keep answers short with clickable `file:///` links, and NEVER run `git commit` or `git push` unless the user says "go chốt ...".

## 1. Project
- **Ragdoll Rift** (formerly "Wobble Brawl: Rogue Arena"): 2D ragdoll-physics roguelite brawler for **CrazyGames** (web, desktop + mobile).
- Stack (locked): TypeScript strict + Vite (`base: './'`), `pixi.js` v8, `planck` (Box2D), `howler`, Cloudflare Worker + D1 telemetry. **No Matter.js.**
- **Repo**: `https://github.com/trnhatminh2007-cmyk/ragdoll-rift.git`, branch `main`, last pushed commit `6f63adc` (end of Week 7).
- Live telemetry Worker: `https://wobble-brawl-telemetry.wobble-brawl.workers.dev` (D1 `wobble_brawl_telemetry`).

## 2. Hard rules from the user (never break)
1. **Work one week at a time.** Move to the next week only when every task of the current week is done, error-free and working. Week 9 (telemetry + CrazyManager SDK v3 + final QA + submission assets) is the next phase; start it only when the user asks.
2. Stop at each week gate and wait for the user to playtest and say **"go chốt tuần N"**. Only then: update `Context.md` §0 phase, tick `Lộ trình.md`, run `trail build`, commit, push.
3. **Week 7 is closed as a recorded deviation** (`6f63adc`): the 6–8 blind-tester gate was never run. Do not claim the Playtest 1 gate passed; `playtests/week7_feedback.md` §11 records it. Week 8 work is uncommitted until the user says "go chốt tuần 8".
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
src/gameplay/                WaveManager, WaveTypes, WeaponSystem, UpgradeSystem, MetaProgression
src/platform/SaveStorage.ts  safe localStorage adapter (CrazyGames SDK.data deferred to Week 9)
src/config/settings.ts       Week 8 accessibility settings + key remap validation
src/ui/MetaShopModal.ts      Week 8 meta shop (4 stats x 5 levels, 6 weapons, try-before-buy)
src/ui/SettingsModal.ts      Week 8 colorblind / SFX / BGM / mute / key remap UI
src/audio/AudioManager.ts    Howler wrapper (outside core/gameplay)
src/scenes/ArenaScene.ts     PixiJS render, HUD, VFX
src/ui/DraftModal.ts         Week 5 card draft modal (PixiJS)
src/ui/ModeSelect.ts         Week 6 1P/Versus/Co-op overlay
src/playtest/PlaytestLog.ts  Week 7 local-only playtest metrics (`?playtest=1`)
tests/                       Vitest (15 files)
workers/                     Cloudflare telemetry worker + schema.sql
BALANCE.md  BUILD_LOG.md  BACKLOG.md  CREDITS.md  WEEK1_RESOLUTION_REPORT.md  WEEK2_GATE_REPORT.md
```
Query modes: default combat Wave 1–10, `?stress=10`, `?mode=sandbox`, `?stress=wave10`, `?play=1p|versus|coop`, `?playtest=1&label=T1` (playtest log, inert without the param), `?touch=1` (force touch HUD for QA).
Trailcode is installed: prefer `trail ask "<question>" --source`, `trail skeleton <file>`, `trail callers <symbol>` over reading whole files (`AGENTS.md` has the instructions). Run `trail build` after big edits.

## 5. Week status
| Week | Status |
|---|---|
| 1–6 | Done, user signed off, pushed (`6135a69`) |
| 7 Playtest 1 | Closed as **deviation** (`6f63adc`); gate data still unproven |
| **8 Meta + Accessibility** | ✅ Closed `2026-12-06` — meta shop, accessibility, Playtest 1 fixes, CrazyGames-quality pass |
| 9+ | Not started (SDK, launch — see `Lộ trình.md`) |

### Week 6 scope (closed)
- Local 2P: P2 keyboard (Arrows + Enter), Versus Best-of-3 (`DuelManager`), Co-op Survival, shared screen, mode select 1P/Versus/Co-op, 2P hidden on touch-only devices.
- PvP is keyboard-only: both fighters auto-aim; `Tab` optionally hands the mouse to P1 (`mouseOwner 0|1`). P2 never uses the mouse.
- Playtest fixes: swing contact window + chip damage when the blade already touches a target (`SWING_CONTACT_*`), begin-contact→sweep promotion for PvP players, crowd shove, hit-stop 70/105 ms, stronger impact shake, PvP i-frames 0.12 s.
- Mobile: touch drag-aim now snaps to the nearest enemy within ±12° (`AIM_ASSIST_MAX_RAD`).
- Verified `2026-12-05`: `typecheck` + `typecheck:worker` clean, `vitest` **14 files / 104 tests**, `build` **762 kB**, live Versus/Co-op/1P smoke tests, 0 console errors.

### Week 7 prep (closed as deviation)
- [x] `playtests/week7_feedback.md` template (roster, per-session metrics, gate table, complaints/praise, fix plan).
- [x] `playtests/week7_script.md` 15-minute facilitator script (60 s no-rules window, First Input Latency, verbatim questions).
- [x] `playtests/recruit_post.md` VN/EN recruiting copy + host steps (Netlify Drop / itch.io).
- [x] Demo build verified: `npm run build` → `npm run preview` served `?play=1p`.
- [x] Local playtest log `src/playtest/PlaytestLog.ts`: `?playtest=1&label=T1` records first-input latency, max wave, per-wave duration, deaths/restarts, playtime, avg FPS; writes `localStorage['ragdoll.playtest.sessions.v1']` (last 20 sessions); "Playtest log" button appears from the first gameplay frame (F9 toggles the panel); inert without the query param. Worker endpoint exists but is not called yet.
- [x] AI smoke tests recorded in `playtests/week7_feedback.md` §10 (not gate data): desktop soft-lock (Wave 1 231s) and mobile portrait broken. Hotfixes applied: anti-stall clear after 20s without a kill, platform-drop commitment + stuck-hop for ground enemies/boss, `RotateOverlay` blocks touch portrait play, Draft modal accepts `Digit3`/`Numpad3` and uses a darker backdrop, fixed mobile `ATTACK`/`JUMP` buttons with one-frame auto-aim (`?touch=1` forces the touch HUD for QA), 3s spawn grace, immediate weapon-pill highlight, heal popup `+HP`, and the playtest button visible during play.
- [ ] Recruit 6–8 testers (4 desktop, 2–4 mobile, not close friends) — user task. If fewer, run a 3–4 tester mini-playtest and mark the deviation in the log.
- [ ] Execute sessions, fill the log, run the Gate Decision (≥ 50% Yes, Wave 1–2 dropout < 45%, latency ≤ 5 s).
- Verified `2026-12-05`: `typecheck` + `typecheck:worker` clean, `vitest` **18 files / 120 tests**, `build` **775 kB**, production preview `?play=1p&playtest=1` shows the Playtest-log button from the first frame, HP stays 100 through the 3s grace window, rotate overlay toggles under forced portrait+touch, `?touch=1` shows the fixed ATTACK/JUMP buttons, 0 console errors.

### Week 8 scope (✅ closed `2026-12-06`)
- **Meta shop** `src/gameplay/MetaProgression.ts` + `src/ui/MetaShopModal.ts`: 4 permanent stats (Max HP, Swing Force, Stun Resist, Gold Gain) x 5 levels with rising costs; 6 weapons (3 starters free, `frying_pan` 200, `laser_sword` 350, `grenade_launcher` 600); try-before-you-buy grants one trial run immediately (real rewarded ad wired in Week 9).
- **Persistence** `src/platform/SaveStorage.ts`: safe `localStorage` adapter with versioned keys; `MetaProgression` itself is pure (raw string in/out), real `CrazyGames.SDK.data` wiring deferred to Week 9.
- **Accessibility** `src/config/settings.ts` + `src/ui/SettingsModal.ts`: colorblind palettes (default/deuteranopia/tritanopia), separate SFX/BGM sliders, master mute, desktop key remap that rejects reserved `B`/`O`/`1–6` and duplicate bindings.
- **Playtest 1 fixes**: B5 spawn moved to open pocket (`PLAYER_SPAWN_X_M = 4.0`, co-op `2.0`, versus `26.0`) plus `PLAYER_JUMP_IMPULSE` 84 → 88; B6 gold/XP HUD, damaged-only enemy HP bars (border + redraw fix), i-frame alpha blink, 6 s onboarding hint; B7 swing-speed damage bonus capped at +25% and impact smoke reduced to 1–2 puffs at 0.38 alpha.
- **AI-QA follow-up (2026-12-06, not gate data)**: Playtest log now reveals on `?playtest=1` from the first frame and survives clipboard denial (textarea + honest Copy status); control hints say `1-6` and mention click-to-swing; touch builds show the mobile hint instead of desktop keys; short landscape onboarding moved below the top HUD; Versus/Co-op onboarding is mode-specific; Settings mute label reads ON = muted, reserved-key (`M`, `Space`) validation + conflict message actually render, and duplicate repair no longer picks reserved `O`. Remaining P2s (Escape pause, meta gold outside shop, real-device touch) are Week 9+ / unproven.
- **Loadout**: `WeaponSystem.setLoadout` only exposes owned/trial weapons; slot hotkeys 1–6; restart refreshes the loadout and spends the trial.
- Tests: `tests/week8-meta-accessibility.test.ts` (16 tests) covers meta economy/save, settings normalization, loadout usability, damage cap and spawn placement.
- **Phase 3 audio + juice (2026-12-06)**: audio regenerated at 44.1 kHz and MP3-encoded via the `audio` script (`ffmpeg-static`, dev-only): 18 files / 379,342 B, BGM is now a 45 s 24-bar loop. Six per-weapon swing SFX via `WEAPON_SWING_SFX`; new `player_hurt` / `wave_start` / `boss_spawn` / `draft_open` / `draft_pick` / `victory` / `game_over` cues with per-event throttles; `playSfx` still creates no `AudioContext` before the first gesture. HUD: Rift wave banner with per-wave titles + flavour, tiered damage numbers (light < 8 / normal / heavy >= 25 / crit), damage-ghost HP bar, coin pop, wave badge. Draft cadence pulled forward to Waves 1/3/5/7 so a run has a build before the first boss.
- Verified `2026-12-06` (Phase 2): `typecheck` + `typecheck:worker` clean, `vitest` **19 files / 136 tests**, `build` **810 kB** (`playtests/ragdoll-rift-demo.zip` rebuilt, 724 kB).
- Verified `2026-12-06` (Phase 3): `typecheck` + `typecheck:worker` clean, `vitest` **136/136**, `build` **3,471,771 B / 3.311 MiB**, live run requested all 18 MP3 only after the first gesture, Wave 1 clear opened the draft and `Digit1` advanced to Wave 2 at 60.1 FPS with 0 console errors/warnings.
- Verified `2026-12-06` (Phase 4 + close): short-landscape HUD re-stacked (HP bar below the title, wave badge/gold below HP, bottom hint dropped on short landscape, pre-unlock audio prompt under the mute button), wave banner anchored below the measured dock bottom on desktop; exact screenshots in `marketing/screenshots/` (`01-1p-1280x720.jpg`, `02-2p-versus-1280x720.jpg`, `03-mobile-844x390.jpg`); `SUBMISSION_PREP.md` mobile controls synced; final `build` **3,472,232 B / 3.311 MiB**; `vitest` 136/136; `typecheck` + `typecheck:worker` clean.

### Week 5 scope (archive)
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
1. `Context.md` §0 `Current Phase` → next week; update the phase test in `tests/architecture.test.ts` (it currently expects `WEEK 8`, not `WEEK 9`).
2. Tick the week's checklist and Phase Overview in `Lộ trình.md`.
3. `npm run typecheck`, `npm test`, `npm run build`, `trail build`.
4. `git add -A`, commit with `[FEAT] ...`, `git push origin main`.

## 8. Known gotchas
- Two Week 3 sims are slow; use `--no-file-parallelism` or expect timeouts under load.
- Chrome remote debugging from the `browser` subagent fails with 403; use Playwright MCP.
- Dev server on 5173 may already be running; use 4173 for preview.
- Playwright MCP can only save files under its own `.playwright-mcp` output root.
