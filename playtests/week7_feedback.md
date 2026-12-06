# Week 7 — Playtest 1 Feedback Log

> Điền trong/sau mỗi session. Số liệu cuối tuần dùng cho Gate Decision (Context.md §10.3–10.5).
> Build tested: `____________` (commit `____________`, `____ kB`)
> Ngày chạy: `____/12/2026` · Facilitator: `____________`

## 1. Tester roster

| ID | Tên/nhãn | Thiết bị | Input | Quen game? | Ghi chú |
|---|---|---|---|---|---|
| T1 |  |  | Desktop / Android / iOS |  |  |
| T2 |  |  |  |  |  |
| T3 |  |  |  |  |  |
| T4 |  |  |  |  |  |
| T5 |  |  |  |  |  |
| T6 |  |  |  |  |  |
| T7 |  |  |  |  |  |
| T8 |  |  |  |  |  |

Mục tiêu: 4 desktop + 2–4 mobile, không phải bạn thân.

> Nếu không tuyển đủ 6–8: chạy **mini-playtest 3–4 người** (Context.md §10.5 cho phép khi FAIL), ghi rõ "mini-playtest, n=__" ở mục 3 và chỉ dùng kết quả để quyết định có iterate hay không — chưa đủ tin cậy để PASS gate chính thức.

## 2. Kết quả từng session

> Cột "Auto log" dán nguyên text từ nút **Playtest log** (`?playtest=1`). Nếu tester quên copy, mở cùng máy và chạy `__PLAYTEST__.text()` (hoặc đọc `localStorage['ragdoll.playtest.sessions.v1']`).

| ID | First Input Latency (s) | Wave cao nhất | Bỏ ở Wave 1–2? | Wave lúc bỏ | Muốn chơi lại? (Yes/Maybe/No) | Điều bực nhất (verbatim) | Bug | Auto log |
|---|---|---|---|---|---|---|---|---|
| T1 |  |  | Y / N |  |  |  |  |  |
| T2 |  |  | Y / N |  |  |  |  |  |
| T3 |  |  | Y / N |  |  |  |  |  |
| T4 |  |  | Y / N |  |  |  |  |  |
| T5 |  |  | Y / N |  |  |  |  |  |
| T6 |  |  | Y / N |  |  |  |  |  |
| T7 |  |  | Y / N |  |  |  |  |  |
| T8 |  |  | Y / N |  |  |  |  |  |

## 3. Tổng hợp metrics (Gate)

| Metric | Công thức | Kết quả | Ngưỡng | Đạt? |
|---|---|---|---|---|
| Số tester |  |  | 6–8 |  |
| % "Yes" muốn chơi lại | Yes / tổng |  | `≥ 50%` |  |
| Wave 1–2 dropout | bỏ ở wave ≤ 2 / tổng |  | `< 45%` |  |
| First Input Latency | trung vị |  | `≤ 5s` |  |
| Wave đạt được (median) |  |  | `≥ 4` |  |

**Gate Decision:** `PASS / FAIL` — ngày `____/12/2026`

## 4. Top 3 complaints (verbatim, gộp theo chủ đề)

1. 
2. 
3. 

## 5. Top 3 praise points

1. 
2. 
3. 

## 6. Bugs / quan sát đáng chú ý

| # | Mô tả | Thiết bị | Wave | Ảnh | Mức độ |
|---|---|---|---|---|---|
| 1 |  |  |  |  |  |
| 2 |  |  |  |  |  |
| 3 |  |  |  |  |  |

## 7. Ghi chú hành vi (không diễn giải)

- 

## 8. Fix plan cho Week 8 (nếu FAIL hoặc có complaint lớn)

| Ưu tiên | Vấn đề | Hướng sửa | Ước lượng |
|---|---|---|---|
| P0 |  |  |  |
| P1 |  |  |  |
| P2 |  |  |  |

## 9. Feature requests → BACKLOG.md

- [ ] Đã chuyển các yêu cầu tính năng mới sang `BACKLOG.md` (không implement ngay).

## 10. AI smoke tests — KHÔNG tính vào Gate

> Hai phiên AI chạy cùng build dev ngày 05/12. Chỉ dùng để bắt blocker trước khi tuyển người thật; **không** đưa vào % Yes / dropout / latency của Gate.

### 10.1 AI_T1 — desktop `1280×937`

- Log: latency `0.02s`, max wave `3`, deaths `1`, restarts `1`, playtime `2m33s`, avg FPS `59.9`, W1 `4s` / W2 `66s`.
- Verdict: **Maybe** (5s đầu 6/10, điều khiển 5.5/10, combat 5/10, VFX 6/10, UI desktop 7/10).
- Bug: quái đứng lên vai + tay cầm vũ khí kẹt khi dồn góc; không có grace lúc spawn; sát thương 5–45 theo tốc độ vuốt; giáo yếu ở cự ly gần; platform chặn đánh lên.

### 10.2 AI_T1_MOB — mobile `390×844`, touch

