# Ragdoll Rift — Week 3 Balance Table

**Phase:** `WEEK 3 — Enemies & Waves (Phase 2: Combat & Juice)`  
**Scope:** Tuned baseline combat numbers for solo Wave 1–10 testing (prior to Week 5 Roguelite upgrade cards).

---

## 1. Player Baseline

| Stat | Value | Notes |
|---|---|---|
| `PLAYER_MAX_HP` | `100` | Restored to full on Run Start / Restart |
| `PLAYER_INVULN_DURATION_SEC` | `0.45 s` | Post-hit invulnerability window against enemy melee |
| `PLAYER_MOVE_SPEED_MPS` | `7.5 m/s` | Ground horizontal target speed (`PLAYER_MOVE_IMPULSE = 1.9`) |
| `PLAYER_JUMP_IMPULSE` | `84 N·s` | `JUMP_COOLDOWN_SEC = 0.15 s` |

---

## 2. Starter Weapons (Keys `1`–`3`)

Weapon damage scales linearly with impact speed above `MIN_WEAPON_IMPACT_SPEED = 2.0 m/s` up to `1.5x` base damage (`Math.round(damage * (1 + 0.5 * clamp((relSpeed - 2.0) / 10.0, 0, 1)))`).

| Slot | Weapon (`id`) | Reach (m) | Width (m) | Mass (kg) | Base DMG (Max) | Knockback Mult | Swing Speed Mult | Hit Cooldown | Role |
|---|---|---|---|---|---|---|---|---|---|
| `1` | **Knight Sword** (`knight_sword`) | `1.15` | `0.18` | `0.65` | `12` (`18`) | `1.00x` | `1.00x` | `0.14 s` | Balanced all-rounder |
| `2` | **War Hammer** (`war_hammer`) | `1.25` | `0.30` | `1.35` | `22` (`33`) | `1.65x` | `0.78x` | `0.22 s` | Heavy hitter & pit launcher |
| `3` | **Long Spear** (`long_spear`) | `1.70` | `0.14` | `0.55` | `10` (`15`) | `0.85x` | `1.18x` | `0.12 s` | Long reach & fast poke |

---

## 3. Enemy & Boss Archetypes

All 6 archetypes share the 6-body Planck.js ragdoll architecture (`Head`, `Torso`, `LeftArm`, `RightArm`, `LeftLeg`, `RightLeg`) with per-archetype geometry scale, mass scale, and colorblind-safe Orange/Purple palette (`0xffe0b2` outline).

### 3.1 Base Enemies (Waves 1–10)

| Archetype (`id`) | Base HP (W1) | Base DMG | Ragdoll Scale | Mass Scale | Move Speed | Attack Range | Attack CD | Attack Knockback | Knockback Taken Mult | Behavior & Icon |
|---|---|---|---|---|---|---|---|---|---|---|
| **Slime** (`slime`) | `10` | `2` | `0.78` | `0.72` | `2.8 m/s` | `1.25 m` | `1.10 s` | `8.5 N·s` | `1.15x` | Ground chase + light hop every `1.30 s` (`22.0 N·s`), icon: `circle` |
| **Bat** (`bat`) | `5` | `3` | `0.70` | `0.55` | `4.4 m/s` | `1.30 m` | `0.95 s` | `7.5 N·s` | `1.25x` | Flying hover (`2.2 m`) + sinusoidal bob (`±0.65 m` @ `4.5 rad/s`), icon: `wings` |
| **Mummy** (`mummy`) | `30` | `5` | `1.00` | `1.45` | `2.4 m/s` | `1.45 m` | `1.25 s` | `11.5 N·s` | `0.55x` | Sturdy ground bruiser, knockback-resistant, icon: `diamond` |
| **Small Golem** (`golem_small`) | `50` | `8` | `1.25` | `2.20` | `2.9 m/s` | `1.70 m` | `1.45 s` | `18.0 N·s` | `0.45x` | Heavy mass, strong knockback strike, icon: `square` |

### 3.2 Mini-Boss & Final Boss

> **Week 3 vs. Week 5 Boss HP Scaling Note:** Week 3 uses clearable solo baseline HP (`180` / `320`) because the 16 Roguelite upgrade cards are not yet active. Once Week 5 Roguelite card drafts arrive, boss HP scales up to `500` (`boss_golem`) and `1500` (`boss_dragon`).

