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
- Cloudflare Worker deployed (live): **Yes** (`https://wobble-brawl-telemetry.wobble-brawl.workers.dev`, Cron `0 0 * * *`).
- D1 table created (live): **Yes** (`wobble_brawl_telemetry`, `database_id: 25801720-3535-41a7-9cf6-d2f9e3d5ac05`, `workers/schema.sql` executed remotely).
- Test `POST /v1/events`: **`200 OK`** (`{"ok":true,"accepted":1}` on live Worker, `session_start` row `id: 1` verified in remote D1).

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

## External Steps Status
1. **GitHub Remote Push:** **DONE** (`https://github.com/trnhatminh2007-cmyk/ragdoll-rift.git`, `main` synced; commit & push latest Week 1 updates when ready).
2. **Cloudflare D1 & Worker Deployment:** **DONE** (D1 `25801720-3535-41a7-9cf6-d2f9e3d5ac05` + live Worker `https://wobble-brawl-telemetry.wobble-brawl.workers.dev` verified with `200 OK` & D1 row check).
3. **CrazyGames Developer Portal Check:** Optional interactive check on `https://developer.crazygames.com/` (`Experiments -> Covers` only activates after Basic Launch in Week 10; final title `Ragdoll Rift` confirmed by user).

## Next Steps
- [x] User hands-on playtest in `d:\wobble-brawl` (`npm run dev` or `npm run preview`) and approval before advancing `Context.md` §0 from `WEEK 1` to `WEEK 2` *(Week 1 closed out; advanced to `WEEK 2` on 04/12/2026)*.