- Verdict: **No**. Mobile gần như không chơi được.
- Arena bị letterbox còn `~208 px` cao (`390/30 × 16`), nhân vật ~20 px; hai dải đen lớn trên/dưới.
- Không có nút đánh/nhảy cố định: hiện tại vuốt lên ở joystick trái = nhảy, chạm/vuốt nửa phải = ngắm + chém. Test viên không tự đoán ra.
- Hint phím Desktop hiện ở frame đầu; nhân vật sát mép phải bị cắt.
- **Soft-lock**: quái lơ lửng/kẹt platform không chạm tới → Wave 1 kéo `231s`, `dropout_wave_1_2 = YES`.
- Draft Modal: tiêu đề `CHOOSE AN UPGRADE` đè lên `Weapon: ...`; phím `3` không chọn được card (click được).

### 10.3 Mâu thuẫn giữa 2 phiên (bản thân nó là finding)

| Điểm | AI_T1 | AI_T1_MOB | Đọc ra |
|---|---|---|---|
| Wave 1 | 4s | 231s | Cùng build, khác RNG: có trận soft-lock vì quái kẹt platform |
| Hammer | 45 dmg | quẹt nhẹ 9 dmg | Sát thương phụ thuộc tốc độ vuốt quá mạnh → khó hiểu |
| Hiểu luật cơ bản | 5–10s | 45–60s | Hướng dẫn/telegraph chưa đủ rõ |

### 10.4 Blocker trước khi tuyển tester người thật

| # | Blocker | Bằng chứng | Hướng xử lý | Tuần |
|---|---|---|---|---|
| B1 | Soft-lock quái kẹt/lơ lửng | W1 231s | **Đã vá:** anti-stall 20s + platform-drop commit + stuck-hop (áp dụng cả boss); có test `week7-ai-stuck` | Week 7 hotfix |
| B2 | Mobile portrait không chơi được | arena 208 px | **Đã vá:** overlay "Rotate Your Device" (chỉ hiện trên touch + portrait), chặn chơi | Week 7 hotfix |
| B3 | Mobile không có nút đánh/nhảy rõ ràng | test viên bỏ cuộc | **Đã vá:** nút ATTACK + JUMP cố định (84 px) góc phải dưới; ATTACK tự aim quái gần nhất; có `?touch=1` để QA trên desktop | Week 7 hotfix |
| B4 | Draft phím `3` + nền mờ đè chữ | không chọn được | **Đã vá:** nhận `Digit3`/`Numpad3`; backdrop alpha 0.78 → 0.92 | Week 7 hotfix |
| B5 | Jump không lên platform | W chỉ nhích chân | **Đã vá Week 8:** spawn dời vào khoảng trống + `PLAYER_JUMP_IMPULSE` 84 → 88; test mount bệ trái/phải pass | Week 8 |
| B6 | Kinh tế/HUD mù (Gold/XP, HP quái, i-frame) | review | **Đã vá Week 8:** gold HUD, thanh máu quái khi mất máu, nháy alpha i-frame rõ hơn (0.4), onboarding 6s | Week 8 |
| B7 | Hammer 45 dmg + khói che va chạm | review | **Đã vá Week 8:** cap speed damage +25% trong `WeaponSystem.ts`; smoke giảm còn 1–2 puff, alpha 0.38, đời ngắn hơn | Week 8 |
| B8 | Nút Playtest log không hiện khi đang chơi | AI_T2 tới Wave 5 vẫn không thấy | **Đã vá:** hiện từ frame đầu (`noteReady`); F9 mở/đóng panel | Week 7 hotfix |
| B9 | Mất HP ngay giây đầu | 100 → 98 | **Đã vá:** spawn grace 3s đầu mỗi run | Week 7 hotfix |
| B10 | HUD vũ khí trễ 1 nhịp | `[2]` → `[3]` | **Đã vá:** cập nhật pill ngay frame đổi vũ khí | Week 7 hotfix |
| B11 | Nhặt táo không phản hồi rõ | HP đứng 75, không text | **Đã vá:** popup `+25 HP` (lâu hơn 0.25s) | Week 7 hotfix |

### 10.5 AI review #3 — `AI_T2` (không tính Gate)

- Desktop chơi tới **Wave 5 Boss (Large Golem)**, FPS 60; Draft/Reroll/upgrade hoạt động.
- Xác nhận lại: quái + boss còn kẹt bệ trái; không copy được log giữa trận; mất HP ngay giây đầu; HUD vũ khí trễ; táo nhặt không rõ.
- Mobile/console/audio chưa kiểm được trong môi trường AI đó (không phải lỗi build).
- Đã vá B1 (mở rộng), B8, B9, B10, B11. **Onboarding 5s + hook** vẫn để Week 8 (B6) — không thêm code Week 8 trong tuần này.

## 11. Week 7 close-out — Gate deviation (ghi nhận, không phải PASS)

- **Không chạy được Playtest 1 với 6–8 người thật** trong tuần 7. Không có roster, không có % "Yes" / dropout / latency thật.
- Toàn bộ số liệu ở mục 10 là **AI smoke test / AI review**, chỉ dùng để bắt blocker; **không** đủ điều kiện tính là Gate data (Context.md §10.4–10.5).
- Quyết định: đóng tuần 7 ở trạng thái **deviation**, chuyển sang Week 8 để làm meta shop + accessibility + fix B5–B7; Playtest 1 Gate vẫn **chưa đạt (unproven)** và phải chạy lại với người thật trước khi coi Phase 4 là xong.
- Việc cần làm bù: tuyển tester, chạy đúng SOP §10, điền mục 1–7, rồi cập nhật lại mục 3 và Gate Decision.

