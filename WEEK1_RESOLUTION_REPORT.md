# WEEK 1 RESOLUTION REPORT
**Ngày:** 04/12/2026

## C1: Trademark & Portal A/B
- Final title: `Ragdoll Rift` *(switched from working title `Wobble Brawl: Rogue Arena` due to iOS App Store / `itch.io` overlap; verified clear of standalone commercial game matches on CrazyGames, Poki, Steam, App Store, and Google Play)*.
- Portal A/B tool: `PENDING_USER_PORTAL_LOGIN` (CrazyGames docs confirm `Experiments -> New experiment -> Covers` exists; requires user developer portal login to verify account availability).
- Plan B ghi vào `BACKLOG.md`: Yes (external `?utm_campaign=thumb_a|b|c` CTR pre-test + 14-day Monday `06:00 UTC` manual cover rotation).

## C2: Language Scope
- `src/config/strings.ts`: EN only: Yes (verified by `tests/architecture.test.ts`)
- ES/VI trong `BACKLOG.md`: Yes (deferred to Post-Full Launch)

## C3: Telemetry Backend
- Scaffolded locally (`workers/telemetry-worker.ts`, `workers/schema.sql`, `workers/wrangler.toml`, `workers/tsconfig.json`): Yes (`tsc -p workers/tsconfig.json --noEmit` exits 0; `tests/worker.test.ts` 7/7 pass against strict mock `D1Database`).
- Cloudflare Worker deployed (live): No — **Unauthenticated external step** (requires `npx wrangler login`, `npx wrangler d1 create wobble_brawl_telemetry`, updating `database_id` in `workers/wrangler.toml`, `npx wrangler d1 execute ... --remote --file=workers/schema.sql`, and `npx wrangler deploy -c workers/wrangler.toml`).
- D1 table created (live): No — local `workers/schema.sql` ready; remote creation pending `wrangler login`.
- Test `POST /v1/events`: `200 OK` locally in `tests/worker.test.ts` (live `curl` test pending deploy).

## C4: Bundle Size Breakdown
- Atlas: `0.00 MB` *(procedural PixiJS v8 `Graphics` + runtime particle texture; PNG atlases scheduled for Week 2+)*
- Audio: `0.00 MB` *(Howler.js bundled in JS; 5 CC0 SFX + 1 BGM scheduled for Week 4)*
- Code/Fonts + Engine (PixiJS v8, Planck.js, Howler.js, TS app, `index.html`): `0.83 MB` (`872,713` bytes; main chunk `589,723 B` / `161.86 kB` gzip + renderer chunks `282,112 B` + `index.html` `878 B`)
- **Total:** **`0.83 MB`** (Target `<= 3.00 MB` — **PASS**)

## C5: Baseline FPS
- Dev machine: 11th Gen Intel(R) Core(TM) i5-1155G7 @ 2.50GHz, 15.8 GB RAM, Chromium `158.0.8127.89` (Playwright)
- FPS measured (10s `requestAnimationFrame`): **`60.12 FPS`** (Target `>= 58 FPS` — **PASS**; `p95` `16.8 ms`, max steady frame `18.0 ms`)
- 4x throttle (CDP `Emulation.setCPUThrottlingRate` = 4, 10s): **`60.01 FPS`** (Target `>= 55 FPS` — **PASS**; max steady frame `33.3 ms <= 50 ms`)
- Mobile emulation (`390×844`, `hasTouch: true`): **`59.9 FPS`**, 0 console errors, 0 page errors, `100dvh` zero scrollbars.

## Ragdoll Status
- Stability: **PASS** (`tests/physics.test.ts` 600-step 10s idle simulation passes with finite coords, `|torsoAngle| < 0.25 rad`, zero joint explosion, per-fighter negative `filterGroupIndex` preventing self-collision, and left-wall repeated-jump regression verified `< 6.0m`).
- Feel: **PASS (Technical Prototype — Pending User Hands-on Playtest)** — WASD/Arrows + cheat-stiffness (`0.1s` +30% hip torque), auto-standup (`< 30°` torso angle), 60Hz Fixed Timestep (`144Hz`/`165Hz` safe + `NaN`/`Infinity` guarded), accumulator-safe 50ms Hit-Stop, and weapon swing knockback across all 3 stationary dummies verified in Vitest and Playwright Desktop/Mobile (`dummyKnockTotal: 1`, 0 console errors, 0 page errors).

## Unauthenticated External Steps Required from User
1. **GitHub Remote Push:** Create private GitHub repository `wobble-brawl`, commit Week 1 changes, and run `git remote add origin <url> && git push -u origin main` (note: MinGit is installed via WinGet at `%LOCALAPPDATA%\Microsoft\WinGet\Packages\Git.MinGit_Microsoft.Winget.Source_8wekyb3d8bbwe\cmd\git.exe`; restart shell or add to PATH).
2. **Cloudflare D1 & Worker Deployment:** Run `npx wrangler login`, `npx wrangler d1 create wobble_brawl_telemetry`, paste the returned `database_id` into `workers/wrangler.toml`, run `npx wrangler d1 execute wobble_brawl_telemetry --remote --file=workers/schema.sql`, deploy with `npx wrangler deploy -c workers/wrangler.toml`, and smoke-test `POST /v1/events` with `curl`.
3. **CrazyGames Developer Portal Check:** Log in to `https://developer.crazygames.com/` to verify whether `Experiments -> Covers` is available on your account *(Final title `Ragdoll Rift` confirmed by user)*.

## Next Steps
- [ ] User hands-on playtest in `d:\wobble-brawl` (`npm run dev` or `npm run preview`) and approval before advancing `Context.md` §0 from `WEEK 1` to `WEEK 2`.
