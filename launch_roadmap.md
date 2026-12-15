# Lộ trình đưa Ragdoll Rift lên CrazyGames

Bắt đầu từ bản Beta hiện tại (khoảng 70–75%) và làm tới khi nộp được lên CrazyGames. Có **7 giai đoạn (P0 → P6)**, mỗi giai đoạn có danh sách checkbox và một **cổng chốt (Gate)**. Chỉ sang giai đoạn sau khi Gate của giai đoạn trước đã đạt, đúng như luật "làm xong từng tuần" trong [OPENCODE_CONTEXT.md](file:///d:/wobble-brawl/OPENCODE_CONTEXT.md).

```mermaid
flowchart LR
  P0["P0 Chốt nền tảng"] --> P1["P1 Chơi đơn VS AI + Training"]
  P1 --> P2["P2 Combat 3 nhịp"]
  P2 --> P3["P3 Đồng bộ Art"]
  P3 --> P4["P4 UX/HUD/Audio polish"]
  P4 --> P5["P5 SDK + Hiệu năng + Mobile"]
  P5 --> P6["P6 Playtest + Nộp bài"]
```

## Hiện trạng đã kiểm tra (15/12)
- `npm run typecheck`: **pass**. Lỗi `TrainingToolbar` / `comboHits` lúc trước đã được luồng làm song song sửa xong; [TrainingToolbar.ts](file:///d:/wobble-brawl/src/ui/TrainingToolbar.ts), [BotAi.ts](file:///d:/wobble-brawl/src/gameplay/BotAi.ts) và [TrainingDummy.ts](file:///d:/wobble-brawl/src/gameplay/TrainingDummy.ts) đều đã có file.
- Lần chạy gần nhất `tests/online-bot.test.ts` còn **fail 1 case**: bot không nhảy qua hố.
- [SUBMISSION_PREP.md](file:///d:/wobble-brawl/SUBMISSION_PREP.md) **đã lỗi thời**: vẫn tả chế độ PvE (Waves, Bosses, 16 Cards, Meta Shop), trong khi game giờ là PvP Duel, 12 vũ khí, 4 map.
- [CrazyManager.ts](file:///d:/wobble-brawl/src/sdk/CrazyManager.ts) đã có các hook `loadingStop`, `gameplayStart/Stop`, `happytime`, `requestAd`. **Chưa thử trong môi trường QA thật của CrazyGames.**
- Nhiều thay đổi chưa commit, gồm cả việc xoá các asset cũ (`public/assets/props/`, `vfx/`, ...).

> [!IMPORTANT]
> Tiêu chuẩn "đủ để nộp" ở đây gồm 3 thứ: (1) checklist kỹ thuật & QA của CrazyGames đạt hết, (2) **người chơi một mình vào trận trong ≤ 2 click và ≤ 10 giây**, (3) art đồng bộ, không còn chỗ nào trông "chắp vá / AI slop".

---

## Open Questions

> [!IMPORTANT]
> **Q1 – Nhân vật:** Chọn cách nâng cấp nào?
> - **(A, khuyên dùng)** Bộ sprite vẽ tay cel-shaded cho từng bộ phận ragdoll (đầu/giáp ngực/tay/chân × 2 skin P1/P2) gắn lên body Planck. Đồng bộ art với map & vũ khí.
> - (B) Giữ vẽ `Graphics` nhưng tăng chất lượng (gradient, viền, bóng). Rẻ hơn nhưng vẫn lệch tông với map.

> [!IMPORTANT]
> **Q2 – Online PvP khi ra mắt:** Để Online ở bản đầu tiên (nhãn `BETA`), hay **ẩn đi để ra mắt bằng Local 2P + VS AI**, rồi bật Online ở bản cập nhật sau? Khuyên nên ẩn: CrazyGames rất khắt khe với lỗi mạng và phòng chờ trống.

> [!IMPORTANT]
> **Q3 – Mobile:** Có hỗ trợ mobile ngay bản đầu không? CrazyGames chấm thêm điểm cho game chạy trên mobile, nhưng sẽ phải làm thêm điều khiển cảm ứng cho skill/ultimate (P5).

> [!NOTE]
> **Q4 – Ai làm:** Mình tự làm từng giai đoạn (mỗi Gate dừng lại để bạn playtest duyệt), hay mình viết prompt giao DeepSeek làm code còn mình lo asset + review?

---

## P0 — Chốt nền tảng sạch (0.5 ngày)
**Mục tiêu:** build xanh, test xanh, có mốc commit an toàn để quay lại nếu cần.

- [ ] Sửa `tests/online-bot.test.ts` (logic nhảy qua hố của `OnlineBotAi`/`BotAi` sau khi map được nới rộng).
- [ ] Chạy đủ `npm run typecheck ; npm run typecheck:worker ; npx vitest run --no-file-parallelism ; npm run build`, tất cả phải xanh.
- [ ] Rà `git status`: xác nhận các file asset cũ bị xoá (`public/assets/props/*`, `vfx/*`, `arena/arena_bg.webp`, `weapons/*.png`) không còn được code nào tham chiếu (dùng `trail grep "assets/props"` ...).
- [ ] Cập nhật [Context.md](file:///d:/wobble-brawl/Context.md) §0 và [OPENCODE_CONTEXT.md](file:///d:/wobble-brawl/OPENCODE_CONTEXT.md) theo hướng PvP (bỏ phần PvE/Wave đã lỗi thời).
- [ ] `trail build`, rồi **bạn duyệt để commit mốc** (mình không tự commit).

**Gate P0:** 0 lỗi typecheck/build, 100% test pass, có commit mốc.

---

## P1 — Chế độ chơi đơn: VS AI + Training (2–3 ngày) ⭐ quan trọng nhất
**Mục tiêu:** khoảng 85–90% người chơi CrazyGames vào game một mình, nên họ phải có trận đấu ngay.

### Luồng & menu
- [ ] [HomeHubOverlay.ts](file:///d:/wobble-brawl/src/ui/HomeHubOverlay.ts): đặt **`PLAY VS AI`** làm nút chính to nhất (primary) ở giữa màn hình; `LOCAL 2P`, `TRAINING`, `ONLINE`, `ARMORY` là nút phụ.
- [ ] **Quick Play**: bấm `PLAY VS AI` lần đầu thì vào trận luôn với 3 vũ khí starter, độ khó `NORMAL`, map ngẫu nhiên. Muốn tuỳ chỉnh thì mới vào màn Loadout.
- [ ] [LoadoutScreen.ts](file:///d:/wobble-brawl/src/ui/LoadoutScreen.ts) chế độ `vs_ai`: thêm `getBotDifficulty()`, cột bot tự chọn vũ khí và tự READY.
- [ ] Màn kết trận VS AI có `REMATCH`, `CHANGE LOADOUT`, `MAIN MENU`.

### Bot AI ([BotAi.ts](file:///d:/wobble-brawl/src/gameplay/BotAi.ts))
- [ ] 3 độ khó `EASY / NORMAL / HARD`, khác nhau về thời gian phản ứng, tần suất dùng skill/ult, có biết parry/dash hay không.
- [ ] Biết né hazard trên cả 4 map: hố gai, vực `voidBottom`, dung nham `lavaBottom` + `Lava Surge`, laser gate.
- [ ] Biết đi nhặt buff/hòm tiếp tế khi ở gần, không bị kẹt tường/góc (thêm phát hiện kẹt rồi nhảy hoặc đổi hướng).
- [ ] Mỗi tick 0 allocation.

### Training ([TrainingToolbar.ts](file:///d:/wobble-brawl/src/ui/TrainingToolbar.ts), [TrainingDummy.ts](file:///d:/wobble-brawl/src/gameplay/TrainingDummy.ts))
- [ ] Bao cát tự hồi máu sau 1.5s, tự hồi sinh khi rơi vào hazard, không bao giờ kết thúc trận.
- [ ] Đổi nhanh cả 12 vũ khí (cho thử cả vũ khí chưa unlock), đổi map, `FULL ULT`, `RESET`, Dummy `STAND / EVADE / SPAR`.
- [ ] Bộ đếm `COMBO` / `DAMAGE` tự reset sau 2.5s không đánh trúng.

### Test
- [ ] `tests/bot-ai.test.ts`: 3 độ khó × 4 map, chạy 600 step không sinh NaN, không đứng yên quá 3s, có dùng skill.
- [ ] `tests/training-mode.test.ts`: dummy tự hồi máu, không vào `matchEnded`, `FULL ULT` = 100.
- [ ] Bổ sung mock `onVsAi` / `onTraining` cho các test dùng `HomeHubCallbacks`.

**Gate P1:** từ màn hình chính vào được trận VS AI trong ≤ 2 click. Bot `NORMAL` thắng được người mới khoảng 30–50% số ván và không bao giờ đứng ngây hay tự lao xuống hố. Bạn playtest và duyệt.

---

## P2 — Combat 3 nhịp vật lý, hết khựng (2–3 ngày)
**Mục tiêu:** đánh "đã tay", nhìn là hiểu chiêu đang làm gì.

- [ ] [NEW] `src/core/SkillChoreography.ts`: state machine `windup → active → recover` với các field phẳng trên `RagdollFighter` (`skillActId`, `skillActPhase`, `skillActTimerSec`, `skillActDirX`, `skillActHitMask`). **Không thêm code vào [PhysicsWorld.ts](file:///d:/wobble-brawl/src/core/PhysicsWorld.ts)** vì file đã ở 1494/1500 dòng.
- [ ] Bỏ toàn bộ `hitStopTriggeredMs` lúc vừa cast trong `PhysicsWorld.ts` / [AdvancedWeapons.ts](file:///d:/wobble-brawl/src/core/AdvancedWeapons.ts). Hit-stop chỉ xảy ra khi đòn **chạm trúng** người hoặc sàn.
- [ ] Chuyển 12 skill sang mô hình 3 nhịp, ưu tiên theo thứ tự: `seismic_slam` (chạm đất mới nổ) → `mega_bonk` → `rocket_uppercut` → `parry_dash` → `piercing_lunge` → 7 skill còn lại.
- [ ] Ultimate lớn: telegraph rõ 0.25–0.35s, rồi chuyển động, rồi mới va chạm (`meteor_smash`, `giga_piledriver`, `chefs_wrath`, `blade_storm`, `death_spiral`, `hyper_beam`, `orbital_strike`).
- [ ] [FighterController.ts](file:///d:/wobble-brawl/src/core/FighterController.ts) `updateWeaponAim`: trong lúc skill đang diễn thì ưu tiên tư thế tay theo pha (giơ búa lên cao, thu giáo về sau).
- [ ] **Dọn VFX "AI slop"** trong [SkillVfxRenderer.ts](file:///d:/wobble-brawl/src/scenes/SkillVfxRenderer.ts) và [SkillVfxSheets.ts](file:///d:/wobble-brawl/src/scenes/SkillVfxSheets.ts): mỗi chiêu chỉ còn 1–2 lớp. Bỏ chồng `SHAPE_HEX/CONE/GYRO/VORTEX`. VFX bám theo nhân vật (`followFighterId`) và dùng `blendMode='add'` cho hiệu ứng năng lượng.
- [ ] Hướng tia lửa và mảnh vụn khi va chạm theo đúng vector văng của địch.
- [ ] `tests/skill-mechanics.test.ts`: đánh hụt thì không có hit-stop; `seismic_slam` trên không chỉ gây sát thương khi chạm đất; `mega_bonk` và `rocket_uppercut` gây sát thương trong pha active. Các test cũ như `challenger-probes 1c` vẫn phải xanh.

**Gate P2:** bạn test 6 vũ khí chính trong Training. Không khựng khi đánh hụt, mỗi chiêu đọc ra được ý đồ trong 1 lần xem, 60 FPS.

---

## P3 — Đồng bộ Art: hết lệch tông (3–4 ngày)
**Mục tiêu:** mọi thứ trên màn hình cùng một phong cách cel-shaded vẽ tay.

### Nhân vật (theo câu trả lời Q1)
- [ ] Tạo asset `public/assets/fighters/<skin>/{head,torso,arm_upper,leg}.png` cho 2 skin P1 (cyan/gold) và P2 (green/orange), nền trong suốt, có đường viền đậm, đúng tỉ lệ body Planck (`TORSO 0.75×1.0`, `HEAD r0.3`, `ARM 0.24×0.72`, `LEG 0.28×0.84`).
- [ ] [FighterRenderer.ts](file:///d:/wobble-brawl/src/scenes/FighterRenderer.ts): thay `Graphics` bằng `Sprite` cho từng bộ phận. Giữ visor đổi màu theo trạng thái (parry/stun/ult), khăn choàng bay và buff aura. Vẫn giữ zero-alloc.
- [ ] Giữ bảng màu cho người mù màu (`colorblindMode`) bằng cách tint hoặc dùng skin thay thế.

### Prop map còn lệch tông
- [ ] Vẽ lại `magma_foundry/crumble_platform.png`, `magma_foundry/saw_blade.png` (đang là bản phẳng đặt cạnh sàn thép rèn chi tiết).
- [ ] Rà và vẽ lại `sky_bridges/moving_platform.png` (1.8 KB, nghi là bản vector), `cyber_lab/teleporter_pad.png`, `cyber_lab/bumper_orb.png`, `cyber_lab/laser_gate.png` (1.4 KB).
- [ ] Đổi màu khói, bụi và hạt theo chủ đề map (khói sáng màu đang lạc quẻ ở `magma_foundry`).
- [ ] Viền tường/sàn đáy đấu trường ([ArenaScene.ts](file:///d:/wobble-brawl/src/scenes/ArenaScene.ts) `buildArenaGraphics`) dùng texture theo map thay cho khối màu phẳng `PALETTE.ARENA_BORDER`.

### Kiểm tra
- [ ] Làm contact sheet so sánh trước/sau cho từng map, chụp màn hình gameplay 4 map.

**Gate P3:** đặt 4 ảnh chụp gameplay cạnh nhau, không còn vật thể nào trông như "đồ vẽ code" nằm cạnh "đồ vẽ tay". Bạn duyệt bằng mắt.

---

## P4 — UX, HUD, Audio polish (1.5–2 ngày)
- [ ] [CombatHud.ts](file:///d:/wobble-brawl/src/ui/CombatHud.ts): thêm khung nền tối mờ (`backdrop` alpha 0.55, bo góc) sau cụm HUD P1/P2 để đọc được trên nền sáng như `sky_bridges`.
- [ ] Bỏ dòng hướng dẫn dài ở mép dưới màn hình. Thay bằng hint keycap ngắn, hiện 5s đầu trận rồi mờ dần, và chỉ hiện ở trận đầu tiên (lưu trong `SaveStorage`).
- [ ] Onboarding lần đầu: overlay 3 bước (Di chuyển, Attack, Skill/Ult) có thể bỏ qua.
- [ ] Hiệu ứng chuyển cảnh mượt: menu → loadout → trận (fade 200ms), banner `ROUND 1 / FIGHT!`.
- [ ] **4 BGM riêng cho từng map** + nhạc menu (sinh bằng `scripts/generate-audio.mjs` hoặc cập nhật script). Nhớ cập nhật danh sách trong `tests/architecture.test.ts` và [CREDITS.md](file:///d:/wobble-brawl/CREDITS.md). Tổng dung lượng audio ≤ 2.00 MB.
- [ ] SFX cho `ultimate_ready`, `ultimate_cast`, `round_start`, `ko`, rồi cân lại âm lượng toàn bộ.
- [ ] Rà [strings.ts](file:///d:/wobble-brawl/src/config/strings.ts): toàn bộ tiếng Anh, ngắn, không còn từ PvE.

**Gate P4:** người chưa từng chơi hiểu cách đánh trong ≤ 30s mà không phải đọc chữ dài. Mọi chữ trên HUD đọc được ở cả 4 map.

---

## P5 — CrazyGames SDK, hiệu năng, thiết bị (1.5–2 ngày)
### SDK v3 ([CrazyManager.ts](file:///d:/wobble-brawl/src/sdk/CrazyManager.ts))
- [ ] `loadingStart/Stop` gọi đúng lúc preload asset.
- [ ] `gameplayStart` khi vào trận, `gameplayStop` khi pause, kết trận hoặc về menu.
- [ ] `happytime()` khi thắng trận hoặc ra một Ultimate KO.
- [ ] Midgame ad giữa các trận (không chèn giữa round). **Tắt tiếng hoàn toàn và pause** trong lúc ad chạy, bật lại sau khi ad xong.
- [ ] Rewarded ad để unlock vũ khí trong Armory. Có xử lý khi bị adblock hoặc ad lỗi (không treo UI).
- [ ] Lưu tiến độ unlock bằng `SDK.data`, fallback về `localStorage` khi không có SDK.
- [ ] Không có link ra ngoài, không nhắc tên platform khác.
- [ ] Theo Q2: ẩn hoặc gắn nhãn Online.

### Hiệu năng & kích thước
- [ ] Đo FPS bằng Playwright ở 3 mức (máy thường / CPU throttle 4x / mobile emulation): mục tiêu ≥ 58 / ≥ 50 / ≥ 45 FPS ở map nặng nhất (`magma_foundry` lúc có `Lava Surge` + Ultimate).
- [ ] Xem lại ngân sách `dist/`. Bundle JS hiện ~1.0 MB nên cân nhắc tách chunk. Nén PNG lớn (sprite map đang 87–148 KB mỗi file) sang WebP.
- [ ] Thời gian load lần đầu ≤ 5s trên 4G giả lập.
- [ ] Theo Q3, nếu làm mobile: thêm nút cảm ứng `SKILL` / `ULT` / `SWAP` trong [touch.ts](file:///d:/wobble-brawl/src/ui/touch.ts) / `CombatHud`, xoay ngang, test ở 844×390.

### Trình duyệt
- [ ] Chrome, Edge, Firefox, Safari (nếu có máy). Tiêu chí: 0 console error, chơi được khi bật audio trễ (sau click đầu tiên).

**Gate P5:** chạy đúng các bước trong QA tool của CrazyGames, không lỗi SDK. FPS và thời gian load đạt mục tiêu.

---

## P6 — Playtest thật & nộp bài (2–3 ngày)
- [ ] Playtest 5–8 người ngoài (dùng `?playtest=1`, theo [playtests/](file:///d:/wobble-brawl/playtests) script cũ đã sửa cho PvP).
  - [ ] Đo: thời gian tới lần bấm phím đầu tiên, thời lượng ván đầu, tỉ lệ chơi tiếp ván 2, vũ khí bị phàn nàn quá mạnh/quá yếu.
  - [ ] Gate: ≥ 60% muốn chơi thêm, ≥ 70% chơi ván 2, không có bug nào chặn được cuộc chơi.
- [ ] Cân bằng lại 12 vũ khí theo dữ liệu (cập nhật [BALANCE.md](file:///d:/wobble-brawl/BALANCE.md)).
- [ ] Viết lại toàn bộ [SUBMISSION_PREP.md](file:///d:/wobble-brawl/SUBMISSION_PREP.md) theo hướng PvP: tiêu đề, tagline, mô tả, tag (`ragdoll`, `physics`, `2-player`, `fighting`, `pvp`, `bot`), phần controls cho 1P/2P.
- [ ] Ảnh bìa 3 kích thước (`scripts/make-covers.mjs`), 3–5 ảnh chụp màn hình mới (4 map + loadout), video gameplay 15–20s.
- [ ] Đóng gói `dist.zip`, xác nhận dùng đường dẫn tương đối `./`, test bằng `npm run preview` và trong QA tool của CrazyGames.
- [ ] Cập nhật `CREDITS.md`, `BUILD_LOG.md`, tick xong [Lộ trình.md](file:///d:/wobble-brawl/Lộ%20trình.md).
- [ ] Bạn duyệt lần cuối, commit, rồi nộp.

**Gate P6 = SẴN SÀNG NỘP.**

---

## Ước lượng tổng
| Giai đoạn | Thời gian | Phụ thuộc |
|---|---|---|
| P0 | 0.5 ngày | — |
| P1 | 2–3 ngày | P0 |
| P2 | 2–3 ngày | P0 (làm song song được với P1) |
| P3 | 3–4 ngày | Q1 |
| P4 | 1.5–2 ngày | P3 |
| P5 | 1.5–2 ngày | Q2, Q3 |
| P6 | 2–3 ngày | Toàn bộ |
| **Tổng** | **khoảng 13–18 ngày làm việc** | |

## Verification Plan (áp dụng cho mọi Gate)
### Automated Tests
```powershell
npm run typecheck ; npm run typecheck:worker ; npx vitest run --no-file-parallelism ; npm run build
```
Kèm theo: mọi file `src/**/*.ts` ≤ 1500 dòng, audio ≤ 2.00 MB, 0 allocation trong hot loop (theo các test hiện có trong `challenger-probes`).

### Manual Verification
- `npm run preview -- --port 4173` và kiểm tra theo kịch bản của từng Gate, 0 console/page error.
- Tại mỗi Gate, **bạn playtest và nói "go chốt P<n>"** thì mình mới cập nhật docs và chuyển giai đoạn. Mình không tự `git commit` / `git push`.
