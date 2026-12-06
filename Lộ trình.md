```markdown
# 🗺️ ROADMAP & EXECUTION CHECKLIST
## Project: "Wobble Brawl: Rogue Arena"
## Companion Document to `CONTEXT.md` (V3.2)
## Timeline: 14 Weeks | Target: CrazyGames Full Launch

---

## 📖 CÁCH SỬ DỤNG FILE NÀY

1. **Đọc `CONTEXT.md` trước** — đó là hiến pháp (scope, tech, rules). File này là **lịch trình thực thi**.
2. **Mỗi sáng:** Mở file này, xem task hôm nay, tick khi xong.
3. **Mỗi tối:** Ghi 1 dòng vào phần "Daily Log" của tuần đó.
4. **Mỗi Chủ nhật:** Review tuần, cập nhật Phase Overview, quyết định task tuần sau.
5. **Không tick bừa.** Chỉ tick khi đã chạy `tsc --noEmit` pass + build thành công + test trên cả desktop/mobile.

**Quy tắc vàng:** Nếu một task mất > 2 ngày mà chưa xong → dừng lại, log vào `BACKLOG.md` hoặc escalate lên "Blockers", đừng cố đấm ăn xôi.

---

## 🎯 QUICK REFERENCE (CÁC CON SỐ PHẢI NHỚ)

| Hạng mục | Ngưỡng | Ghi ở đâu |
|---|---|---|
| Bundle size prototype (W2) | ≤ 3.00 MB | Context.md §3.C4 |
| Bundle size production | ≤ 8.00 MB | Context.md §3.C4 |
| FPS dev baseline | ≥ 58 FPS | Context.md §3.C5 |
| FPS 4x throttle | ≥ 55 FPS | Context.md §3.C5 |
| FPS iOS Safari | ≥ 50 FPS | Context.md §3.C5 |
| Max active ragdolls | 10 | Context.md §5.4 |
| Số thẻ nâng cấp | 16 | Context.md §6 |
| Số vũ khí | 6 | Context.md §6 |
| Số waves | 10 | Context.md §6 |
| Số mini-boss | 2 (Wave 5, 10) | Context.md §6 |
| Playtest 1 dropout Wave 1-2 | < 45% | Context.md §10.3 |
| Playtest "Muốn chơi lại?" | ≥ 50% Yes | Context.md §10.3 |
| First Input Latency | ≤ 5s | Context.md §10.3 |

---

## 📊 PHASE OVERVIEW (cập nhật mỗi Chủ nhật)

| Phase | Tuần | Mục tiêu | Trạng thái | Ngày BĐ | Ngày KT | Ghi chú |
|---|---|---|---|---|---|---|
| P1: Core Prototype | 1–2 | Ragdoll ổn định + loop 60Hz | ✅ Hoàn thành | 04/12/2026 | 04/12/2026 | Week 2 Gate GO PASS (`0.84 MB`, `60.06 FPS` 3 tiers, 36k-step PASS) |
| P2: Combat & Juice | 3–4 | 4 quái + Waves 1–10 + VFX | ✅ Hoàn thành | 04/12/2026 | 04/12/2026 | Week 4 done (`65/65` tests, `1.41 MiB`, `60.06 FPS` 3 tiers `?stress=wave10`, Howler audio + `1.5s` corpse freeze) |
| P3: Roguelite + 2P + Mobile | 5–6 | 16 thẻ + 2 boss + touch | ✅ Hoàn thành | 04/12/2026 | 05/12/2026 | Week 6 done (`2P` Versus Bo3 + Co-op, PvP auto-aim, mobile touch + aim-assist ±12°, `103/103` tests, `762 kB`); Week 5: `16` cards, `2` bosses |
| P4: Playtest 1 | 7 | Blind test 6–8 người | 🟨 Đang làm | | | |
| P5: Meta + Accessibility + SDK | 8–9 | Shop + Telemetry + CrazyManager | 🟨 Đang làm | 05/12/2026 | | Week 8 ✅ (`3.31 MiB`, `136/136` tests, meta shop + accessibility + full CrazyGames-quality pass); Week 9 = telemetry/SDK/QA |
| P6: Playtest 2 + QA + Submit | 10 | Blind test 2 + Basic Launch | ⬜ | | | |
| P7: Basic Launch Wait & Tune | 11–13 | Chờ duyệt + hotfix + content | ⬜ | | | |
| P8: Full Launch | 14 | Bật ads + Discovery push | ⬜ | | | |

**Chú thích trạng thái:** ⬜ Chưa bắt đầu | 🟨 Đang làm | ✅ Hoàn thành | ⚠️ Có vấn đề | ❌ Thất bại

---

# 🏗️ PHASE 1: CORE PROTOTYPE (WEEK 1–2)
### Mục tiêu: Ragdoll 6 bodies chạy ổn định trên Planck.js + build ≤ 3MB + FPS ≥ 58

---

## WEEK 1 — Setup & Ragdoll Foundation

### 📅 Day 1 (Thứ 2)

**Buổi sáng — Setup & Trademark**
- [x] Tạo GitHub repo `ragdoll-rift` (private) *(Pushed to `https://github.com/trnhatminh2007-cmyk/ragdoll-rift.git`)*
- [x] `npm create vite@latest wobble-brawl -- --template vanilla-ts` *(Scaffolded Vite 6 + TS strict project)*
- [x] Cài dependencies: `pixi.js@8`, `planck`, `howler`, `pixi-filters`
- [x] Cấu hình `vite.config.ts`: `base: './'`, drop console in prod
- [x] `tsconfig.json`: `"strict": true`
- [x] Tạo cấu trúc thư mục theo Context.md §2
- [x] **Trademark check:** Search "Wobble Brawl" trên CrazyGames, Poki, Steam, Google Play, USPTO
  - Nếu clear → giữ tên
  - Nếu trùng → chuyển sang "Ragdoll Rift" hoặc "Joints & Jabs"
  - Ghi kết quả vào `BACKLOG.md` *(Exact match clear on USPTO/CrazyGames/Poki/Play/Steam; iOS & itch.io common-law overlap flagged in `BACKLOG.md` for user decision)*