| Boss (`id`) | Wave | Week 3 Baseline HP | Week 5 Scaling Target | Base DMG | Scale | Mass Scale | Move Speed | Attack Range | Attack CD | Attack Knockback | Knockback Taken Mult | Behavior & Icon |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| **Large Golem** (`boss_golem`) | `5` | `180` | `500` | `14` | `1.65` | `5.00` | `2.6 m/s` | `2.25 m` | `1.55 s` | `24.0 N·s` | `0.35x` | Heavy armored ground boss, icon: `crown` |
| **Mini Dragon** (`boss_dragon`) | `10` | `320` | `1500` | `18` | `1.55` | `3.00` | `4.8 m/s` | `2.15 m` | `1.35 s` | `22.0 N·s` | `0.45x` | Flying (`2.8 m` hover, `±0.55 m` bob @ `3.4 rad/s`), dives every `3.2 s`, icon: `star` |

---

## 4. Wave 1–10 Schedule & HP Scaling

- **Base Enemy HP Scaling Formula:** `scaledHp = Math.round(baseHp * 1.2^(wave - 1))`
- **Boss HP Rule:** Explicit baseline (`180` on Wave 5, `320` on Wave 10 in Week 3; `500` / `1500` in Week 5).
- **Physics LOD Cap:** `MAX_ACTIVE_RAGDOLLS = 10` (`1` player + `MAX_ACTIVE_ENEMIES = 9` active enemies). Excess enemies wait in `WaveManager`'s spawn queue and enter every `0.55 s` (after the initial `2` spawns) as slots free up (`CORPSE_DESPAWN_SEC = 1.5 s`).
- **Inter-Wave Clear Delay:** `1.5 s` (`wave_clear` state), respawning arena explosive barrels at the start of each new wave.

| Wave | Composition | Total Enemies | `slime` HP | `bat` HP | `mummy` HP | `golem_small` HP | Boss HP |
|---|---|---|---|---|---|---|---|
| `1` | `3 slime`, `2 bat` | `5` | `10` | `5` | — | — | — |
| `2` | `4 slime`, `3 bat` | `7` | `12` | `6` | — | — | — |
| `3` | `3 slime`, `3 bat`, `2 mummy` | `8` | `14` | `7` | `43` | — | — |
| `4` | `4 slime`, `3 bat`, `3 mummy` | `10` *(queues 1)* | `17` | `9` | `52` | — | — |
| `5` | `1 boss_golem`, `2 slime`, `2 bat` | `5` | `21` | `10` | — | — | `180` *(W5: `500`)* |
| `6` | `3 slime`, `3 bat`, `2 mummy`, `1 golem_small` | `9` | `25` | `12` | `75` | `124` | — |
| `7` | `3 slime`, `4 bat`, `3 mummy`, `2 golem_small` | `12` *(queues 3)* | `30` | `15` | `90` | `149` | — |
| `8` | `4 slime`, `4 bat`, `3 mummy`, `3 golem_small` | `14` *(queues 5)* | `36` | `18` | `107` | `179` | — |
| `9` | `4 slime`, `5 bat`, `4 mummy`, `3 golem_small` | `16` *(queues 7)* | `43` | `21` | `129` | `215` | — |
| `10` | `1 boss_dragon`, `2 mummy`, `2 golem_small`, `2 bat` | `7` | — | `26` | `155` | `258` | `320` *(W5: `1500`)* |

---

## 5. Supply Drops

- **Spawn Cadence:** Every `12.0–15.0 s` during active combat (`MAX_ACTIVE_SUPPLY_DROPS = 3`).
- **Spawn Zones:** Safe left/right X spans (`[3.0, 11.0]` or `[19.0, 27.0]`) avoiding the center spike pit; falls onto platforms or main floor.
- **Pickup Radius:** `1.25 m` (`SUPPLY_PICKUP_RADIUS_M`).

| Drop (`kind`) | Effect | Constants |
|---|---|---|
| **Healing Apple** (`healing_apple`) | Restores `+25%` Max HP (`+25 HP` at `100` Max HP) | `SUPPLY_HEAL_FRACTION = 0.25` |
| **Shockwave Bomb** (`shockwave_bomb`) | Detonates radial AoE blast on pickup (`35` DMG, `6.5 m` radius, `32 N·s` impulse, `55 ms` Hit-Stop) | `SHOCKWAVE_BOMB_*` |

---

## 6. Arena Layout & Hazards (`mode === 'combat'`)

| Element (`part`) | Placement (meters) | Dimensions (m) | Effect & Parameters |
|---|---|---|---|
| **Main Floor & Side Platforms** | Floor `y = 1.0`; Left `(7.5, 4.05)`, Right `(22.5, 4.05)` | Arena `30 x 16`; Platforms `6.0 x 0.5` | Solid static ground surfaces |
| **Spike Pit** (`spike_pit`) | Center `(15.0, 1.25)` (`x in [13.2, 16.8]`) | `3.6 x 0.5` | Instant kill (`hp = 0`, `dead = true`) for enemies & player falling into spikes |
| **Bounce Pads** (`bounce_pad`) | Left `(11.8, 1.18)`, Right `(18.2, 1.18)` | `1.6 x 0.36` | Launches ragdolls upward at `14.0 m/s` (`BOUNCE_PAD_COOLDOWN_SEC = 0.25 s`) |
| **Explosive Barrels** (`explosive_barrel`) | Left `(9.6, 1.45)`, Right `(20.4, 1.45)` | `0.72 x 0.90` | Triggers on impact `>= 2.0 m/s` or shockwave: `45` AoE DMG, `5.0 m` radius, `36 N·s` impulse, `60 ms` Hit-Stop; respawns every wave |

