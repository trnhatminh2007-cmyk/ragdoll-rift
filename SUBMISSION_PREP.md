# CrazyGames Submission & Discovery Pack — Ragdoll Rift

> Prepared for Week 9–10 Basic Launch & Week 11–14 Full Launch (`Context.md` §8.1, §9, `Lộ trình.md`).
> All copy follows CrazyGames QA rules: **no external links, no social handles, English only, PEGI 12 safe**.

---

## 1. Store Listing Metadata

- **Game Title:** `Ragdoll Rift`
- **Short Tagline (≤ 80 chars):** `Physics ragdoll arena brawler with roguelite cards & 2P local chaos!`
- **Primary Category:** Action / Fighting / Roguelite
- **Tags:** `ragdoll`, `physics`, `roguelite`, `2-player`, `arena`, `brawler`, `survival`, `local-multiplayer`
- **Age Rating:** PEGI 12 *(zero red blood/gore; electric sparks, white impact smoke, armor shards only)*

### Store Description (Ready to Paste)
```text
Step into the Ragdoll Rift — a fast, hilarious 2D physics arena brawler where every swing, jump, and knockback obeys real ragdoll physics!

Fight through 10 escalating waves of Slimes, Bats, Mummies, Golems, and towering Bosses. Draft 1-of-3 stackable Roguelite upgrade cards after Waves 1, 3, 5 and 7—grow a Giant Weapon, trigger Chain Lightning, unleash Explosive Kills, or bounce off arena hazards to turn the tide.

FEATURES:
• 1P Roguelite Survival (Waves 1–10): Battle 4 enemy types and 2 telegraphed Bosses (Wave 5 Giant Golem & Wave 10 Mini Dragon).
• 16 Stackable Upgrade Cards: Combine Offense, Defense, and Utility builds (up to 3 stacks each).
• 6 Physics Weapons & Meta Shop: Unlock the Frying Pan, Laser Sword, and Grenade Launcher using gold earned from runs, plus permanent stat upgrades.
• 2P Local Modes (Desktop): Challenge a friend in Versus (Best of 3) or team up in Co-op Survival on one keyboard!
• Dynamic Arena Hazards: Launch off Bounce Pads, detonate Explosive Barrels, grab Supply Drops, and knock enemies into the Spike Pit.
• Colorblind-Safe & Accessible: 3 colorblind palettes, separate SFX/BGM volume sliders, and full desktop key remapping.

Anonymous gameplay analytics help improve the game. No personal data is collected.
```

### Controls Text (for CrazyGames Controls Box)
- **1P Desktop:**
  - `A / D` or `Left / Right Arrow`: Move
  - `W` or `Up Arrow` or `Space`: Jump (supports mid-air Extra Jump cards)
  - `Mouse Move / Click`: Aim 360° & Swing Weapon
  - `1–6`: Switch Unlocked Weapons | `M`: Mute | `R`: Quick Restart
- **2P Local (Desktop Only):**
  - **Player 1:** `W A D` + Mouse (or `Tab` to hand mouse to P2)
  - **Player 2:** `Arrow Keys` + `Enter` to Swing
- **Mobile Touch:**
  - **Left pad (lower-left):** Drag to move the ragdoll.
  - **ATTACK (bottom-right):** Tap to swing the current weapon with auto-aim (±12° snap) at the nearest enemy.
  - **JUMP (above ATTACK):** Tap to jump; Extra Jump cards add mid-air jumps.
  - Touch builds expose 1P Roguelite only (2P local modes need a keyboard) and show the weapon dock in the bottom band on short landscape screens.

---

## 2. Cover Image Briefs (3 Variants — `Context.md` §9)

CrazyGames Artwork Experiments requires **Landscape (16:9)**, **Portrait (3:4)**, and **Square (1:1)** for each variant:

1. **Variant A — Action Impact:**
   - Cyan/Gold hero ragdoll mid-air swinging a glowing War Hammer, launching two Burnt-Orange enemies flying into electric sparks and white smoke over the Spike Pit.