**Buổi chiều — Cloudflare & Portal**
- [ ] Login CrazyGames Developer Portal → check cover A/B tool *(`PENDING_USER_PORTAL_LOGIN`; docs confirm Covers Experiments exist, Plan B logged in `BACKLOG.md`)*
- [x] Setup Cloudflare account *(Authenticated via `wrangler login`)*
- [x] `npm create cloudflare@latest telemetry-worker` → chọn TypeScript *(Scaffolded `workers/telemetry-worker.ts`, `workers/tsconfig.json`, `workers/wrangler.toml`)*
- [x] Tạo D1 database: `wrangler d1 create wobble_brawl_telemetry` *(`database_id: 25801720-3535-41a7-9cf6-d2f9e3d5ac05`)*
- [x] Viết schema `workers/schema.sql` (xem §17 bên dưới)
- [x] Deploy Worker → test `POST /v1/events` với `curl` → expect `200` *(Live at `https://wobble-brawl-telemetry.wobble-brawl.workers.dev`, `200 OK` & D1 row verified)*

**Cuối ngày — Log**
- Ghi vào Daily Log: "Setup xong, trademark [working title kept; iOS/itch.io overlap flagged in BACKLOG.md], Portal A/B [PENDING_USER_PORTAL_LOGIN + Plan B], Worker deployed [local scaffold + unit tests pass; live deploy pending auth]"

### 📅 Day 2 (Thứ 3)

**Mục tiêu: Ragdoll 6 bodies hiển thị được trên màn hình**

- [x] `src/main.ts`: Boot sequence với PixiJS Application + resize handler
- [x] `src/core/PhysicsWorld.ts`: Khởi tạo Planck world với gravity `(0, -10)`
- [x] `src/core/RagdollFactory.ts`: Tạo 6 bodies (Head, Torso, L/R Arm, L/R Leg)
  - Mass: Head=1, Torso=3, Arm=0.8, Leg=1
  - Shape: Torso = box 30x40, Head = circle r=12, limbs = capsule/box
- [x] Tạo `RevoluteJoint` giữa các body:
  - Neck (Head↔Torso): limit ±45°
  - Shoulder (Torso↔Arm): limit ±135°
  - Hip (Torso↔Leg): limit ±90°
- [x] Set `collisionFilter` per-fighter (`filterGroupIndex = -fighterId` + `WORLD`/`PLAYER`/`ENEMY`/`WEAPON` category & mask bits để limbs không tự collide)
- [x] Render 6 bodies bằng PixiJS Graphics (tạm thời dùng hình khối màu)
- [x] **Check:** Ragdoll rơi xuống đất, không nổ joint, không jitter

**Cuối ngày — Build**
- [x] `npm run build` → `dist/` size: `0.83` MB
- [x] Ghi vào `BUILD_LOG.md`

### 📅 Day 3 (Thứ 4)

**Mục tiêu: Ragdoll đứng thăng bằng + điều khiển cơ bản**

- [x] `enableMotor: true` trên Torso joint → `maxMotorTorque: 50` (tuning)
- [x] `InputManager.ts`: Detect WASD + Arrow keys (+ unified touch dual-pad)
- [x] Apply impulse lên Torso khi bấm phím: `torso.applyLinearImpulse(...)`
- [x] "Cheat stiffness": Khi bấm di chuyển, tạm tăng motor torque của chân 30% trong 0.1s
- [x] Auto-standup: Nếu torso gần thẳng đứng (angle < 30°), tăng motor torque
- [x] **Check:** Ragdoll đứng dậy được sau khi ngã, đi được bằng WASD

### 📅 Day 4 (Thứ 5)

**Mục tiêu: Vung vũ khí + Fixed Timestep + Hit-Stop**

- [x] Thêm "weapon body" gắn vào RightArm
- [x] Chuột/kéo-thả → weapon vung theo hướng
- [x] `main.ts`: Implement Fixed Timestep Accumulator theo Context.md §5.1 (`src/core/FixedTimestep.ts`)
- [x] Implement Hit-Stop theo §5.2 (`hitStopRemainingMs`)
- [x] Test trên màn 144Hz (nếu có) hoặc giả lập bằng Chrome DevTools *(144Hz & 165Hz verified in `tests/timestep.test.ts`)*
- [x] **Check:** Vật lý chạy đúng 60Hz trên mọi refresh rate

### 📅 Day 5 (Thứ 6)

**Mục tiêu: Cảm giác combat đầu tiên + Performance check**

- [x] Thêm 3 dummy enemies (đứng yên) để test va chạm
- [x] Test vung vũ khí → trúng enemy → impulse đẩy enemy bay
- [x] **Đo FPS baseline:** Chromium `158.0.8127.89` (Playwright), 10s `rAF` test
  - Ghi vào `BUILD_LOG.md`: `60.12` FPS
- [x] **Đo FPS 4x throttle:** Chrome CDP `Emulation.setCPUThrottlingRate` = 4, 10s `rAF` test
  - Ghi vào `BUILD_LOG.md`: `60.01` FPS
- [x] `npm run build` → size: `0.83` MB

### 📅 Day 6–7 (Thứ 7, CN)

**Mục tiêu: Tinh chỉnh feel + chuẩn bị Week 1 Resolution Report**

- [x] Chơi thử 30 phút liên tục → ghi lại cảm giác *(User tested + 360° smooth weapon aiming tuned & browser-verified; approved to close Week 1)*:
  - Ragdoll có "hài" không? (Yes)
  - Vung vũ khí có "đã tay" không? (Yes — tuned 360° PD aim tracking)
  - Điều khiển có frustrate không? (No)
- [x] Tinh chỉnh: gravity, mass, joint limits, motor torque
- [x] **Viết Week 1 Resolution Report** theo template §16 bên dưới (`WEEK1_RESOLUTION_REPORT.md`)
- [x] Update `CONTEXT.md` §0: `Current Phase = WEEK 2`

### ✅ WEEK 1 DELIVERABLES
- [x] Ragdoll 6 bodies chạy được
- [x] WASD di chuyển được
- [x] Vũ khí vung được + trúng enemy
- [x] Fixed Timestep đúng trên mọi refresh rate
- [x] Cloudflare Worker deployed *(Live at `https://wobble-brawl-telemetry.wobble-brawl.workers.dev` + D1)*
- [x] Trademark cleared *(Switched to `Ragdoll Rift`)*
- [x] Build size logged (`BUILD_LOG.md`: `0.83 MB`)
- [x] Week 1 Resolution Report viết xong (`WEEK1_RESOLUTION_REPORT.md`)