---

## 7. Week 5 Roguelite Upgrade Draft & 16-Card Balance

### 7.1 Draft Rules, Pity, Rerolls & Economy

- **Draft Cadence:** 1-of-3 card draft triggers after clearing **Waves 2, 4, 6, 8** (`DRAFT_TRIGGER_WAVES = [2, 4, 6, 8]`, `DRAFT_CARDS_OFFERED = 3`).
- **Max Card Stacks:** `MAX_CARD_STACKS = 3` per card (`MAX_UPGRADE_CARDS = 16`).
- **Defense Pity Guarantee:** After `DEFENSE_PITY_THRESHOLD = 3` consecutive drafts without an offered Defense card, the next draft guarantees at least 1 Defense card.
- **Rewarded Reroll:** `MAX_REROLLS_PER_DRAFT = 1` per draft (replaces offered cards with distinct alternatives when available).
- **Damage Reduction Cap:** `MAX_DAMAGE_REDUCTION = 0.60` (`60%` hard cap).
- **Run Currency & XP Scaling:**
  - Wave clear base: `WAVE_CLEAR_BASE_GOLD = 25`, `WAVE_CLEAR_BASE_XP = 40` (multiplied by wave number & `xpGoldMultiplier`).
  - Enemy kill base: `ENEMY_KILL_BASE_GOLD = 5`, `ENEMY_KILL_BASE_XP = 10` (multiplied by `xpGoldMultiplier`).

### 7.2 Full 16-Card Upgrade Table

| Card (`id`) | Category | Stack 1 | Stack 2 | Stack 3 | Mechanics Notes |
|---|---|---|---|---|---|
| `giant_weapon` | Offense | `1.45x` reach/width/KB | `1.90x` reach/width/KB | `2.35x` reach/width/KB | Scales fixture `reachM`/`widthM` while keeping `massKg` constant |
| `split_strike` | Offense | `1` slash (`45%` dmg) | `2` slashes (`60%` dmg) | `3` slashes (`75%` dmg) | Zero-alloc pooled slash projectiles (`14 m/s`, `0.85 s` life, `0.16 rad` fan) |
| `crit_lifesteal` | Offense | `15%` crit heal (min `2`) | `30%` crit heal (min `4`) | `45%` crit heal (min `6`) | Heals on critical weapon hits; emits `'lifesteal_heal'` |
| `chain_lightning` | Offense | `1` arc, `10` DMG, `4.5 m` | `2` arcs, `18` DMG, `5.5 m` | `3` arcs, `26` DMG, `6.5 m` | Arcs electric damage to nearest living enemies; emits `LightningArcEvent` |
| `crit_rate` | Offense | `+15%` crit chance | `+30%` crit chance | `+45%` crit chance | Additive probabilistic crit roll alongside velocity crit check |
| `explosive_kills` | Offense | `18` DMG, `3.2 m`, `16 N·s` | `30` DMG, `4.0 m`, `22 N·s` | `42` DMG, `4.8 m`, `28 N·s` | Non-recursive radial blast when enemy dies from weapon/projectile/arc |
| `kinetic_shield` | Defense | `8.0 s` CD, `18 N·s` | `6.0 s` CD, `24 N·s` | `4.5 s` CD, `30 N·s` | Blocks next melee/fireball/roar stun & reflects enemies in `3.5 m` |
| `max_hp` | Defense | `+30%` Max HP (`130`) | `+60%` Max HP (`160`) | `+90%` Max HP (`190`) | Increases `maxHp` and immediately heals added HP |
| `hp_regen` | Defense | `2.0 HP/s` | `4.0 HP/s` | `6.0 HP/s` | Continuous regeneration while alive in active combat |
| `damage_reduction` | Defense | `-15%` incoming DMG | `-30%` incoming DMG | `-45%` incoming DMG | Reduces non-hazard damage (hard capped at `MAX_DAMAGE_REDUCTION = 0.60`) |
| `revive` | Defense | `35%` HP revive | `55%` HP revive | `75%` HP revive | 1/run auto-revive (`6.0 m` shockwave, `30` DMG, `1.5 s` invuln); lifts above `spike_pit` if triggered in pit |
| `low_gravity` | Utility | `0.80x` gravity | `0.65x` gravity | `0.50x` gravity | Upward buoyancy applied to player ragdoll bodies + weapon |
| `extra_jump` | Utility | `+1` mid-air jump | `+2` mid-air jumps | `+3` mid-air jumps | Resets on ground/bounce pad; consumed mid-air |
| `cooldown_reduction` | Utility | `0.80x` CD, `1.12x` swing | `0.64x` CD, `1.24x` swing | `0.512x` CD, `1.36x` swing | Scales weapon hit CD, shield CD, and arm swing torque/speed |
| `magnet` | Utility | `5.5 m`, `6.0 m/s` | `8.5 m`, `9.0 m/s` | `12.0 m`, `12.0 m/s` | Pulls active supply drops toward player in `WaveManager.updateSupplyDrops` |
| `xp_gold_gain` | Utility | `1.5x` gold & XP | `2.0x` gold & XP | `2.5x` gold & XP | Scales kill & wave-clear gold/XP rewards |

