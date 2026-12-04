# WEEK 2 GATE REPORT — RAGDOLL RIFT

**Date:** 2026-12-04  
**Phase State (`Context.md` §0):** `WEEK 3 — Enemies & Waves (Phase 2: Combat & Juice)` *(Week 2 GO signed off on 2026-12-04; advancing to Week 3)*

---

## 0. WEEK 1 RESOLUTIONS CONFIRMATION (C1–C5)
- [ ] C1: Portal A/B cover tool checked. Result: `PENDING_USER_PORTAL_LOGIN` *(CrazyGames Developer Portal docs confirm `Experiments -> New experiment -> Covers` exists; interactive developer account login required to confirm account tab availability)*. Plan B documented in `BACKLOG.md` §2 (external `?utm_campaign=thumb_a|b|c` CTR pre-test in Weeks 11–13 + 14-day Monday `06:00 UTC` manual cover rotation).
- [x] C2: `src/config/strings.ts` contains EN only (ASCII printable only, verified by `tests/architecture.test.ts`). ES/VI logged in `BACKLOG.md` §3.
- [x] C3: Cloudflare Worker deployed (`https://wobble-brawl-telemetry.wobble-brawl.workers.dev`, Cron `0 0 * * *`). `POST /v1/events` returns `200` (`{"ok":true,"accepted":1}`). Test event `session_start` verified in remote D1 (`wobble_brawl_telemetry`, `database_id: 25801720-3535-41a7-9cf6-d2f9e3d5ac05`). Local `npm run typecheck:worker` exits `0` and `tests/worker.test.ts` passes (`7/7`).
- [x] C4: `dist/` size breakdown logged — Atlas: `0.00 MB` *(procedural PixiJS v8 `Graphics` + runtime particle texture)*, Audio: `0.00 MB` *(Howler.js in JS bundle; CC0 SFX/BGM scheduled for Week 4)*, Code/Fonts + Engine (`index.html`, `pixi.js` v8, `planck`, `howler`, TS app): `0.84 MB` (`878,257` bytes / `0.8376 MB`). Total: **`0.84 MB`** (`<= 3.00 MB` budget).
- [x] C5: Baseline FPS measured on dev machine (spec: `11th Gen Intel(R) Core(TM) i5-1155G7 @ 2.50GHz`, `15.8 GB RAM`, Google Chrome `158.0.8127.89`): **`60.06 FPS`** (`?stress=10`, 10 active ragdolls).

---

## 1. Game Title & Trademark Check
- Final Title: **`Ragdoll Rift`** *(Switched from working title `Wobble Brawl: Rogue Arena` in Week 1 due to exact iOS App Store / `itch.io` common-law overlap)* — Verified clear of standalone commercial game matches on CrazyGames, Poki, Steam, Apple App Store, Google Play, and USPTO/WIPO.
- Backup names ready: **`Joints & Jabs`** *(listed in `Context.md` §13)*.

---

## 2. Ragdoll Prototype (`Planck.js`)
- Joint stability (`RevoluteJoint` + `collisionFilter`): **PASS**
  - 6 dynamic bodies per ragdoll (`head`, `torso`, `leftArm`, `rightArm`, `leftLeg`, `rightLeg`) + `bullet: true` on `torso` and optional `weaponBody` (`WeldJoint`).
  - Negative `filterGroupIndex = -fighterId` suppresses self-collision across all parts.
  - `MAX_ACTIVE_RAGDOLLS = 10` enforced in `src/core/PhysicsWorld.ts` (`1` player + up to `9` enemies = `60` ragdoll bodies + `1` weapon = `61` dynamic bodies + `6` static arena/platform bodies = `67` total world bodies).
- Combat swing & balance feel (10-min continuous test): **PASS**
  - `tests/physics.test.ts` executes a continuous **`36,000`-step (10 minutes at 60Hz)** simulation covering left/right movement, wall contact, jumping onto both left and right static platforms, 360-degree weapon swings, collisions (`totalKnockCount > 0`), and periodic 240-step idle settle checkpoints.
  - All `36,000` steps pass with finite coordinates/angles, zero joint explosion (`dist < 2.5 m` limbs / `< 3.0 m` weapon), zero wall/floor/platform tunneling, no jitter (`linearSpeed < 0.25 m/s`, `|angVel| < 0.5 rad/s`), and upright recovery (`|torsoAngle| < 0.25 rad`).
  - Verification suite totals: `npm run typecheck` (`0` errors), `npm run typecheck:worker` (`0` errors), `npm test` (`4` files, `33/33` tests pass). Zero `pixi.js` or `CrazyGames` imports in `src/core/`.