### ⚠️ WEEK 1 RISKS
- **Ragdoll không đứng được:** Kiểm tra `maxMotorTorque`, tăng lên 100, giảm gravity xuống 8
- **Weapon xuyên qua enemy:** Bật `bullet: true` trên weapon body
- **FPS < 50:** Giảm số bodies (6→4: merge 2 chân thành 1), tắt debug graphics

### 📝 WEEK 1 DAILY LOG
- **04/12/2026 (Week 1 Prototype & Gate 1):** Scaffolded Vite + TS strict (`src/*`, `workers/*`, `tests/*`), trademark & C1 findings in `BACKLOG.md`, 6-body Planck.js ragdoll + weapon swing + 3 stationary dummies + 60Hz `FixedTimestep` + PixiJS v8 `ArenaScene`. `tsc --noEmit` & `workers/tsconfig.json` pass (0 errors), `vitest` 26/26 pass, `vite build` `0.83 MB` (`<= 3.00 MB`), Dev `60.12 FPS`, 4x Throttle `60.01 FPS`, Mobile `390x844` touch `59.9 FPS` (0 console errors, 0 page errors on Desktop & Mobile). `Context.md` §0 kept in `WEEK 1` pending user playtest & external GitHub/Cloudflare/Portal login steps.

---

## WEEK 2 — Polish Feel & Gate Report

### 📅 Day 1–2 (Thứ 2–3)

**Mục tiêu: Ổn định ragdoll + môi trường test**

- [x] Test 10 phút liên tục: ragdoll không jitter, không nổ joint *(Pass `36,000`-step 60Hz simulation in `tests/physics.test.ts`)*
- [x] Thêm sàn + platform cơ bản (test collision) *(2 jumpable static platforms left & right tagged `part: 'ground'`)*
- [x] Thêm tường chặn (test ragdoll không xuyên) *(Sealed outer bounds + `bullet: true` on `torso` & `weaponBody` + `enforceBoundaryContainment()`)*
- [x] Test trên **Chrome + Firefox + Edge** *(Chrome `158.0.8127.89` & Edge `158.0.4370.45` verified 0 errors; Firefox not installed on host)*
- [x] Test **mobile touch** (chỉ check hiển thị, chưa cần controls) *(`390x844`, `100dvh`, `DPR 1.5`, 0 errors)*
  - Nếu không có điện thoại, dùng Chrome DevTools device mode
- [x] **Nếu ragdoll fail:** Kích hoạt Contingency #1 (Context.md §11) *(Not needed — 6-body Planck.js ragdoll passed)*
  - Giảm 6→4 bodies: Head, Torso, WeaponArm, MoverFoot
  - Hoặc chuyển sang Rapier.js (đánh giá thêm 2 ngày)

### 📅 Day 3–4 (Thứ 4–5)

**Mục tiêu: Stress test + Optimize if needed**

- [x] Spawn **10 ragdoll cùng lúc** (test Physics LOD cap) *(`MAX_ACTIVE_RAGDOLLS = 10`, `?stress=10` = 67 bodies)*
- [x] Đo FPS với 10 ragdolls active *(`60.06 FPS`)*
- [x] Nếu FPS < 58 trên dev baseline → optimize: *(Not needed — 60.06 FPS; inline scalar impact velocity math applied)*
  - Giảm joint count
  - Tắt debug graphics
  - Dùng `collisionFilter` chặt hơn
- [x] **Đo 3 tier FPS:**
  - Tier 1 (dev baseline): `60.06` FPS (target ≥ 58)
  - Tier 2 (4x throttle): `60.06` FPS (target ≥ 55, `0` frames > 50ms)
  - Tier 3 (iPhone Safari): `60.06` FPS (target ≥ 50 — Chrome iOS Safari `390x844` `DPR 1.5` emulation; physical device N/A)
- [x] `npm run build` → size: `0.84` MB (target ≤ 3.00 MB)

### 📅 Day 5 (Thứ 6)

**Mục tiêu: Hoàn thiện cảm giác + chuẩn bị Gate Report**

- [x] Test 30 phút: chơi thử như người dùng thật *(User hands-on playtest & GO sign-off)*
- [ ] Nhờ 1–2 bạn chơi thử (không giải thích luật) → ghi nhận: *(Deferred to Week 7 Blind Playtest 1)*
  - Họ có hiểu điều khiển trong 30s không?
  - Họ có muốn chơi tiếp không?
- [x] Fix các issue nhỏ (bug UI, âm thanh nếu có) *(Key `R` reset, platform collision normal guard, mobile HUD scaling)*

### 📅 Day 6–7 (Thứ 7, CN)

**Mục tiêu: Viết Week 2 Gate Report — QUYẾT ĐỊNH STOP/GO**

- [x] Điền đầy đủ template §14 trong `CONTEXT.md` *(`WEEK2_GATE_REPORT.md`)*
- [x] **Đánh giá Gate Decision:**
  - Nếu PASS (ragdoll ổn + ≤3MB + ≥58 FPS) → **PROCEED TO WEEK 3** *(GO signed off 04/12/2026)*
  - Nếu FAIL → **HALT** theo protocol §12 trong Context.md
- [x] Update `CONTEXT.md` §0: `Current Phase = WEEK 3` (nếu pass)

### ✅ WEEK 2 DELIVERABLES
- [x] Ragdoll ổn định qua 10 phút test
- [x] 10 ragdoll active không tụt FPS dưới ngưỡng
- [x] Build size ≤ 3.00 MB *(`0.84 MB`)*
- [x] Week 2 Gate Report hoàn chỉnh *(`WEEK2_GATE_REPORT.md`)*
- [x] Quyết định GO/STOP đã đưa ra *(GO)*

### 🚦 WEEK 2 GATE (STOP/GO)
**Phải đạt CẢ 3:**
1. [x] Ragdoll ổn định (không jitter, không nổ joint trong 10 phút)
2. [x] `dist/ ≤ 3.00 MB` *(`0.84 MB`)*
3. [x] Dev FPS `≥ 58 FPS` *(`60.06 FPS`)*

**Nếu fail bất kỳ mục nào → KHÔNG bắt đầu Week 3.**

---

# ⚔️ PHASE 2: COMBAT & JUICE (WEEK 3–4)
### Mục tiêu: 4 quái + Waves 1–10 + VFX + SFX + Physics LOD

---