2. **Variant B — 2P Split Chaos:**
   - Diagonal split screen: Cyan Laser Sword fighter vs. Burnt-Orange Grenade Launcher fighter clashing in the center with bright lightning sparks and `2P LOCAL` badge.
3. **Variant C — Absurd Scale:**
   - Tiny hero ragdoll wielding a 5x Giant Weapon (`+45% x3`) facing the massive Wave 5 Armored Golem boss.

---

## 3. 9 Short Clips Shot List (10–15s, `9:16` Vertical + `16:9` Horizontal — Weeks 11–14)

- **3 Physics Comedy Clips:**
  1. Enemy bouncing off Bounce Pad straight into an Explosive Barrel & Spike Pit chain reaction.
  2. Ragdoll flying across the arena from a War Hammer / Frying Pan crit hit-stop.
  3. Mini Dragon Roar stun while both fighters flop into a Bounce Pad.
- **3 Broken Roguelite Build Clips (Wave 1 vs. Wave 10):**
  1. Giant Weapon x3 + Split Strike clearing an entire Wave 8 screen.
  2. Chain Lightning + Explosive Kills chain-detonating 6 enemies at once.
  3. Kinetic Shield + Low Gravity + Extra Jump x3 aerial juggling vs. Wave 10 Boss.
- **3 2P Friendship Tester Clips:**
  1. Versus Best-of-3 sudden comeback knock into the Spike Pit.
  2. Co-op accidental Explosive Barrel betrayal.
  3. Synced dual-player takedown of the Wave 5 Giant Golem.

---

## 4. Pre-Submit Portal Checklist (`Context.md` §7 & §8)

Week 9 re-check (CrazyGames SDK v3 + Live-Arena Home Hub pass):

- [x] Relative `./assets/...` paths verified in `dist/index.html` (`href="./assets/..."`, `src="./assets/..."`).
- [x] `dist/ <= 4.00 MB` (Week 9 build: 3.35 MB / 3,510,678 B; the brief's ceiling dropped from 8.00 MB to 4.00 MB).
- [x] `CrazyManager.ts` wraps `game.loadingStart/Stop`, `gameplayStart/Stop`, `happytime`, `submitHighScore` and `data` cloud saves; no raw `window.CrazyGames` access outside `src/sdk/`.
- [x] Midgame ads: never in the first 3 minutes, 45 s request timeout, skipped when adblock is detected or the SDK is missing.
- [x] Rewarded ads: `revive`, `reroll`, `try_weapon`, `x2_gold` with a 2-minute cooldown per placement; the reward is granted only on `adFinished` and auto-granted when the SDK is unavailable.
- [x] 14 telemetry events (`src/sdk/Telemetry.ts`) batched every 15 s + `sendBeacon` on `visibilitychange`; payload matches `workers/telemetry-worker.ts`; zero PII.
- [x] Pause: HUD button (`>= 48 px`), `Esc` / `P`, `PauseModal` calls `gameplayStop()` and resumes with `gameplayStart()`.
- [x] Home Hub: logo, `Best Wave | Gold | Weapon`, one yellow `PLAY` (text `#0F141E`), secondary `2P VERSUS / 2P CO-OP / SHOP / SETTINGS`, privacy line in the footer; 2P modes hidden on touch-only devices.
- [x] **No** custom Fullscreen button, **no** external ad scripts, **no** external links/socials.
- [x] 9-slice frames (`panel_frame`, `card_frame`, `btn_primary`, `btn_secondary`) shared by the Pixi HUD and the DOM overlays via `applyNineSliceDomStyle` / `arcade-theme.css`.
- [x] `PEGI 12`: no red blood, no gore; sparks, smoke, armor shards and stars only.
- [x] `MAX_ACTIVE_RAGDOLLS = 10`; `src/core` + `src/gameplay` free of pixi/howler/AudioManager/CrazyGames/STRINGS.
- [x] `npm run typecheck`, `npm run typecheck:worker`, `npx vitest run` green.
- [ ] Run **CrazyGames QA Tool** (100% pass) in Week 9–10 before clicking Submit Basic Launch.
- [ ] Upload the 9 final covers (`marketing/covers/`) and the 3 portal screenshots (`marketing/screenshots/`).