- Notes / tuning applied:
  - Added left (`x = 7.5m, y = 4.05m`) and right (`x = 22.5m, y = 4.05m`) jumpable static platforms (`6.0m x 0.5m`, tagged `part: 'ground'`) rendered via `PALETTE` with zero hot-path allocations.
  - Added upward contact normal check (`GROUND_CONTACT_MIN_NORMAL_Y = 0.25` with `pointCount > 0` guard) in `hasGroundContact()` so platform undersides/sides do not grant jumps.
  - Enabled `bullet: true` on `torso`, added `enforceBoundaryContainment()` (`MAX_BODY_SPEED_MPS = 24`), and extended outer static wall/floor/ceiling boxes (`OUTER_WALL_EXTENT_M = 4.0`) to eliminate tunneling under strong knockback.
  - Replaced `getLinearVelocityFromWorldPoint()` in `resolvePendingImpacts()` with inline scalar velocity math (zero `Vec2` allocations).
  - Added `KeyR` arena reset (`resetArena()`, `fixedTimestep.reset()`, `arenaScene.resetEffects()`) outside `onFixedStep`, `?stress=10` stress-test mode, and `390x844` mobile HUD scaling polish.

---

## 3. Build Size (`npm run build` → `dist/`)
- Actual: **`0.84 MB`** (`878,257` bytes / `0.8376 MB`) (Target: `<= 3.00 MB`)
- Within budget: **YES**
- Chunk breakdown:
  - `dist/index.html`: `865 B` (`0.43 kB` gzip)
  - `dist/assets/index-B-txd2s4.js`: `595,280 B` (`163.66 kB` gzip)
  - `dist/assets/WebGLRenderer-BH5wb7rt.js`: `76,509 B` (`20.91 kB` gzip)
  - `dist/assets/WebGPURenderer-CBIi7i4C.js`: `61,487 B` (`17.60 kB` gzip)
  - `dist/assets/RenderTargetSystem-BwdRW3R_.js`: `54,416 B` (`14.97 kB` gzip)
  - `dist/assets/browserAll-DB_har_s.js`: `44,018 B` (`11.43 kB` gzip)
  - `dist/assets/CanvasRenderer-BmCOFg0D.js`: `17,802 B` (`5.96 kB` gzip)
  - `dist/assets/webworkerAll-CdMDjxll.js`: `15,488 B` (`4.78 kB` gzip)
  - `dist/assets/getTexelRangeRects-Kriu9Hma.js`: `11,488 B` (`3.01 kB` gzip)
  - `dist/assets/Filter-DRYzMx8R.js`: `904 B` (`0.47 kB` gzip)
- If NO, action taken: N/A (well under `3.00 MB` budget).

---

## 4. Stress Test FPS (10 active ragdolls + continuous impacts)
Measured against production preview build at `http://localhost:4173/?stress=10` (`activeRagdolls = 10`, `bodyCount = 67` = `60` ragdoll bodies + `1` weapon + `6` static bodies, `stressMode = true`) over `10.5s` of `requestAnimationFrame` timestamps per tier while driving continuous player movement, jumps, and swings:

- **Dev Machine Baseline** (Google Chrome `158.0.8127.89`, `1280x720`, `DPR 1`): **`60.06 FPS`** (`avg 16.65 ms`, `p95 16.80 ms`, `p99 16.90 ms`, `max 16.90 ms`, `631` frames, `0` errors) — Target: `>= 58 FPS` (**PASS**)
- **Chrome DevTools 4x CPU Throttle** (`Emulation.setCPUThrottlingRate({ rate: 4 })`, `1280x720`): **`60.06 FPS`** (`avg 16.65 ms`, `p95 16.80 ms`, `p99 16.80 ms`, `max 16.90 ms`, `0` frames `> 50 ms`, `0` errors) — Target: `>= 55 FPS` & no frame `> 50 ms` (**PASS**)
- **Mobile / iOS Safari Emulation** (`390x844`, `DPR 1.5`, `hasTouch: true`, iOS 17.5 Safari UA): **`60.06 FPS`** (`avg 16.65 ms`, `p95 16.80 ms`, `p99 16.90 ms`, `max 17.00 ms`, `631` frames, `0` errors) — Target: `>= 50 FPS` (**PASS** — physical iPhone SE / iPhone 12 Safari hardware `NOT TESTED YET` on Windows host)