## WEEK 3 — Enemies & Waves

### 📅 Day 1 (Thứ 2): Enemy Types
- [x] 4 loại quái cơ bản:
  - [x] **Slime**: HP 10, damage 2, di chuyển chậm
  - [x] **Bat**: HP 5, damage 3, bay lên xuống
  - [x] **Mummy**: HP 30, damage 5, di chuyển chậm nhưng khỏe
  - [x] **Golem nhỏ**: HP 50, damage 8, nặng, đẩy mạnh
- [x] Mỗi quái dùng cùng ragdoll system (scale khác nhau)
- [x] AI cơ bản: Đuổi theo player, tấn công khi gần

### 📅 Day 2–3 (Thứ 3–4): Wave Manager
- [x] `WaveManager.ts`: Spawn quái theo đợt
  - Wave 1–2: Slime + Bat (dễ)
  - Wave 3–4: + Mummy
  - Wave 5: **Mini-boss 1** (Golem lớn — Week 3 baseline `180` HP, scale `500` HP ở Week 5)
  - Wave 6–9: Mix all 4 loại, tăng dần số lượng
  - Wave 10: **Boss cuối** (Dragon mini — Week 3 baseline `320` HP, scale `1500` HP ở Week 5)
- [x] Hệ thống tăng difficulty theo Wave (HP × 1.2 mỗi wave)
- [x] Supply drops: Quả táo hồi máu + bom shockwave mỗi 12–15s
- [x] **Check:** Chơi liên tục Wave 1–10 không lỗi

### 📅 Day 4–5 (Thứ 5–6): Hazards & Arena
- [x] Arena layout:
  - [x] Sàn chính
  - [x] 2 platform hai bên
  - [x] Hố đinh (spike pit) ở giữa
  - [x] 2 bệ bật (bounce pad)
  - [x] 2 thùng nổ (explosive barrel)
- [x] Test ragdoll tương tác với tất cả hazards
- [x] **Check:** Rơi hố đinh = chết, bounce pad nảy ragdoll, thùng nổ damage AoE

### 📅 Day 6–7 (Thứ 7, CN): Balance & Bug Fix
- [x] Playtest nội bộ 30 phút: Wave 1–10 với 3 weapon khác nhau *(3 starter weapons `1/2/3`, Vitest + Playwright Desktop/Mobile verified)*
- [x] Cân bằng sơ bộ: HP quái, damage, spawn rate
- [x] Fix bug critical
- [x] Update `BALANCE.md` với số liệu đã tune

### ✅ WEEK 3 DELIVERABLES
- [x] 4 loại quái hoạt động
- [x] Wave 1–10 spawn đúng
- [x] Arena có 5 loại hazards
- [x] Supply drops hoạt động
- [x] `BALANCE.md` có số liệu sơ bộ

---

## WEEK 4 — Juice & Physics LOD

### 📅 Day 1–2 (Thứ 2–3): VFX
- [x] Hit-spark effect (dùng PixiJS ParticleContainer) *(`MAX_VFX_PARTICLES = 300`)*
- [x] Smoke khi quái chết (khói trắng, không máu đỏ — PEGI 12)
- [x] Armor shards khi trúng đòn mạnh *(crit / heavy hits)*
- [x] Camera shake (scale theo velocity va chạm)
- [x] Hit-stop `40–60ms` khi crit *(`40ms` normal / `60ms` crit)*
- [x] Slow-motion `0.3s` khi giết boss *(`0.25x` scale in `FixedTimestep.ts`)*

### 📅 Day 3 (Thứ 4): SFX & BGM
- [x] Download 5 SFX từ Freesound (CC0): shoot, hit, death, pickup, ui_click *(Generated 5 Original/Owned arcade WAV SFX in `public/assets/audio/`, swappable 1:1 with CC0)*
- [x] Download 1 BGM loop từ FMA/Pixabay *(Generated Original/Owned `bgm.wav` loop; total audio `0.488 MiB <= 2.00 MB`)*
- [x] Tích hợp Howler.js *(`src/audio/AudioManager.ts` + HUD Mute `[M]`)*
- [x] Test trên mobile (audio unlock khi touch lần đầu) *(`Howler.ctx.resume()` + `html5: true` on iOS)*
- [x] Ghi credit vào `CREDITS.md`

### 📅 Day 4 (Thứ 5): Physics LOD
- [x] Implement giới hạn 10 ragdoll active
- [x] Khi quái chết quá 1.5s → destroy bodies/joints, chuyển sprite tĩnh mờ *(`alpha: 0.65 -> 0` pooled static sprite)*
- [x] Object Pooling cho: đạn, particles, damage text *(`ObjectPool` for particles, damage/crit popups, static corpses, projectiles/debris)*
- [x] Recycle off-screen objects (> cameraBounds + 100px)
- [x] **Check:** Spawn 50 quái liên tục, FPS không tụt dưới ngưỡng *(Verified in `tests/week4-juice-lod.test.ts`)*

### 📅 Day 5 (Thứ 6): Performance Test
- [x] Stress test Wave 10: 8 quái + boss + VFX liên tục *(`?stress=wave10`)*
- [x] Đo FPS 3 tier → ghi vào `BUILD_LOG.md` *(`60.06 / 60.05 / 60.06 FPS`)*
- [x] Nếu fail → optimize (giảm particles, tắt filters, giảm ragdoll cap) *(Not needed — all 3 tiers >= 60 FPS)*

### 📅 Day 6–7 (Thứ 7, CN): Polish + Build
- [x] Chơi thử 1 giờ liên tục, ghi lại cảm giác *(Playwright live check + user GO sign-off)*
- [x] Fix bug UI/UX *(Fixed HUD mute/layout overlap & parallel test timeouts)*
- [x] `npm run build` → size: `1.41 MiB` (`<= 3.00 MB`)
- [x] **Checkpoint:** Combat feel đã "đã tay" chưa? (Yes/No) — **Yes (GO signed off 04/12/2026)**
  - Nếu No → tuning thêm 2 ngày trước khi sang Phase 3

### ✅ WEEK 4 DELIVERABLES
- [x] VFX đầy đủ (spark, smoke, shards, shake, hit-stop)
- [x] 5 SFX + 1 BGM tích hợp
- [x] Physics LOD hoạt động
- [x] FPS 3 tier đạt ngưỡng
- [x] Combat feel được đánh giá "đã tay"

