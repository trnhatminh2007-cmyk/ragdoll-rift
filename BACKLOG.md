# BACKLOG — Ragdoll Rift

> **Scope Lock Reminder (`Context.md` §0 & §15):** Log new ideas, deferred features, and post-launch items here. Do NOT implement Week 2+ or post-launch features mid-week.

---

## 1. Week 1 Resolution C1 — Trademark & Storefront Search Findings

**Locked Title (Confirmed Week 1 — 2026-12-04):** `Ragdoll Rift` *(Switched from working title `Wobble Brawl: Rogue Arena` due to iOS App Store / `itch.io` overlap)*.  
**Backup Title (`Context.md` §13):** `Joints & Jabs`.

### Search Summary (Conducted 2026-12-04)

| Channel / Registry | Query | Finding | Risk / Recommendation |
|---|---|---|---|
| **CrazyGames / Poki / Steam / App Store / Google Play** | `"Ragdoll Rift"` | **Clear of exact standalone commercial game matches** (primarily appears as a VR physics YouTube compilation channel / Roblox script name, not a published game on target stores). | **Selected & Locked** for MVP and CrazyGames launch. |
| **USPTO / WIPO** | `"Wobble Brawl"` (Class 9 — Video games / software) | **No active federal registration or WIPO Madrid filing** found under exact mark `"Wobble Brawl"`. | Retired working title (see common-law overlap below). |
| **Apple App Store (iOS)** | `"Wobble Brawl"` | **Exact match exists:** an indie ragdoll physics brawler titled *"Wobble Brawl"* is published on the iOS App Store. | Reason for switching to `Ragdoll Rift`. |
| **Web Indie Portals (`itch.io`, `remix.gg`, `game9.ai`)** | `"Wobble Brawl"` | **Exact match exists** on `itch.io` and indie web portals. | Reason for switching to `Ragdoll Rift`. |
| **CrazyGames** | `"Wobble Brawl"` / `"Wobble"` | No exact *"Wobble Brawl"* title found; similar title *"Wobble 1v1"* exists. | N/A (switched to `Ragdoll Rift`). |
| **Poki** | `"Wobble Brawl"` | No exact *"Wobble Brawl"* match found (ragdoll titles like *Ragdoll Hit*, *Knight Brawl* exist). | N/A (switched to `Ragdoll Rift`). |
| **Google Play** | `"Wobble Brawl"` | No exact match; similar title *"Wobble Wars"* exists. | N/A (switched to `Ragdoll Rift`). |
| **Steam** | `"Wobble Brawl"` | No exact match; similar titles *"Wobble"* (ThreePlate) and *"Wobble Rumble"* exist. | N/A (switched to `Ragdoll Rift`). |

### Title Decision (Resolved)
- User confirmed switching from `Wobble Brawl: Rogue Arena` to **`Ragdoll Rift`** on 2026-12-04 to avoid the iOS / `itch.io` common-law overlap.

---

## 2. Week 1 Resolution C1 — CrazyGames Developer Portal Cover A/B Status

- **Status:** `PENDING_USER_PORTAL_LOGIN` *(Docs confirm Covers Experiments exist; Plan B external `?utm_campaign=thumb_a|b|c` + 14-day Monday `06:00 UTC` manual rotation kept ready)*.
- **Documentation Verification:** CrazyGames Developer Portal documentation confirms an **Experiments** tool (`Experiments -> New experiment -> Covers`) supporting A/B split testing of store artwork (requiring landscape, portrait, and square cover variants, or preview videos) against the published baseline to optimize **Impressions-to-Plays** conversion and track **Average DAU Reached**.
- **Documented Rules & Limits:**
  - Maximum **14 days** per experiment (stops automatically).
  - Limit of **1 active experiment per game**, max **2 experiments per game per calendar month**.
  - Regular artwork is locked while an experiment runs.
- **Account Verification Pending:** Confirming whether the Experiments tab is enabled on the user's specific CrazyGames Developer account requires interactive portal login (`https://developer.crazygames.com/`).
- **Plan B (Fallback Ready):**
  1. Pre-test CTR across 3 thumbnail concepts (`Variant A: Action Impact`, `Variant B: 2P Split Chaos`, `Variant C: Absurd Scale`) externally on Reddit/TikTok/Discord during Weeks 11–13 using `?utm_campaign=thumb_a|b|c`.
  2. Rotate live CrazyGames cover art manually every **14 days (Mondays `06:00 UTC`)** post-launch and compare Portal *Impressions-to-Plays* ratios.

---

## 3. Week 1 Resolution C2 — Deferred Localizations

Per `Context.md` §3.C2, Week 1 through Full Launch is locked to **English (`EN`) ONLY** in `src/config/strings.ts`.

- **Spanish (`ES`):** Deferred to Post-Full Launch (enable if Telemetry `session_start.lang` / regional traffic justifies localization).
- **Vietnamese (`VI`):** Deferred to Post-Full Launch.

---

## 4. Week 1 External Account & Deployment Checklist

1. **GitHub Remote — DONE:** Repository connected & pushed to `https://github.com/trnhatminh2007-cmyk/ragdoll-rift.git` (`main`).
2. **Cloudflare D1 & Worker Deployment — DONE:**
   - D1 Database: `wobble_brawl_telemetry` (`database_id: 25801720-3535-41a7-9cf6-d2f9e3d5ac05`)
   - Live Worker URL: `https://wobble-brawl-telemetry.wobble-brawl.workers.dev` (Cron `0 0 * * *`)
   - Verified: `GET /health` → `200 OK`, `POST /v1/events` → `200 OK` (`{"ok":true,"accepted":1}`), `session_start` row verified in remote D1.
3. **CrazyGames Developer Portal:** Account creation/login on `https://developer.crazygames.com/` (Cover A/B Experiments activate post-publish; Plan B UTM test ready).

---

## 5. Post-Full Launch Ideas (Do Not Implement Before Week 14)

- Additional upgrade cards and weapon variants beyond the locked 16 cards / 6 weapons MVP scope.
- ES / VI localization packs once English MVP retention and monetization metrics stabilize.
- Mobile native port evaluation (only after Web Full Launch performance & retention validation).
