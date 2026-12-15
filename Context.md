```markdown
# MASTER PROJECT SPECIFICATION & ANTIGRAVITY RULES
## Project: "Ragdoll Rift" (Locked Title — Switched from Working Title "Wobble Brawl: Rogue Arena" in Week 1)
## Target Platform: CrazyGames (Desktop Web & Mobile Web Homepage)
## Timeline: 14 Weeks (11 Weeks Active Dev/Playtest + 3 Weeks Platform Review/Launch)
## Spec Version: V3.2 (Execution-Ready — Green Lit)

---

## 0. ACTIVE PROJECT STATE (CHECK BEFORE EVERY TASK)
- **Current Phase:** `PvP Launch Roadmap — Gate P0 & P1 Closed (2026-12-15) -> Next: P2/P3 Combat 3-Beat Polish & Art Sync`
- **Current Build Scope:** **Ragdoll Rift** 2D physics PvP arena brawler featuring **12 weapons** (primary + Skill + Ultimate with 3-beat `SkillChoreography`), **4 themed maps** (`rift_colosseum`, `sky_bridges`, `magma_foundry`, `cyber_lab`) with timed `MapEvents`, **Local 2P**, **1P VS AI** (`BotAi` easy/normal/hard + 1-click Quick Play), **Training Mode** (`TrainingToolbar` + `TrainingDummy`), dedicated projectile/map sprites & 31 audio `.mp3` assets, and **Online PvP Worker/DO**.
- **Gate P1 Verified:** `typecheck` + `typecheck:worker` 0 errors, `vitest` **26/26 files / 195/195 tests pass**, `vite build` clean.
- **Historical Archive:** Legacy Week 1–8 PvE roguelite wave survival was replaced by the PvP pivot on `2026-12-08+`; `SUBMISSION_PREP.md` will be rewritten for PvP at Gate P6 before CrazyGames submission.

---

## 1. ANTIGRAVITY AGENT WORKFLOW & CODING RULES
1. **Strict Decoupling:** Keep physics (`src/core/`), gameplay logic (`src/gameplay/`), PixiJS rendering (`src/scenes/`, `src/ui/`), platform SDK (`src/sdk/CrazyManager.ts`), and analytics (`src/sdk/Telemetry.ts`) isolated. Never import `pixi.js` or `CrazyGames` inside physics or gameplay state modules.
2. **TypeScript Strictness:** Enforce `"strict": true`. Avoid `any` except on global `window.CrazyGames` typings.
3. **Zero-Allocation Hot Paths:** Never allocate objects, arrays, closures, or vectors (`new Vec2()`, `{}`) inside `fixedStep()`, `update()`, or `render()` loops. Reuse pre-allocated scratch vectors and `ObjectPool`.
4. **Externalized Strings:** Put all UI strings in `src/config/strings.ts`. Never hardcode user-facing text inside scenes or modals.
5. **Pre-Completion Verification:** Before marking any task done:
   - Run `tsc --noEmit` with zero errors.
   - Confirm physics updates run exclusively inside the 60Hz Fixed Timestep Accumulator.
   - Verify both Desktop (Mouse/Keyboard) and Mobile (Touch) input paths function without console errors.

---

## 2. LOCKED TECH STACK & DIRECTORY STRUCTURE
- **Language & Bundler:** TypeScript + Vite (`base: './'`)
- **2D WebGL Renderer:** `pixi.js` (v8) + `pixi-filters`
- **2D Physics Engine:** **`planck`** (`Planck.js` — Box2D JS port)
  - **PROHIBITED:** **Do NOT use `Matter.js`** (soft spring constraints cause rubbery, unstable ragdoll joints).
  - **Contingency Backup:** Switch to `@dimforge/rapier2d-compat` (WASM) only if `Planck.js` fails the Week 1–2 stability test.
- **Audio Engine:** `howler` (`Howler.js`)
- **Telemetry Backend:** Cloudflare Worker + Cloudflare D1 (SQLite)

```text
wobble-brawl/
├── CONTEXT.md                 # This unified master specification & ruleset
├── BACKLOG.md                 # Post-Full Launch ideas (ES/VI localization, extra content)
├── package.json
├── vite.config.ts             # Relative paths, asset size limits, console strip in prod
├── workers/
│   └── telemetry-worker.ts    # Cloudflare Worker + D1 ingestion & daily rollup cron
├── playtests/
│   ├── week7_feedback.md      # Blind Test 1 results
│   └── week10_feedback.md     # Blind Test 2 results
└── src/
    ├── main.ts                # Boot sequence, SDK init, 60Hz Fixed Timestep loop
    ├── config/
    │   ├── constants.ts       # Physics LOD caps, colorblind palette, weapon & card stats
    │   └── strings.ts         # English (EN) UI dictionary only
    ├── core/
    │   ├── PhysicsWorld.ts    # Planck.js world, collision filters, accumulator-safe Hit-Stop
    │   ├── RagdollFactory.ts  # 6-body ragdoll builder (RevoluteJoints + balance motors)
    │   ├── ObjectPool.ts      # Generic zero-GC pool (projectiles, particles, popups)
    │   └── InputManager.ts    # Unified Desktop (Mouse/WASD/Arrows) & Mobile Dual-Joystick
    ├── gameplay/
    │   ├── WaveManager.ts     # Waves 1–10 spawning, supply drops, Mini-Bosses (Wave 5 & 10)
    │   ├── UpgradeSystem.ts   # 16 stackable Roguelite cards + 1-of-3 draft
    │   ├── WeaponSystem.ts    # 6 weapons, swing physics, ±12° magnetic aim-assist (touch)
    │   └── MetaProgression.ts # 4 permanent upgrades, gold economy, safe persistence
    ├── ui/
    │   ├── HUD.ts             # HP bars, wave counter, SFX/BGM sliders, mobile virtual pads
    │   ├── DraftModal.ts      # 3-card selection + Rewarded Reroll
    │   ├── GameOverModal.ts   # Revive (Wave 4+ only), x2 Gold, Restart, Leaderboard
    │   └── MetaShopModal.ts   # Stat upgrades, weapon unlock/equip, Try-Before-You-Buy
    ├── sdk/
    │   ├── CrazyManager.ts    # Isolated CrazyGames SDK v3 wrapper
    │   └── Telemetry.ts       # 15s batched event queue + navigator.sendBeacon flush
    └── scenes/
        └── ArenaScene.ts      # Main gameplay orchestrator & PixiJS stage