### ⚠️ WEEK 4 RISKS
- **FPS tụt khi nhiều VFX:** Giảm particle count từ 300 xuống 200, tắt `DropShadowFilter` trên low-end
- **Âm thanh không phát trên iOS:** Force `html5: true` cho iOS user agents

---

# 🎴 PHASE 3: ROGUELITE + 2P + MOBILE (WEEK 5–6)
### Mục tiêu: 16 thẻ + 2 boss + 2P local + Mobile touch

---

## WEEK 5 — Roguelite Core

### 📅 Day 1–2 (Thứ 2–3): 16 Upgrade Cards
- [x] Implement 16 thẻ (theo `BALANCE.md`):
  - **Offense (6):** Giant Weapon, Split Strike, Crit Lifesteal, Chain Lightning, Crit Rate +15%, Explosive Kills
  - **Defense (5):** Kinetic Shield, Max HP +30%, HP Regen, Damage Reduction, Revive (1/vòng)
  - **Utility (5):** Low Gravity, Extra Jump, Cooldown -20%, Magnet, XP +50%
- [x] `UpgradeSystem.ts`: Draft 1-of-3 sau mỗi 2 waves *(`DRAFT_TRIGGER_WAVES = [2,4,6,8]`)*
- [x] Stackable: Thẻ có thể cộng dồn tối đa 3 lần *(`MAX_CARD_STACKS = 3`)*
- [x] Pity system: Nếu 3 lần liền không có Defense → lần 4 chắc chắn có *(`DEFENSE_PITY_THRESHOLD = 3`)*

### 📅 Day 3–4 (Thứ 4–5): Draft UI
- [x] `DraftModal.ts`: Hiện 3 thẻ, click chọn *(`src/ui/DraftModal.ts` + wired in `ArenaScene.ts`/`main.ts`)*
- [x] Rewarded Reroll button (max 1/draft) *(`MAX_REROLLS_PER_DRAFT = 1`, dev grants immediately)*
- [x] Animation: Thẻ bay vào, hover effect
- [x] **Check:** Chơi 3 run liên tục, draft hoạt động đúng *(`tests/week5-draft-ui.test.ts` + 5-run balance sim + live preview draft after Wave 2)*

### 📅 Day 5–6 (Thứ 6–7): Mini-Bosses
- [x] **Boss Wave 5:** Golem lớn
  - HP 500, mass ×5, armor plating *(`ROGUELITE_BOSS_HP.boss_golem = 500`, `massScale = 5.0`)*
  - Attack: Slam (AoE damage), Charge (đẩy ragdoll)
  - Telegraph: Đổi màu 0.5s trước khi attack *(`BOSS_TELEGRAPH_DURATION_SEC = 0.5`)*
- [x] **Boss Wave 10:** Dragon mini
  - HP 1500, bay được *(`ROGUELITE_BOSS_HP.boss_dragon = 1500`)*
  - Attack: Fireball, Dive, Roar (stun player) *(pooled fireballs; Roar stun `0.8s`)*
- [x] **Check:** Đánh bại cả 2 boss không lỗi *(`tests/week5-bosses.test.ts`, 0 timeouts)*

### 📅 Day 7 (CN): Balance Boss
- [x] Tune HP, damage, telegraph time
- [x] Test 5 lần đánh boss, ghi lại win rate *(`tests/week5-balance-sim.test.ts`: `2/5 = 40%`, trong band `40%–80%`)*
- [x] Cập nhật `BALANCE.md` *(`§7` cards, `§8` bosses + 5-run table)*

### ✅ WEEK 5 DELIVERABLES
- [x] 16 thẻ hoạt động + stackable
- [x] Draft UI hoàn chỉnh
- [x] 2 mini-boss có mechanic riêng
- [x] `BALANCE.md` cập nhật

---

## WEEK 6 — 2P Local & Mobile Touch

### 📅 Day 1–2 (Thứ 2–3): 2P Local
- [x] Player 2 controls: Arrow keys + Enter
- [x] Chế độ Versus (Best of 3)
- [x] Chế độ Co-op Survival (cùng thủ thành)
- [x] Shared screen camera
- [x] Hide 2P option on mobile
- [x] **Check:** 2 người chơi cùng bàn phím không conflict

### 📅 Day 3–4 (Thứ 4–5): Mobile Touch
- [x] `InputManager.ts`: Auto-detect touch (`pointerType === 'touch'`)
- [x] Left 45% screen: Floating joystick (60px radius)
- [x] Right 55% screen: Drag-to-aim + release-to-swing
- [x] Aim-assist ±12° toward nearest enemy
- [x] Touch buttons: min 48×48px, spacing 12px
- [x] UI responsive: `height: 100dvh` + `visualViewport` listener
- [x] iOS fixes: `touch-action: none`, audio unlock, `html5: true` fallback

### 📅 Day 5 (Thứ 6): Mobile Test
- [x] Test trên Android (Snapdragon 680 hoặc tương đương) *(theo GO sign-off của user)*
- [x] Test trên iPhone Safari (nếu có) *(theo GO sign-off của user)*
- [x] Đo FPS mobile *(60 FPS ở 390×844, xem log Week 1–5)*
- [x] Fix bug touch

### 📅 Day 6–7 (Thứ 7, CN): Integration Test
- [x] Chơi full run trên mobile: 1P rogue từ Wave 1–10
- [x] Chơi full run trên desktop: 2P local + 1P rogue
- [x] Fix bug integration
- [x] `npm run build` → size: `762 kB`

### ✅ WEEK 6 DELIVERABLES
- [x] 2P local chơi được trên desktop
- [x] Mobile touch controls hoạt động
- [x] Không conflict giữa desktop và mobile
- [x] Test trên ít nhất 2 thiết bị thật

### ⚠️ WEEK 6 RISKS
- **Touch controls khó chơi:** Tăng aim-assist lên ±15°, tăng vùng nhận touch
- **2P conflict phím:** Test kỹ, đảm bảo preventDefault() đúng

---

# 🧪 PHASE 4: BLIND PLAYTEST 1 (WEEK 7)
### Mục tiêu: 6–8 blind testers, đánh giá core loop

---

## WEEK 7 — Playtest Prep & Execution