### Cross-Browser & Mobile Touch Matrix (`http://localhost:4173/` & `?stress=10`)
- **Google Chrome (`158.0.8127.89`):**
  - Desktop `1280x720` (default & `?stress=10`): `0` console/page errors, zero scrollbars, non-blank canvas, left & right platforms rendered, `fixedSteps` advancing, `activeRagdolls = 4` (`31` bodies) default / `10` (`67` bodies) stress, `KeyR` reset verified (`playerX` returned within `0.056m` of `6.0m`).
  - Mobile Touch `390x844` (`DPR 1.5`, `hasTouch: true`, default & `?stress=10`): `0` console/page errors, `document.documentElement.clientHeight === 844` (`100dvh`), zero scrollbars, touch drag switches bottom HUD to mobile hint, platforms & ragdolls rendered cleanly.
- **Microsoft Edge (`158.0.4370.45`):**
  - Desktop `1280x720` (default & `?stress=10`): `0` console/page errors, zero scrollbars, non-blank canvas, left & right platforms rendered, `fixedSteps` advancing, `activeRagdolls = 4` / `10`, `KeyR` reset verified (`0.056m` of `6.0m`).
  - Mobile Touch `390x844` (`DPR 1.5`, `hasTouch: true`, default & `?stress=10`): `0` console/page errors, `document.documentElement.clientHeight === 844` (`100dvh`), zero scrollbars, touch drag switches bottom HUD to mobile hint.
- **Mozilla Firefox:** `NOT INSTALLED ON HOST` (`firefox.exe` absent in standard installation paths and Playwright cache).

---

## 5. Assets Sourced (Week 1–2 minimum)
- SFX count: `0` files *(Howler.js bundled; 5 CC0 SFX from Freesound scheduled for Week 4 per `Context.md` §4 & §13)*
- BGM count: `0` loops *(1 CC0/Pixabay loop scheduled for Week 4 per `Context.md` §4 & §13)*
- Character/weapon assets: Procedural PixiJS v8 vector `Graphics` + runtime-generated particle texture (`src/scenes/ArenaScene.ts`); self-drawn PNG `@2x` texture atlases scheduled for Week 3+.

---

## 6. Blockers / Open Questions
1. **`Lộ trình.md` Checklist Updated:** Week 2 checklist, Phase Overview (`P1` → `✅ Hoàn thành`, `P2` → `🟨 Đang làm`), and all 3 Week 2 Gate criteria have been updated in `d:\wobble-brawl\Lộ trình.md`.
2. **Firefox & Physical iOS Device:** Mozilla Firefox is not installed on this Windows host (`NOT INSTALLED ON HOST`), and physical iPhone SE / iPhone 12 Safari testing requires macOS/iOS hardware (covered via Chrome `390x844` `DPR 1.5` touch + iOS Safari UA emulation).
3. **CrazyGames Portal C1 Check:** `Experiments -> Covers` availability on the developer account remains `PENDING_USER_PORTAL_LOGIN` (Plan B documented and ready in `BACKLOG.md`).
4. **Phase & Git Sign-Off:** User signed off **GO** on 2026-12-04; `Context.md` §0 advanced to `WEEK 3 — Enemies & Waves (Phase 2: Combat & Juice)` and Week 2 committed & pushed to `origin/main`.

---

## 7. Gate Decision
**→ PROCEED TO WEEK 3 (GO — USER SIGNED OFF 2026-12-04)**

*All Week 2 technical criteria met (`Planck.js` 36,000-step 10-min simulation PASS, `dist/` = `0.84 MB <= 3.00 MB`, 10-ragdoll 3-tier FPS = `60.06 / 60.06 / 60.06 FPS`, 0 console/page errors across Chrome & Edge Desktop/Mobile). User confirmed GO; `Context.md` §0 updated to `WEEK 3`.*

Sign-off: Technical Gate Verified (`Antigravity Week 2 Team`) & User GO Sign-Off, 2026-12-04
