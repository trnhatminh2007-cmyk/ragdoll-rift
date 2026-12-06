# AI Tester Prompts — Week 7 Regression + Week 8 Features

> Dùng 2 prompt dưới đây để chạy QA tự động/bán tự động. Cả hai đều **không tính là Gate data chính thức** (Context.md §10.4–10.5): chỉ dùng để bắt blocker trước khi tuyển người thật.

---

## Prompt 1 — Playwright AI agent (desktop + mobile emulation)

```text
Bạn là một QA tester tự động, đồng thời nhập vai người chơi lần đầu. Nhiệm vụ: test build Ragdoll Rift vừa xong Week 7 (Playtest 1 fixes) và Week 8 (Meta Shop + Accessibility + HUD/Jump/Smoke fixes).

MÔI TRƯỜNG
- Ưu tiên bản local: chạy `npm run build` rồi `npm run preview -- --port 4173 --strictPort` (nếu chưa chạy) và mở:
  http://localhost:4173/?play=1p&playtest=1&label=AI_W8
- Nếu không có local, dùng link public: [DÁN LINK PUBLIC]/?play=1p&playtest=1&label=AI_W8
- Desktop viewport 1280×800. Mobile viewport 390×844, DPR 1.5, touch, dùng thêm `?touch=1`.
- Không đọc source code, không đọc Context.md/Lộ trình.md trước khi test (phải test như người mù luật). Không sửa file, không commit.

QUY TẮC GHI NHẬN
- Bật theo dõi console/page errors. Ghi lại MỌI error/warning kèm URL + thời điểm.
- Chụp screenshot cho từng mốc: frame đầu, Wave 1, lúc nhảy bệ, lúc chém trúng, HUD sau khi mất máu, gameover overlay, shop, settings, mobile.
- Không bịa số liệu. Nếu không làm được bước nào, ghi "BLOCKED: lý do".
- Thời gian tối đa 25 phút.

PHẦN A — WEEK 7 REGRESSION (ưu tiên blocker)
A1. Mở game, đo First Input Latency (từ lúc trang load xong đến lần di chuyển/nhảy đầu tiên). Ghi số giây.
A2. Chơi Wave 1–2 tự nhiên, không đọc hướng dẫn. Ghi nhận: có hiểu điều khiển trong 10s đầu không, Wave 1 mất bao lâu, có bị kẹt quái/lơ lửng không.
A3. Kiểm tra 3s spawn grace: HP có tụt ngay giây đầu không.
A4. Kiểm tra nút "Playtest log" hiện từ frame đầu; mở/đóng bằng F9; bấm Copy được.
A5. Chơi tới khi chết hoặc hết Wave 2. Ghi Wave cao nhất, có bỏ ở Wave 1–2 không.
A6. Mobile: mở `?touch=1` ở 390×844. Kiểm tra:
   - Portrait: overlay "Rotate Your Device" hiện và chặn chơi.
   - Landscape: joystick trái + nút ATTACK/JUMP cố định bên phải hoạt động.
   - Đánh bằng ATTACK có tự aim quái gần nhất không.
A7. Desktop 2P: mở `?play=versus` và `?play=coop`, xác nhận P2 dùng phím mũi tên + Enter, không crash.

PHẦN B — WEEK 8 FEATURES
B1. HUD: xác nhận Gold hiển thị và tăng sau khi hạ quái; thanh máu quái chỉ hiện khi quái mất máu; player nháy mờ khi trúng đòn (i-frame).
B2. B5 Jump: từ mặt sàn, nhảy lên bệ trái và bệ phải. Ghi rõ: lên được / đụng bụng bệ / rơi xuống. Thử cả nhảy từ khoảng trống gần tường trái (x≈4) và từ giữa sàn.
B3. B7 Smoke: chém liên tục vào quái. Đánh giá khói có che nhân vật/điểm trúng không (1–10, 10 = không che).
B4. Damage: chém nhẹ và chém mạnh cùng một vũ khí; ghi dải sát thương. Kỳ vọng không còn nhảy 5–45 quá khó hiểu.
B5. Shop: chết/về gameover → mở Shop (nút Shop hoặc phím B). Kiểm tra:
   - Đủ 4 stats (Max HP, Swing Force, Stun Resist, Gold Gain), mỗi stat 5 level, giá tăng dần.
   - Mua 1 nâng cấp khi đủ vàng; xác nhận HP/knockback/stun resist thay đổi ở run sau.
   - Đủ 6 vũ khí; 3 starter miễn phí; thử "Try" một vũ khí khoá (dev grant ngay) và vào run xem có dùng được đúng 1 run không.
   - Reload trang: vàng + stat + vũ khí đã mua còn nguyên.
B6. Settings: mở bằng phím O hoặc nút Settings. Kiểm tra:
   - 3 colorblind mode (default/deuteranopia/tritanopia) đổi màu player/quái.
   - Slider SFX và BGM riêng; mute tổng hoạt động.
   - Remap phím desktop: đổi A/D/W/R; thử gán B, O, 1–6 (phải bị từ chối); thử trùng phím (phải báo/không nhận).
B7. Onboarding: hint hiện ~6s ở đầu run, không che HUD, tự ẩn.
B8. Reload giữa chừng: settings + meta vẫn còn; run mới bắt đầu sạch (vàng run reset, trial đã tiêu).

BÁO CÁO (Markdown)
1. Build/link + thời gian test + viewport.
2. Bảng Week 7: A1–A7 — Pass/Fail + bằng chứng (screenshot/log).
3. Bảng Week 8: B1–B8 — Pass/Fail + bằng chứng.
4. Console/page errors: text đầy đủ.
5. Top 3 blocker (nếu có) + mức độ P0/P1/P2.
6. Đánh giá 1–10: điều khiển, combat, VFX, HUD/UI, mobile, độ muốn chơi lại.
7. Kết luận: "PASS tạm để test người thật" hoặc "FAIL — lý do". Không gọi là Gate PASS.
```