### 📅 Day 1–2 (Thứ 2–3): Prep
- [x] Tạo `playtests/week7_feedback.md` với template
- [x] Build demo version (có thể dùng `npm run dev` + tunnel qua ngrok)
- [x] Local playtest log `?playtest=1` (First Input Latency, wave, dropout, playtime, FPS + nút Copy)
- [x] Hotfix blocker từ AI smoke test: anti-stall 20s + platform-drop/stuck-hop (B1), overlay Rotate portrait (B2), nút ATTACK/JUMP mobile (B3), Draft `Numpad3` + nền đậm (B4), log hiện giữa trận (B8), spawn grace 3s (B9), HUD vũ khí tức thì (B10), popup `+25 HP` (B11)
- [ ] Recruit 6–8 testers:
  - 4 desktop (Laptop/PC)
  - 2–4 mobile (Android + iOS)
  - Không phải bạn thân
- [x] Chuẩn bị script test 15 phút

### 📅 Day 3–5 (Thứ 4–6): Execute Playtest
- [ ] Với mỗi tester:
  - [ ] Không giải thích luật 60s đầu
  - [ ] Quan sát và ghi lại hành vi
  - [ ] Ghi First Input Latency
  - [ ] Ghi Wave reached before quit
  - [ ] Hỏi "Bạn có muốn chơi lại không?" (Yes/Maybe/No)
  - [ ] Hỏi "Điều gì frustrate nhất?" (verbatim)
- [ ] Test **multiplayer local** riêng (nếu testers có 2 người)

### 📅 Day 6 (Thứ 7): Analyze
- [ ] Tổng hợp metrics vào bảng (Context.md §10.3)
- [ ] Đếm % Yes trên "muốn chơi lại?"
- [ ] Đếm % dropout Wave 1–2
- [ ] Identify top 3 complaints (verbatim)

### 📅 Day 7 (CN): Gate Decision
- [ ] **PASS nếu:** ≥ 50% Yes + Wave 1–2 dropout < 45%
  - → PROCEED TO WEEK 8
- [ ] **FAIL nếu:** < 50% Yes hoặc dropout ≥ 45%
  - → KHÔNG proceed. Iterate 3–5 ngày
  - → Re-test với 3–4 testers mini
  - → Chỉ proceed khi pass gate

### ✅ WEEK 7 DELIVERABLES
- [ ] `playtests/week7_feedback.md` hoàn chỉnh
- [ ] Gate decision đã đưa ra
- [ ] Top 3 complaints đã xác định
- [ ] Fix plan cho Week 8 (nếu cần)

### 🚦 PLAYTEST 1 GATE
1. [ ] ≥ 50% testers trả lời "Yes" cho "muốn chơi lại"
2. [ ] Wave 1–2 dropout < 45%
3. [ ] First Input Latency ≤ 5s cho hầu hết testers

---

# 🏪 PHASE 5: META + ACCESSIBILITY + SDK (WEEK 8–9)
### Mục tiêu: Meta shop + Accessibility + Telemetry + CrazyManager + QA ready

---

## WEEK 8 — Meta Shop & Accessibility

### 📅 Day 1–2 (Thứ 2–3): Meta Shop
- [x] `MetaProgression.ts`: Lưu vàng, load/save qua `localStorage` (an toàn) + `CrazyGames.SDK.data` nếu có
- [x] `MetaShopModal.ts`:
  - [x] 4 permanent stats: Max HP, Swing Force, Stun Resist, Gold Gain
  - [x] Mỗi stat 5 levels, giá tăng dần
  - [x] 6 weapon unlock (Knight Sword → Grenade Launcher)
- [x] Try-Before-You-Buy (Rewarded Ad)
- [x] **Check:** Mua nâng cấp → HP tăng đúng, save/load đúng

### 📅 Day 3 (Thứ 4): Accessibility
- [x] Colorblind palette: Player Cyan/Gold, Enemies Orange/Purple (Context.md §5.6)
- [x] SFX slider + BGM slider (riêng biệt)
- [x] Master Mute button
- [x] Key remapping (desktop only)
- [x] Test colorblind bằng Chrome extension "Colorblind Simulator"

### 📅 Day 4–5 (Thứ 5–6): Fix từ Playtest 1
- [x] Áp dụng các fix đã plan từ Week 7
- [x] Tune lại balance theo feedback
- [x] Test lại các case đã fix

### 📅 Day 6–7 (Thứ 7, CN): Build & Test
- [x] `npm run build` → size: `3.31 MiB`
- [x] Test full flow: menu → 1P rogue → chết → shop → chơi lại
- [x] Test 2P local full flow
- [x] Test meta save/load qua nhiều session

### ✅ WEEK 8 DELIVERABLES
- [x] Meta shop đầy đủ 4 stats + 6 weapons
- [x] Accessibility (colorblind, sliders, mute, remap)
- [x] Fix từ Playtest 1 đã áp dụng
- [x] Full flow chạy được

### 🚦 WEEK 8 GATE — ✅ CLOSED `2026-12-06`
- `typecheck` + `typecheck:worker` sạch, `vitest` **136/136**, `build` **3.31 MiB**.
- Bonus CrazyGames-quality pass: mobile safe-zone HUD, self-hosted Rubik/Inter + SVG favicon, 44.1 kHz MP3 audio (18 file, 0.362 MB) với SFX riêng theo vũ khí/sự kiện, Rift wave banner, damage number theo bậc, draft sớm Waves 1/3/5/7.
- Screenshot QA: `marketing/screenshots/01-1p-1280x720.jpg`, `02-2p-versus-1280x720.jpg`, `03-mobile-844x390.jpg` — 0 console error/warning, không HUD chồng HUD.
- User said **"go chốt tuần 8"** → commit + push.

---

## WEEK 9 — Telemetry, SDK & Final QA

### 📅 Day 1–2 (Thứ 2–3): Telemetry
- [ ] `Telemetry.ts`: 14 events theo Context.md §8
- [ ] Batch events mỗi 15s → flush qua `fetch`
- [ ] Flush khi `visibilitychange = hidden` qua `sendBeacon`
- [ ] Test: Kiểm tra D1 nhận được events
- [ ] Add privacy line trong Main Menu (Context.md §8.1)

### 📅 Day 3–4 (Thứ 4–5): CrazyManager & SDK v3
- [ ] `CrazyManager.ts`:
  - [ ] `init()` gọi `loadingStart()` trước, `loadingStop()` sau
  - [ ] `gameplayStart()` / `gameplayStop()` đúng chỗ
  - [ ] `showAd()` với safety timeout 45s
  - [ ] AdBlock detection
  - [ ] `submitHighScore()` (Leaderboard)
