# Week 8 — AI QA triage (2026-12-06)

Three AI runs were used as **reference QA only** (not Gate data, same rule as Week 7 §11):

- **Gemini web** — public Netlify link, blind first-time player.
- **OpenCode browser agent** — local `vite preview`, `?play=1p&playtest=1&label=AI_W8`.
- **Antigravity Playwright** — local preview, real viewports + screenshots.

Verdicts were mixed (`FAIL` on the opencode run because screenshots/clipboard were blocked; `PASS tạm` on the two Playwright/Gemini-style runs). Nothing here changes the "Week 7 = recorded deviation" status.

## Fixed in this pass

| Reported issue | Source | Fix |
|---|---|---|
| Playtest log missing / hard to find | Gemini, opencode | `installPlaytestLog` now calls `revealCollectUi()` on load, so the button exists from the first frame on `?playtest=1` (still inert on normal builds). Root URLs without `?playtest=1` intentionally have no log. |
| `Copy` throws `NotAllowedError` and still says "Copied" | opencode | `copyText` falls back to a selected textarea + `execCommand('copy')`; the button shows `Copied` only on success, otherwise `Select the text, then Ctrl+C`. |
| Footer says `1-3 weapons`, game has `1-6`; click-to-swing not mentioned | Gemini | `MODE_SELECT_P1_KEYS`, `CONTROLS_HINT_DESKTOP`, `CONTROLS_HINT_COMBAT_DESKTOP` updated to `1-6` + `Click / Drag: Swing`. |
| Mobile bottom bar shows desktop keys (`WASD / Mouse`) | opencode, Antigravity | `controlsText` now starts with `CONTROLS_HINT_MOBILE` on touch/forced-touch layouts. |
| Onboarding covers `Weapon:` / `Audio:` on short landscape screens | Antigravity | On `viewportHeight < 520`, the hint sits at 46% height instead of 24%, clear of the top HUD. |
| Versus shows "survive 10 waves" | Antigravity | Added `ONBOARDING_HINT_VERSUS` / `ONBOARDING_HINT_COOP`; selected from `isVersusMode` / `hasSecondPlayer`. |
| `Master Mute` shows ON while audio is on | Gemini, opencode | Toggle now reads `ON` when muted, `OFF` when audible. |
| Remap accepts `M` / `Space`; duplicate conflict gives no feedback | Gemini, Antigravity, opencode | `KeyM` reserved; `Space` only accepted for Jump; invalid/conflict message now renders (message had been hidden behind "Press key..."). Duplicate repair no longer picks reserved `KeyO`. |
| Playtest button overlapped `ATTACK` / audio prompt | Antigravity, opencode | Playtest wrapper now sits in the upper-right on touch layouts (clear of ATTACK/JUMP and the mute pill) and stays bottom-right on desktop. |
| `AudioContext was not allowed to start` in console | opencode | `AudioManager({ deferHowlInit: true })` in `main.ts` — Howls and `Howler.mute` are created only on the first unlock gesture, so boot creates no AudioContext. |
| Short-landscape weapon dock sat under the touch buttons | Antigravity | On `height < 500` landscape the dock is left-aligned inside the safe zone that ends before ATTACK/JUMP. |

## Not reproduced / environment

- **1 FPS while the OpenCode pane is backgrounded**, screenshot permission denial, 380 s "first input latency": harness issues, not game code. `first_input_latency` counts idle time before the tester touches input.
- **"Autoplay" on `label=AI_W8`**: no code path reads `label` beyond the log; likely the agent's own inputs or a stale tab.
- **`max_wave=4` vs overlay `Wave 5/10`**: `setWave()` runs every fixed step before `noteEnd()`, so it should match. Keep an eye on it in the next real session.
- **Canvas `Meta Shop [B]` click**: not reproduced by the other runs; restart/shop/settings all use the same Pixi `eventMode + hitArea` pattern that works for mute/weapon pills. Needs one real mobile tap to confirm (mobile has no keyboard fallback).

## Deferred (not Week 8)

- `Escape` pause menu / opening the shop mid-run — new feature, not a Week 8 fix.
- Showing meta gold outside the shop.
- Real-device mobile touch, audio, and console pass — still unproven.

## Verification after the fixes

- `npm run typecheck` + `npm run typecheck:worker` clean.
- `npx vitest run --no-file-parallelism`: **136/136 pass**.
- `npm run build`: **2.083 MiB** (includes the uncommitted weapon/arena art), demo zip **1,272,975 B**.