---

## Prompt 2 — Gemini Web (Agent mode, KHÔNG Playwright, dùng link public)

```text
Bạn hãy nhập vai một người chơi lần đầu, hoàn toàn chưa biết gì về game. Bạn đang test bản public của Ragdoll Rift sau khi team vừa làm xong Week 7 (fix playtest) và Week 8 (Meta Shop + Accessibility + HUD/Jump/Smoke).

LINK
[DÁN LINK PUBLIC]/?play=1p&playtest=1&label=GEMINI

CÁCH CHƠI
- Chỉ dùng trình duyệt/agent có sẵn. KHÔNG dùng Playwright, KHÔNG mở DevTools, KHÔNG chạy script, KHÔNG đọc source code hay tài liệu của repo.
- 60 giây đầu: không đọc hướng dẫn, cứ nhìn màn hình và tự đoán điều khiển. Ghi lại bạn đoán đúng/sai gì.
- Chơi 10–15 phút như người thật. Ưu tiên trải nghiệm tự nhiên, không cố phá game.
- Desktop trước, sau đó mobile: xoay ngang (landscape), dùng joystick trái + nút ATTACK/JUMP bên phải nếu có.
- Nếu mobile/thiết bị không chơi được, ghi rõ "không test được mobile" thay vì bịa.

NHỮNG VIỆC CẦN THỬ
1. Di chuyển, nhảy, chém. Nhận xét 5 giây đầu có hiểu luật không.
2. Nhảy lên bệ trái và bệ phải. Ghi rõ lên được hay đụng bụng bệ.
3. Chém quái: xem sát thương, khói có che nhân vật/điểm trúng không, thanh máu quái có hiện không.
4. Nhìn HUD: Gold có rõ không, player có nháy khi trúng đòn không.
5. Chơi tới khi chết (hoặc hết Wave 2). Mở Shop ở màn gameover:
   - Xem 4 nâng cấp và 6 vũ khí.
   - Mua thử 1 nâng cấp hoặc thử 1 vũ khí khoá nếu đủ vàng.
6. Mở Settings (phím O hoặc nút Settings):
   - Đổi colorblind mode, kéo SFX/BGM, bật mute.
   - Nếu desktop, thử đổi phím.
7. Chơi lại run thứ 2 để xem nâng cấp/vũ khí có áp dụng không.
8. Reload trang một lần, xem vàng/settings còn không.

KẾT THÚC
- Bấm nút "Playtest log" → Copy toàn bộ log.
- Trả lời 3 câu:
  a) Bạn có muốn chơi lại không? (Có / Chắc / Không)
  b) Điều gì làm bạn bực nhất?
  c) Điều gì bạn thích nhất?
- Nộp báo cáo ngắn gọn:
  - First Input Latency (giây, tự ước lượng).
  - Wave cao nhất, có bỏ ở Wave 1–2 không.
  - Log đã copy (dán nguyên văn).
  - 3 lỗi/khó chịu lớn nhất, kèm màn hình nếu chụp được.
  - Chấm 1–10: điều khiển, combat, VFX, UI, mobile, muốn chơi lại.
  - Nói rõ đây là test tham khảo, không phải Gate PASS chính thức.
```