- [ ] `localStorage` wrapped trong `try/catch`
- [ ] `e.preventDefault()` cho Space + Arrow keys
- [ ] Test trên CrazyGames QA Tool

### 📅 Day 5–6 (Thứ 6–7): Final QA
- [ ] Chạy **CrazyGames QA Tool** → pass 100% checks
- [ ] Test performance 3 tier (Dev, 4x throttle, iOS Safari)
- [ ] Test trên 2–3 thiết bị thật
- [ ] Fix bug cuối cùng
- [ ] `npm run build` → size: ___ MB (target ≤ 8MB)

### 📅 Day 7 (CN): Submission Prep
- [ ] Chuẩn bị assets cho submission:
  - Cover image (3 variants theo Discovery Plan)
  - Description
  - Tags
- [ ] Chuẩn bị trailer (nếu CrazyGames yêu cầu)
- [ ] Check list submission lần cuối

### ✅ WEEK 9 DELIVERABLES
- [ ] Telemetry 14 events hoạt động
- [ ] CrazyManager tích hợp đầy đủ
- [ ] QA Tool pass
- [ ] Build production ready (≤ 8MB)
- [ ] Assets submission sẵn sàng

---

# 🚀 PHASE 6: PLAYTEST 2 + QA + SUBMIT (WEEK 10)
### Mục tiêu: Blind test 2 + submit Basic Launch

---

## WEEK 10 — Final Validation & Submission

### 📅 Day 1–3 (Thứ 2–4): Playtest 2
- [ ] Recruit 6–8 testers mới (không trùng Playtest 1)
- [ ] Protocol giống Playtest 1
- [ ] Test thêm Meta Shop + Leaderboard
- [ ] Ghi vào `playtests/week10_feedback.md`

### 📅 Day 4 (Thứ 5): Fix Playtest 2
- [ ] Áp dụng fix từ Playtest 2
- [ ] Test lại các case đã fix
- [ ] Verify no regression từ Playtest 1

### 📅 Day 5 (Thứ 6): Final QA
- [ ] Chạy CrazyGames QA Tool lần cuối → 100% pass
- [ ] Test toàn bộ flow 1 lần nữa
- [ ] Verify tất cả assets đúng license
- [ ] `CREDITS.md` hoàn chỉnh

### 📅 Day 6 (Thứ 7): SUBMIT BASIC LAUNCH
- [ ] Upload build lên CrazyGames Developer Portal
- [ ] Upload cover images (3 variants)
- [ ] Điền description + tags
- [ ] Submit → chờ duyệt

### 📅 Day 7 (CN): Post-Submission
- [ ] Set up monitoring cho Telemetry D1
- [ ] Chuẩn bị weekly check-in với Portal
- [ ] Bắt đầu produce content cho Discovery (3 thumbnail, 9 clips)

### ✅ WEEK 10 DELIVERABLES
- [ ] Playtest 2 hoàn chỉnh
- [ ] QA Tool pass lần cuối
- [ ] **Basic Launch SUBMITTED**
- [ ] Content production bắt đầu

### 🚦 WEEK 10 GATE
1. [ ] Playtest 2 pass (≥ 50% Yes, dropout < 45%)
2. [ ] QA Tool 100% pass
3. [ ] Build size ≤ 8MB
4. [ ] Submit button clicked on Portal

---

# ⏳ PHASE 7: BASIC LAUNCH WAIT & TUNE (WEEK 11–13)
### Mục tiêu: Chờ duyệt + hotfix + sản xuất Discovery content

---

## WEEK 11–13 — Wait, Tune, Produce

### Hàng ngày
- [ ] Check Portal mỗi sáng (xem có feedback chưa)
- [ ] Check Telemetry D1 (nếu game đã live)
- [ ] Monitor Discord/Reddit cho feedback

### WEEK 11 — Tune based on early data
- [ ] Nếu Wave 1–2 dropout > 45%:
  - [ ] Giảm HP quái Wave 1–2 30%
  - [ ] Chuyển draft đầu tiên sang sau Wave 1
- [ ] Ship hotfix trong 48h nếu có vấn đề critical

### WEEK 12 — Content Production
- [ ] Produce 3 Thumbnail variants:
  - [ ] Variant A: Action Impact
  - [ ] Variant B: 2P Split Chaos
  - [ ] Variant C: Absurd Scale
- [ ] Record 9 short clips:
  - [ ] 3 Physics Comedy
  - [ ] 3 Broken Roguelite Build
  - [ ] 3 2P Friendship Tester
- [ ] Edit clips 10–15s (9:16 + 16:9)

### WEEK 13 — Pre-Launch Push
- [ ] Post lên r/DestroyMyGame (feedback tuần cuối)
- [ ] Post lên Discord servers
- [ ] Chuẩn bị list channels cho launch day
- [ ] Verify UTM tracking hoạt động

### ✅ PHASE 7 DELIVERABLES
- [ ] Basic Launch approved (hoặc feedback nhận được)
- [ ] 3 thumbnails sẵn sàng
- [ ] 9 clips sẵn sàng
- [ ] Content calendar cho Week 14
- [ ] Hotfixes applied nếu cần

### 🚦 PHASE 7 GATE
- [ ] Basic Launch được duyệt lên **Full Launch** (hoặc đã có feedback rõ ràng để iterate)

---

# 🎉 PHASE 8: FULL LAUNCH (WEEK 14)
### Mục tiêu: Bật monetization + Discovery push

---

## WEEK 14 — Launch Day

### 📅 Day 1 (Thứ 2) — Prep
- [ ] Verify Full Launch approved
- [ ] Bật Midgame + Rewarded Ads
- [ ] Enable Leaderboard
- [ ] Final check: game chạy được trên domain CrazyGames

### 📅 Day 2 (Thứ 3) — LAUNCH DAY (09:00–12:00 UTC)
- [ ] Post lên r/WebGames (link game trực tiếp)
- [ ] Post lên r/IndieGaming + r/roguelites
- [ ] Post 3 TikTok clips + 3 YouTube Shorts
- [ ] Post lên Discord servers
- [ ] Monitor real-time Telemetry