---

## 8. Week 5 Boss Mechanics & 5-Run Balance Calibration

### 8.1 Boss Scaling, Telegraphs & Special Attacks

- **Legacy Compatibility (`enableRoguelite === false`):** Preserves Week 3 solo baseline HP (`boss_golem = 180`, `boss_dragon = 320`) and standard melee profiles.
- **Roguelite Scaling (`enableRoguelite === true`):**
  - `boss_golem` (Wave 5): `500 HP`, `massScale = 5.0`, `0.5 s` color-flash telegraph (`BOSS_TELEGRAPH_DURATION_SEC = 0.5`), initial special delay `1.4 s`, special cooldown `5.6 s`. Alternates/triggers **Ground Slam** (`4.2 m` trigger, `3.2 m` radius, `5` DMG, `(13, 10) N·s` knockback, `45 ms` hit-stop) and **Bull Charge** (`0.65 s` at `8.5 m/s`, `1.95 m` hit range, `6` DMG, `(16, 7) N·s` knockback, automatic `(11.5, 11.5)` pit-clearing leap near `spike_pit`). Contact melee scaled (`0.5x` base damage, `2.5x` cooldown, `0.65x` knockback) during active Roguelite boss fights and suppressed while telegraphing/executing specials.
  - `boss_dragon` (Wave 10): `1500 HP`, `massScale = 3.0`, `0.5 s` color-flash telegraph, `5.4 s` special cooldown guarded by `DRAGON_DIVE_SAFE_GUARD_SEC = 1.1 s` around deterministic `diveIntervalSec = 3.2 s` swoops. Alternates **Spread Fireball** (`2` pooled fireballs, `0.18 rad` spread, `8.5 m/s`, `5` DMG, `8.0 N·s` impulse, `3.5 s` life) and **Shockwave Roar** (`5.8 m` radius, `0.8 s` player stun via `stunTimerSec`, `6.0 N·s` knockback, blocked by `kinetic_shield`).

### 8.2 5-Seed Automated Combat Calibration Runs (Target Band: `40% – 80%`)

Simulated via deterministic `Math.imul`/LCG seeded Wave 1–10 runs (`enableRoguelite: true`, 60 Hz fixed step, tactical sword/hammer switching, telegraph dodging, 1-of-3 draft + reroll policy):

| Seed | Outcome | Wave | Duration | Kills | Final HP | Drafted Build | Boss Telegraphs Seen |
|---|---|---|---|---|---|---|---|
| `101` | **Victory** | `10` | `149.8 s` | `93` | `76 / 100` | `split_strike` x2, `explosive_kills`, `kinetic_shield` | Golem + Dragon |
| `202` | **Victory** | `10` | `157.4 s` | `93` | `94 / 100` | `split_strike` x2, `crit_lifesteal`, `hp_regen` | Golem + Dragon |
| `303` | **Game Over** (`combat_damage`) | `5` | `84.4 s` | `32` | `0 / 100` | `crit_lifesteal`, `giant_weapon` | Golem |
| `404` | **Game Over** (`combat_damage`) | `4` | `59.4 s` | `28` | `0 / 100` | `crit_lifesteal` | — |
| `505` | **Game Over** (`combat_damage`) | `5` | `94.8 s` | `34` | `0 / 100` | `crit_lifesteal`, `giant_weapon` | Golem |

- **Result:** **2 / 5 victories (`40%` win rate)** — cleanly within the calibrated **`40% – 80%`** Roguelite difficulty target (`0` pit-navigation glitches, `0` stalls, strong AoE/defense synergies clear Wave 10 while single-target sustain-only builds are pressured out by Waves 4–5).
- **Automated Gate:** `tests/week5-balance-sim.test.ts` replays the five seeded runs and fails the build outside the `40% – 80%` band; `tests/week5-draft-ui.test.ts` covers the draft trigger waves, pause-during-draft, pick/modifier application, reroll cap, and 1280×720 / 390×844 touch layout.
