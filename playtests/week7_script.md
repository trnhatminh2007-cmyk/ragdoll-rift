# Week 7 — Playtest 1 script (15 phút / tester)

Mục tiêu: đo **core loop** (chơi 1P rogue), không phải QA tính năng.
Facilitator: 1 người. Ghi chép: 1 người (hoặc quay màn hình + ghi tay).

## Trước khi bắt đầu

- [ ] Build demo: `npm run build` → `npm run preview -- --port 4173` (hoặc `npm run dev`)
- [ ] Mở link có sẵn `?play=1p&playtest=1&label=T1` (đổi `label` theo từng tester)
- [ ] Mở sẵn tab trình duyệt, zoom 100%, tắt extension quảng cáo
- [ ] Chuẩn bị đồng hồ bấm giây + file `week7_feedback.md`
- [ ] Mobile: mở trên máy thật, bật âm lượng, xoay ngang (landscape)
- [ ] KHÔNG giải thích luật, KHÔNG cầm tay chỉ việc

## Chế độ tự đo (không cần ngồi kèm)

Link `?playtest=1` bật **log cục bộ**: First Input Latency, wave cao nhất, thời lượng từng wave, số lần chết, FPS đều được ghi tự động.

- Nút **Playtest log** hiện ở góc phải dưới **ngay từ frame đầu** (không cần chết) và vẫn còn sau khi chết.
- Bấm nút → **Copy** → dán text vào `week7_feedback.md` (mục 2) cùng 3 câu trả lời.
- Facilitator có thể bấm **F9** bất cứ lúc nào để mở/đóng panel, hoặc gõ `__PLAYTEST__.text()` trong console.
- Log cũng nằm trong `localStorage['ragdoll.playtest.sessions.v1']` (20 session gần nhất) nếu tester quên copy.

## Timeline

| Thời gian | Việc làm | Ghi chú |
|---|---|---|
| 0:00–1:00 | Chào, đưa máy, nói "bạn cứ chơi tự nhiên, mình chỉ quan sát" | Bắt đầu bấm giờ khi màn hình game hiện ra |
| 1:00–1:05 | Không hướng dẫn gì thêm | Ghi **First Input Latency**: từ lúc game hiện → lần bấm/chạm đầu tiên |
| 1:05–8:00 | Free play 1P | Ghi wave đạt được, chỗ bối rối, bug, biểu cảm |
| 8:00–10:00 | Nếu có 2 người: bật Versus/Co-op 5 phút | Ghi conflict phím / camera |
| 10:00–13:00 | Hỏi đáp (verbatim, không gợi ý) | 3 câu bên dưới |
| 13:00–15:00 | Cảm ơn, ghi chú thiết bị + bug | Không tranh luận, không giải thích thiết kế |

## Câu hỏi sau session (ghi nguyên văn)

1. **"Bạn có muốn chơi lại không?"** → Yes / Maybe / No
2. **"Điều gì làm bạn bực nhất?"** → verbatim
3. **"Điều gì bạn thích nhất?"** → verbatim (dùng cho praise points)

Câu hỏi phụ (chỉ khi tester thoải mái):
- "Bạn có hiểu vì sao mình chết không?"
- "Nếu được sửa 1 thứ, bạn sửa gì?"

## Quy tắc quan sát

- Ghi **hành vi**, không diễn giải: "bấm loạn 4 phím", "đứng im 6 giây nhìn màn hình".
- Ghi thời điểm + wave khi tester bỏ máy / chán / hỏi "còn gì nữa không?".
- Bug: chụp màn hình ngay, ghi device + wave + hành động trước đó.
- Không nhắc "dùng phím A/D", "bấm chuột để chém" trong 60 giây đầu.

## Sau mỗi session

- [ ] Điền 1 dòng vào bảng tổng hợp trong `week7_feedback.md`
- [ ] Copy bug vào mục Bugs kèm screenshot
- [ ] Đánh dấu tester đã trả lời đủ 3 câu