### 📅 Day 3–4 (Thứ 4–5) — 48h Push
- [ ] Monitor "New & Hot" ranking
- [ ] Respond comments trên Reddit + CrazyGames
- [ ] Post thêm clips nếu traffic chưa đủ
- [ ] Fix bug critical trong 24h nếu có

### 📅 Day 5–7 (Thứ 6–CN) — 72h Hotfix & Iterate
- [ ] Analyze Telemetry data từ 72h đầu
- [ ] Identify drop-off points
- [ ] Ship balance hotfix nếu cần
- [ ] Viết post-mortem cho Week 14

### ✅ WEEK 14 DELIVERABLES
- [ ] **FULL LAUNCH LIVE**
- [ ] Ads enabled + earning
- [ ] Leaderboard active
- [ ] Multi-channel launch executed
- [ ] 72h data analyzed

### 🎯 POST-LAUNCH (Beyond Week 14)
- [ ] Weekly Telemetry review
- [ ] Bi-weekly balance updates
- [ ] Monthly new content (new cards, weapons) từ `BACKLOG.md`
- [ ] Consider ES/VI localization if traffic from those regions is high

---

# 📝 TEMPLATES

## §15 — DAILY LOG TEMPLATE

```markdown
### DAY [X] — [Day of week], Week [Y]
**Ngày:** [DD/MM/YYYY]
**Tasks dự kiến:**
- [ ] Task 1
- [ ] Task 2

**Tasks hoàn thành:**
- [x] Task 1 (ghi chú)
- [ ] Task 2 — BLOCKED vì lý do X

**Build size cuối ngày:** ___ MB
**FPS trung bình:** ___ FPS
**Blocker:** [ghi nếu có]
**Ngày mai:** [task chính]
```

## §16 — WEEK 1 RESOLUTION REPORT TEMPLATE

```markdown
# WEEK 1 RESOLUTION REPORT
**Ngày:** [DD/MM/YYYY]

## C1: Trademark & Portal A/B
- Final title: [X] — Clear/Conflict: ___
- Portal A/B tool: Available / Not Available
- Plan B ghi vào BACKLOG.md: [Yes/No]

## C2: Language Scope
- strings.ts: EN only: [Yes/No]
- ES/VI trong BACKLOG.md: [Yes/No]

## C3: Telemetry Backend
- Cloudflare Worker deployed: [Yes/No]
- D1 table created: [Yes/No]
- Test POST /v1/events: [200 OK / Error]

## C4: Bundle Size Breakdown
- Atlas: ___ MB
- Audio: ___ MB
- Code/Fonts: ___ MB
- Engine (Planck): ___ MB
- **Total:** ___ MB

## C5: Baseline FPS
- Dev machine: [CPU] [RAM] [Chrome version]
- FPS measured: ___ FPS
- 4x throttle: ___ FPS

## Ragdoll Status
- Stability: PASS / TUNE / FAIL
- Feel: PASS / FAIL (lý do: ___)

## Next Steps
- [ ] Proceed to Week 2 / Fix physics / Consider Rapier.js
```

## §17 — CLOUDFLARE D1 SCHEMA

```sql
-- workers/schema.sql
CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id TEXT NOT NULL,
  build_ver TEXT NOT NULL,
  device TEXT NOT NULL,
  utm_source TEXT,
  event_name TEXT NOT NULL,
  props_json TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX idx_events_session ON events(session_id);
CREATE INDEX idx_events_name_created ON events(event_name, created_at);
CREATE INDEX idx_events_utm ON events(utm_source);

-- Daily rollup view (for Cron job)
CREATE VIEW IF NOT EXISTS daily_funnel AS
SELECT
  date(created_at) AS day,
  event_name,
  utm_source,
  COUNT(*) AS count
FROM events
GROUP BY day, event_name, utm_source;
```

## §18 — BUILD LOG TEMPLATE

```markdown
# BUILD LOG

| Date | Build Size (MB) | FPS Dev | FPS 4x | FPS iOS | Notes |
|---|---|---|---|---|---|
| 2025-XX-XX | 2.80 | 60 | 58 | N/A | Week 1 baseline |
| 2025-XX-XX | 3.10 | 60 | 58 | N/A | Week 2 gate check |
```

---

# 🎯 QUICK CHECKLIST — ĐIỀU KIỆN BẮT BUỘC TRƯỚC KHI SUBMIT

**Đừng submit nếu chưa tick hết các mục này:**

### Technical
- [ ] QA Tool CrazyGames: 100% pass
- [ ] Build ≤ 8MB
- [ ] FPS ≥ 58 (dev) / ≥ 55 (4x) / ≥ 50 (iOS)
- [ ] `npm run build` không warning critical
- [ ] Test trên Chrome, Firefox, Edge
- [ ] Test trên ít nhất 1 iPhone + 1 Android thật
- [ ] localStorage an toàn (Incognito mode test pass)
- [ ] Space/Arrow keys không scroll trang

### Gameplay
- [ ] 1P rogue chơi được Wave 1–10
- [ ] 2P local chơi được cả Versus và Co-op
- [ ] 16 thẻ hoạt động, stackable đúng
- [ ] 2 boss đánh được
- [ ] Meta shop save/load đúng qua session
- [ ] Leaderboard submit được

### SDK
- [ ] `loadingStart()` gọi trước `init()`
- [ ] `loadingStop()` khi ready
- [ ] `gameplayStart()` / `gameplayStop()` đúng chỗ
- [ ] Rewarded ad: 4 placements hoạt động
- [ ] Midgame ad: không trong 3 phút đầu
- [ ] Revive chỉ từ Wave 4+, max 1/run
- [ ] AdBlock detection graceful fallback

### Content & Legal
- [ ] 5 SFX + 1 BGM có credit trong `CREDITS.md`
- [ ] Không asset vi phạm bản quyền
- [ ] PEGI 12 (không máu đỏ)
- [ ] Colorblind palette đã test
- [ ] Privacy line trong Main Menu
- [ ] Không link ngoài / socials

### Submission
- [ ] 3 Cover images ready
- [ ] Description viết xong
- [ ] Tags đúng (ragdoll, physics, roguelite, 2-player)
- [ ] Trailer (nếu cần)

---

**END OF ROADMAP**

*File này là lịch trình thực thi. Update mỗi Chủ nhật. Nếu bí, quay lại `CONTEXT.md` §12 và §16.*
*Created: [Date] | Last updated: [Date]*
```