```

---

## 3. LOCKED WEEK 1 RESOLUTIONS (C1 – C5)

1. **C1 — Thumbnail A/B Testing & Plan B:** Check CrazyGames Developer Portal Cover Image tools on Day 1. If automated A/B testing is unavailable on new accounts, pre-test CTR externally (`?utm_campaign=thumb_a|b|c`) across Reddit/TikTok/Discord during Weeks 11–13 and rotate cover images manually every 14 days (Mondays `06:00 UTC`) post-launch to compare Portal *Impressions-to-Plays*.
2. **C2 — Language Scope:** **English (`EN`) ONLY** in `src/config/strings.ts` for MVP. Defer `ES` and `VI` to `BACKLOG.md` post-Full Launch.
3. **C3 — Telemetry Backend Spec:** Self-hosted **Cloudflare Worker + D1** (`POST /v1/events`). Client queues events in memory and flushes every `15s` via `fetch` or on `visibilitychange` (`hidden`) via `navigator.sendBeacon`. Store raw events (`session_id`, `build_ver`, `device`, `utm_source`, `event_name`, `props_json`, `created_at`) for `30 days`, rolling up daily funnels via Cron Trigger at `00:00 UTC`.
4. **C4 — Bundle Size Budget (`dist/`):**
   - **Final Production Cap:** `≤ 8.00 MB` (well below CrazyGames' `20 MB` Mobile Homepage limit).
   - **Week 2 Prototype Cap:** `≤ 3.00 MB`.
   - **Allocation:** With `Planck.js` (~0.2 MB), reserve `≤ 4.50 MB` for Texture Atlases (`@1.5x` WebP/PNG), `≤ 2.00 MB` for Audio (`.ogg`/`.mp3` 96kbps mono), and `≤ 1.30 MB` for code/fonts. (If switching to `Rapier.js` WASM ~1.2–1.5 MB, trim Texture Atlases to `≤ 3.60 MB`).
5. **C5 — 3-Tier Performance Acceptance Criteria (Measured at Wave 10 Stress Test):**
   - **Tier 1 — Dev Baseline (i5/Ryzen 5, 16GB RAM, Chrome):** `≥ 58 FPS`
   - **Tier 2 — Low-End Web (Chrome DevTools 4x CPU Throttle — Celeron N4020 proxy):** `≥ 55 FPS` (no frame `> 50ms`)
   - **Tier 3 — Mobile Safari (iPhone SE / iPhone 12):** `≥ 50 FPS` (auto-disable `DropShadowFilter` and cap `devicePixelRatio` at `1.5` on iOS)

---

## 4. ASSET SOURCING PLAN (LOCKED)

All assets must come from approved sources. **Never** use assets with unclear licenses — CrazyGames will reject the game.

| Asset Type | Source | Format | License |
|---|---|---|---|
| **Characters / UI** | In-house 9-slice frames (`public/assets/ui/*.png`: `panel_frame`, `card_frame`, `btn_primary`, `btn_secondary`) + PixiJS procedural ragdolls | Transparent RGBA PNG + Runtime | Original / Owned |
| **Arena Props (6 sprites)** | In-house generated & flood-fill chroma-keyed (`public/assets/props/*.png`: `platform`, `bounce_pad`, `spike_pit`, `explosive_barrel`, `healing_apple`, `shockwave_bomb`) | Transparent RGBA PNG | Original / Owned |
| **Weapons (6 sprites)** | In-house generated & post-processed (`scripts/process-assets.mjs`, `public/assets/weapons/*.png`, `<= 512px`) | Transparent RGBA PNG | Original / Owned |
| **Arena Backdrop** | In-house generated & compressed (`public/assets/arena/arena_bg.webp`, `1920x1080`, `< 250 KB`) | WebP (q85) | Original / Owned |
| **CrazyGames Cover Art** | In-house generated & logo-composited (`marketing/covers/`, excluded from `public/` and `dist/`) | PNG (`16:9`, `3:4`, `1:1`) | Original / Owned |
| **VFX (7 sprite sheets + particles)** | In-house generated & grid-processed (`scripts/process-vfx.mjs`, `public/assets/vfx/*.png`) + PixiJS procedural particles | Transparent RGBA PNG + Runtime | Original / Owned |
| **SFX (5 files)** | Freesound.org (filter: CC0 only) / `scripts/generate-audio.mjs` | `.ogg` / `.mp3` / `.wav` | CC0 / Original / Owned |
| **BGM (1 loop)** | Free Music Archive or Pixabay Music / `scripts/generate-audio.mjs` | `.ogg` / `.mp3` / `.wav` | CC0 / Original / Owned |
| **Fonts** | Google Fonts (Inter or Rubik only) | `.woff2` | OFL |

**PROHIBITED:**
- Paid asset packs (even if affordable — creates license ambiguity for web distribution)
- Ripped assets from other games
- Assets with "free for non-commercial use only" licenses (CrazyGames runs ads = commercial use)
- Unvetted third-party AI assets with unclear licensing (only in-house generated + post-processed `Original / Owned` assets logged in `CREDITS.md` are permitted)

**Credit Requirements:** Any CC0 asset used must be logged in `CREDITS.md` with source URL. CrazyGames does not require it, but good practice and protects against future audit.

---

## 5. PHYSICS, RAGDOLL, MOBILE & ACCESSIBILITY ARCHITECTURE

1. **Fixed Timestep Loop (144Hz / 165Hz Safe):**
   - Lock physics to `FIXED_DT = 1000 / 60` (`16.6667ms`), clamp `rawDelta = Math.min(now - lastTime, 100)`, and step with `physicsWorld.step(FIXED_DT / 1000, 8, 3)`.

2. **Accumulator-Safe Hit-Stop:**
   - Maintain `hitStopRemainingMs`. When `> 0`, decrement by `rawDelta`, render camera shake, and **return early without adding `rawDelta` to `accumulator`**.

3. **Ragdoll Construction (`RagdollFactory.ts`):**
   - 6 dynamic bodies per fighter: `Head`, `Torso`, `LeftArm`, `RightArm` (weapon hand), `LeftLeg`, `RightLeg`.
   - Connect via **`planck.RevoluteJoint`** with `enableLimit: true` (anatomical angle limits) and `enableMotor: true` (low `maxMotorTorque` for upright balance).
   - Set `bullet: true` on fast weapons/projectiles.
   - Configure per-fighter `collisionFilter` (`categoryBits` / `maskBits`) so a ragdoll's own limbs never collide with each other.

4. **Physics LOD & Memory Caps:**
   - **Max Active Ragdolls:** `10` simultaneously (`≤ 60` bodies). Destroy defeated enemy bodies/joints after `1.5s` and convert to a fading static sprite.
   - **Cleanup & Pooling:** Recycle off-screen projectiles/debris beyond `cameraBounds + 100px`. Cap particles at `300` in a `PixiJS ParticleContainer`. Keep RAM `< 250 MB` and Draw Calls `< 80`.

5. **Mobile Web & iOS Safari (`InputManager.ts` + `CombatHud.ts`):**
   - Auto-enable touch controls on `pointerdown` with `pointerType === 'touch'` (Week 9 QA can force the layout with the dev-only `?touch=1` flag).
   - **Left 45% screen:** Floating movement/jump joystick (`60px` radius).
   - **Right 55% screen:** Dedicated `ATTACK` + `JUMP` thumb buttons (`48px` radius, `≥48 × 48 px` hit areas) with `±12°` magnetic aim-assist toward the nearest enemy / supply drop. The old drag-to-swing pad is gone; swinging is one tap.
   - **Top-right:** mute pill (no `[M]` keyboard suffix on touch) and a `56 × 56 px` Pause button (keyboard `Esc` / `P` on desktop). Pause opens the shared `PauseModal` (RESUME / RESTART / SETTINGS / HOME) and calls `CrazyManager.gameplayStop()`.
   - **Short landscape (844 × 390):** the weapon dock drops to the bottom band, capped at `160 px` per pill and inset so it never sits under `ATTACK`; the onboarding hint and controls line are hidden.
   - **Touch UI & iOS Fixes:** Minimum `48 × 48 px` buttons with `12 px` spacing. Use `height: 100dvh` + `visualViewport` resize listener; set `touch-action: none; user-select: none; -webkit-touch-callout: none;` on `html, body, canvas`; unlock `Howler.ctx.resume()` on first touch and fallback to `html5: true` on iOS if WebAudio conflicts occur.

6. **PEGI 12 & Accessibility:**
   - **Zero red blood/gore.** Use electric sparks, white impact smoke, armor shards, and geometric stars/confetti.
   - **Colorblind-Safe Palette:** Player in Cyan/Gold (`#00E5FF` / `#FFD54F`) with `3–4px` white outline; Enemies in Burnt Orange/Deep Purple (`#FF5722` / `#9C27B0`) with distinct overhead icons; Arena background in muted dark slate (`#1E2430`–`#2B3344`).
   - Provide separate **SFX** and **BGM** volume sliders, a master **Mute** button, and desktop **Key Remapping**.

---

## 6. LOCKED GAMEPLAY SCOPE (MVP)

- **Combat Loop (20–35s/Wave):** Physics weapon swinging in a 2D arena with hazards (spike pits, bounce pads, explosive barrels), supply drops every `12–15s` (healing apples, shockwave bombs), `40–60ms` crit hit-stop, and velocity-scaled camera shake.
- **Roguelite Run Loop (Waves 1–10, ~5–10 mins/run):**
  - **16 Stackable Upgrade Cards** (draft 1-of-3 every 2 waves): e.g., *Giant Weapon (+45% scale & knockback)*, *Split Strike x2*, *Low Gravity*, *Kinetic Reflect Shield*, *Crit Lifesteal*, *Chain Lightning Hammer*.
  - **2 Mini-Bosses:** Wave 5 and Wave 10 (high mass, armor plating, telegraphed heavy attacks).
- **Meta & Modes:**
  - **Meta Shop:** 4 permanent stat upgrades (`Max HP`, `Swing Force`, `Stun Resist`, `Gold Gain`) + 6 weapons (`Knight Sword`, `War Hammer`, `Long Spear`, `Frying Pan`, `Laser Sword`, `Grenade Launcher`).
  - **2P Local (Desktop Only):** Shared keyboard (`WASD` vs `Arrows`) for *Versus (Best of 3)* and *Co-op Survival* (hidden on mobile).
  - **Leaderboard:** Submit run score (wave reached + boss clear speed bonus) via `CrazyManager.submitHighScore()`.

---

## 7. CRAZYGAMES SDK V3 & MONETIZATION GUARDRAILS (`CrazyManager.ts`)

1. **SDK Lifecycle & QA Rules:**
   - Call `CrazyGames.SDK.game.loadingStart()` **before** awaiting `CrazyGames.SDK.init()`, and `loadingStop()` when ready.
   - Call `gameplayStart()` during active combat and `gameplayStop()` on pause, draft modal, shop, game over, or ad playback.
   - **Instant Entry:** Boot directly into the playable arena scene (`≤ 1` click to start fighting).
   - **Safe Storage:** Wrap all `localStorage` access in `try { ... } catch {}` (Incognito-safe) and sync saves via `CrazyGames.SDK.data`.
   - **Prohibited:** No custom Fullscreen button, no external ad SDKs (AdSense/Poki), no external links/socials, relative paths (`./assets/...`) only, and call `e.preventDefault()` on `Space` and `Arrow*` keys.

2. **Ad Pacing & Policy Compliance:**
   - **Expected Impressions:** `2–4` per session for average players; `6–9` for engaged multi-run players.
   - **Fail-Safe:** When `SDK.environment === 'disabled'` (Basic Launch) or AdBlock is active, grant rewards immediately (for rewarded) and execute `onDone()` without stalling. Enforce a `45s` timeout on all ad requests.
   - **Midgame Ads:** Never within the first `3 minutes` of a session; trigger only on **Restart** or **Boss Stage Transition**; never in Shop, Settings, or Main Menu.
   - **Rewarded Ads (4 Placements):**
     1. *Revive (100% HP + Rage):* Offer only from **Wave 4+** (max `1` per run) with an equal-size, equal-prominence `"Skip / Restart"` button. Never chain a Midgame ad directly before or after Revive.
     2. *Reroll Draft:* Refresh the 3 Roguelite cards (max `1` per draft).
     3. *Try Before You Buy:* Borrow an unowned VIP weapon for 1 run pre-match.
     4. *x2 Gold:* Double end-of-run gold (`2-minute` cooldown).

---

## 8. TELEMETRY SPECIFICATION (14 CUSTOM EVENTS — ZERO PII)

Use a random UUIDv4 `session_id` (no PII, GDPR/COPPA compliant):

| # | Event Name | Payload Properties | Purpose |
|---|---|---|---|
| 1 | `session_start` | `device_type`, `viewport`, `utm_source`, `lang` | Acquisition & device split |
| 2 | `first_input_latency` | `ms_since_ready` | Validate 5-second hook |
| 3 | `mode_selected` | `mode` (`1p_rogue` / `2p_versus` / `2p_coop`) | 2P Local adoption |
| 4 | `wave_start` | `run_id`, `wave_num`, `weapon_id`, `hp_pct` | Wave progression |
| 5 | `wave_clear` | `run_id`, `wave_num`, `duration_sec`, `damage_taken` | Pacing & difficulty balance |
| 6 | `player_death` | `run_id`, `wave_num`, `killer_type`, `cards_count` | Churn bottleneck detection |
| 7 | `card_offered` | `wave_num`, `card_ids` | Draft pool distribution |
| 8 | `card_selected` | `wave_num`, `picked_card_id`, `pick_time_ms` | Card balance (OP vs. unused) |
| 9 | `ad_rewarded_prompt` | `placement` (`revive` / `reroll` / `try_weapon` / `x2_gold`) | Rewarded funnel top |
| 10 | `ad_rewarded_action` | `placement`, `action` (`accepted` / `skipped`) | Opt-in conversion rate |
| 11 | `ad_midgame_result` | `trigger` (`restart` / `boss_clear`), `status` (`shown` / `error`) | Midgame fill & pacing |
| 12 | `meta_upgrade_bought` | `stat_name`, `new_level`, `gold_spent` | Gold economy tuning |
| 13 | `fps_degradation` | `avg_fps`, `wave_num`, `active_ragdolls` | Low-end LOD alert |
| 14 | `session_end` | `total_runs`, `max_wave`, `total_ads_watched` | Retention & ad yield summary |

### 8.1 Telemetry Privacy Note
- All events are anonymous (UUIDv4 `session_id`, no user identifier, no cookies, no fingerprinting).
- Add footer line in Main Menu: *"Anonymous gameplay analytics help improve the game. No personal data is collected."*
- If CrazyGames requires additional disclosure during review, add the same line to the game description on Portal.
- Retain raw event data for `30 days` only; aggregated funnels may be retained indefinitely.

---

## 9. DISCOVERY & LAUNCH PLAN (WEEKS 9 – 14)

- **3 Thumbnail Variants:**
  - **A (Action Impact):** Gold fighter swinging a glowing warhammer launching two orange enemies into sparks/shockwaves.
  - **B (2P Split Chaos):** Diagonal split—Cyan laser swordsman vs. Orange grenade launcher fighter with clash lightning.
  - **C (Absurd Scale):** Tiny fighter wielding a 5x oversized sword facing the massive Wave 5 Boss.
- **9 Short Clips (`10–15s`, `9:16` vertical + `16:9` horizontal, Weeks 11–14):** 3 *Physics Comedy* clips, 3 *Broken Roguelite Build* (Wave 1 vs. Wave 10) clips, and 3 *2P Friendship Tester* co-op clips.
- **Full Launch Push:** Go live **Tuesday or Wednesday (`09:00–12:00 UTC`)**, trigger coordinated external traffic within the first `48 hours` to push CrazyGames *"New & Hot"* ranking, and ship balance hotfixes within `72 hours` based on Telemetry.
- **Distribution Channels & UTM Tags:**
  - `r/DestroyMyGame` (Week 9 pre-Playtest 2 feedback — `utm_source=reddit_dmg`)
  - `r/WebGames` (Launch day browser-playable post — `utm_source=reddit_webgames`)
  - `r/IndieGaming` & `r/roguelites` (Weeks 13–14 build showcase — `utm_source=reddit_indie`)
  - TikTok & YouTube Shorts (Weeks 11–14, 3 clips/week — `utm_source=tiktok` / `yt_shorts`)
  - Indie / CrazyGames Discord servers (Weeks 7, 10, 14 — `utm_source=discord`)

---

## 10. PLAYTEST SOP (WEEK 7 & WEEK 10)

Both playtests are **GATE conditions**, not optional. If gate fails, do NOT proceed to next phase — iterate first.

### 10.1 Recruitment
- **Source:** Discord servers (indie dev, CrazyGames community), Facebook groups, Reddit — **not** close friends (avoid politeness bias).
- **Count:** 6–8 testers per round. Mix: 4 Desktop (Laptop/PC) + 2–4 Mobile (Android + iOS).
- **Incentive:** None required (free game), but offer beta credit in-game if they complete both rounds.

### 10.2 Session Protocol
1. **Do NOT explain rules** for the first `60 seconds`. Observe and record what they do.
2. After 60s, answer only direct questions — no proactive coaching.
3. Let them play up to `15 minutes` or until they voluntarily quit.
4. Post-session interview (5 min, recorded or written).

### 10.3 Metrics Collected (mandatory)
| Metric | How | Threshold |
|---|---|---|
| First Input Latency | `first_input_latency` event | `≤ 5s` (hook works) |
| Wave reached before quit | `player_death` / `session_end` | Median `≥ Wave 4` |
| Wave 1–2 dropout rate | `session_end` with `max_wave ≤ 2` | `< 45%` |
| "Muốn chơi lại?" (Would you replay?) | Post-session question (Yes / Maybe / No) | `≥ 50% Yes` |
| Qualitative: biggest frustration | 1 open-ended question | Log verbatim |

### 10.4 Logging
- Write results to `playtests/week7_feedback.md` and `playtests/week10_feedback.md`.
- Include: tester count, device split, metric table, top 3 complaints (verbatim), top 3 praise points, screenshots of any bugs.
- Update `BACKLOG.md` with any feature requests — do NOT implement immediately.

### 10.5 Gate Decision
- **PASS (≥ 50% "Yes" + Wave 1–2 dropout < 45%):** Proceed to next phase.
- **FAIL (< 50% "Yes" OR Wave 1–2 dropout ≥ 45%):** Do NOT proceed. Iterate on core loop for 3–5 days, re-run a mini-playtest with 3–4 testers before re-attempting the gate.

---

## 11. RISK & CONTINGENCY MATRIX

| Risk | Early Trigger Threshold | Plan B Action |
|---|---|---|
| **1. Ragdoll Instability on `Planck.js`** | After `5 days` (Week 1), joints jitter or weapons tunnel through enemies. | Enable `bullet: true` on weapons, simplify ragdoll from 6 to **4 bodies** (Head, Torso, WeaponArm, MoverFoot), or migrate to **`Rapier.js`** at start of Week 2. |
| **2. Bundle Exceeds 20 MB Mobile Cap** | End of Week 8, `dist/` exceeds `14.0 MB`. | Re-encode atlases to **WebP (85% quality)**, drop BGM to **64kbps mono**, and lazy-load Boss 2 + high-tier weapon skins after Wave 1 starts. |
| **3. High Early Churn / Basic Launch Rejection** | Wave 1–2 dropout exceeds `45%` in Playtest 2 or Basic Launch Week 1. | Cut Wave 1–2 enemy HP by `30%` and trigger the **first Roguelite card draft immediately after Wave 1** instead of Wave 2. |
| **4. iOS Safari Audio/Touch Bugs or SDK Updates** | Audio mutes or touch locks on iPhone Safari, or SDK v3 throws console errors. | Isolate all SDK calls in `CrazyManager.ts` with `try/catch` + `3s` auto-unpause fallback; force Howler `html5: true` on iOS user agents. |

---

## 12. STOP GATE BEHAVIOR (IF WEEK 2 GATE FAILS)

If any of the 3 Week 2 Gate conditions fail, follow this protocol:

1. **Ragdoll not stable:** Trigger Contingency #1 (reduce 6→4 bodies, enable `bullet`, or switch to Rapier.js). Re-evaluate after 3 days. If still failing after 2 iterations → **halt project**, do not burn more time. Move to idea #2 (.io Voxel Parkour).
2. **Bundle > 3MB (prototype):** Check allocation breakdown. If over because of assets → swap to placeholder art for prototype. If over because of code → inspect Vite config (tree-shaking, minify, drop unused Pixi plugins).
3. **FPS < 58 on dev baseline:** Profile using Chrome DevTools Performance tab. If physics-bound → reduce bodies/iterations. If render-bound → audit draw calls, disable filters during test.
4. **Timeline impact:** Log days lost in `BACKLOG.md`. Do NOT auto-extend 14-week timeline. Explicit decision: either cut scope (e.g., reduce cards 16→12, merge Playtest 2 into Playtest 1) or accept delay.

**Rule of thumb:** If Week 2 Gate fails twice in a row, kill the project. Sunk cost fallacy kills more indie projects than bad ideas.

---

## 13. 14-WEEK EXECUTION ROADMAP & GATE CHECKPOINTS

- **Weeks 1–2 (Core Prototype — Active Dev):** Trademark check (backup names: *Ragdoll Rift*, *Joints & Jabs*), verify Portal cover A/B, deploy Cloudflare Telemetry Worker, build `Planck.js` 6-part ragdoll + 60Hz Fixed Timestep + Hit-Stop.
  - **WEEK 2 GATE (STOP/GO):** Must achieve stable ragdoll feel, `dist/ ≤ 3.00 MB`, and Dev FPS `≥ 58 FPS` before starting Week 3.

- **Weeks 3–4 (Combat & Juice — Active Dev):** 4 enemy types, Waves 1–10, supply drops, PEGI 12 spark/smoke VFX, camera shake, Howler SFX/BGM, Physics LOD (`10` ragdoll cap, `1.5s` corpse freeze).

- **Weeks 5–6 (Roguelite, 2P & Mobile — Active Dev):** 16 stackable cards, 2 Mini-Bosses (Wave 5 & 10), Desktop 2P Local mode, Mobile Dual Virtual Joystick + `±12°` aim-assist.

- **Week 7 (Blind Playtest 1):** 6–8 blind testers (PC + Mobile), zero rule explanation for first `60s`. If `< 50%` want to replay, iterate on core combat before Week 8. Log to `playtests/week7_feedback.md`.

- **Weeks 8–9 (Meta, Accessibility & SDK — Active Dev):** Meta Shop (4 stats + 6 weapons), colorblind palette, SFX/BGM sliders, key remapping, `Telemetry.ts` (14 events), `CrazyManager.ts` (SDK v3 + Leaderboard).

- **Week 10 (Blind Playtest 2 & CrazyGames QA):** 6–8 new testers, verify all 3 FPS tiers (Dev, 4x Throttle, iOS Safari), pass **CrazyGames QA Tool**, submit **Basic Launch**. Log to `playtests/week10_feedback.md`.

- **Weeks 11–13 (Basic Launch Review & Tuning — Platform Wait + Ops):** `7–21 day` platform retention test (ads disabled). Analyze Telemetry funnel, ship Wave 1–3 balance hotfixes, produce 3 Thumbnails + 9 short clips.

- **Week 14 (Full Launch & Discovery Push):** Enable Midgame & Rewarded Ads + Leaderboard; execute Tuesday/Wednesday `09:00–12:00 UTC` multi-channel launch push.

---

## 14. WEEK 2 GATE REPORT TEMPLATE

```markdown
# WEEK 2 GATE REPORT — RAGDOLL RIFT

## 0. WEEK 1 RESOLUTIONS CONFIRMATION (C1–C5)
- [ ] C1: Portal A/B cover tool checked. Result: [AVAILABLE / NOT AVAILABLE]. Plan B documented if unavailable.
- [ ] C2: `strings.ts` contains EN only. ES/VI logged in `BACKLOG.md`.
- [ ] C3: Cloudflare Worker deployed. `POST /v1/events` returns `200`. Test event `session_start` verified in D1.
- [ ] C4: `dist/` size breakdown logged — Atlas: [X.XX MB], Audio: [X.XX MB], Code/Fonts: [X.XX MB], Engine: [X.XX MB]. Total: [X.XX MB].
- [ ] C5: Baseline FPS measured on dev machine (spec: [CPU/RAM/Chrome version]): [XX FPS].

## 1. Game Title & Trademark Check
- Final Title: [Final Title] — Verified clear on CrazyGames, Poki, Steam, Google Play, USPTO/WIPO.
- Backup names ready: [Ragdoll Rift / Joints & Jabs].

## 2. Ragdoll Prototype (`Planck.js`)
- Joint stability (`RevoluteJoint` + `collisionFilter`): [PASS / TUNE / SWITCH TO RAPIER]
- Combat swing & balance feel (10-min continuous test): [PASS / FAIL]
- Notes / tuning applied: [describe any parameter changes]

## 3. Build Size (`npm run build` → `dist/`)
- Actual: [X.XX MB] (Target: ≤ 3.00 MB)
- Within budget: [YES / NO]
- If NO, action taken: [describe]

## 4. Stress Test FPS (10 active ragdolls + continuous impacts)
- Dev Machine Baseline: [XX FPS] (Target: ≥ 58 FPS)
- Chrome DevTools 4x CPU Throttle: [XX FPS] (Target: ≥ 55 FPS)
- iPhone SE / iPhone 12 Safari: [XX FPS / NOT TESTED YET] (Target: ≥ 50 FPS)

## 5. Assets Sourced (Week 1–2 minimum)
- SFX count: [X] files (source: Freesound CC0)
- BGM count: [X] loop (source: [archive])
- Character/weapon assets: [self-drawn / placeholder]

## 6. Blockers / Open Questions
- [list any]

## 7. Gate Decision
**→ [PROCEED TO WEEK 3 / HALT & OPTIMIZE PHYSICS / KILL PROJECT]**

Sign-off: [Your Name], [Date]
```

---

## 15. DAILY WORKFLOW RULES

1. **One primary task per day.** No context-switching mid-task.
2. **Build every day.** Even if broken, `npm run build` must succeed before end of day. Log build size in a `BUILD_LOG.md` (1 line per day).
3. **Commit format:** `[FEAT]`, `[FIX]`, `[BALANCE]`, `[PERF]`, `[ART]`, `[SDK]`, `[SPEC]`.
4. **Weekly review (Sunday):** Update `CONTEXT.md` Section 0 (Active Project State), review `BACKLOG.md`, decide next week's 3 primary tasks.
5. **No new features mid-week.** If an idea appears, log it to `BACKLOG.md` — do not implement.

---

## 16. ANTI-PATTERNS — DO NOT DO THESE

1. ❌ "Hay là thêm online multiplayer" → NO. 2P local is enough for MVP.
2. ❌ "Hay là đổi art style giữa chừng" → NO. Lock style in Week 2, hold to end.
3. ❌ "Hay là optimize trước" → NO. Optimize when FPS < 58 on dev baseline.
4. ❌ "Hay là làm mobile native luôn" → NO. Web first, mobile port post-Full Launch.
5. ❌ "Hay là thêm battle pass" → NO. No users = no battle pass value.
6. ❌ "Hay là thuê artist ngoài" → NO for MVP. Self-draw or CC0.
7. ❌ "Hay là đợi có ý tưởng hoàn hảo" → NO. Ship Week 10, iterate after.
8. ❌ "Hay là bỏ dở vì chán" → NO. Commit to 14 weeks, evaluate at Week 2 Gate and Playtest gates.
9. ❌ "Hay là copy game khác 100%" → NO. Twist = ragdoll physics + roguelite + 2P local.
10. ❌ "Hay là bỏ qua playtest vì tự tin" → NO. Playtests are gates, not optional.

---

**END OF SPEC — V3.2**
*This document is the single source of truth. When in doubt, re-read Sections 0, 12, and 16.*
*Last updated: [Date of locking V3.2]*
```