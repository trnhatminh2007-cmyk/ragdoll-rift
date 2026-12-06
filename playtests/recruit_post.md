# Recruit post — copy/paste (Week 7 Playtest 1)

Thay `[LINK]` bằng link demo (Netlify Drop / itch.io) **kèm `?play=1p&playtest=1&label=T1`**. Không cần giải thích luật trong post.

Ví dụ: `https://your-demo.netlify.app/?play=1p&playtest=1&label=T1` (đổi `label` cho từng tester).

---

## Tiếng Việt (Facebook group / Discord VN)

**Nhờ test 10–15 phút, game brawler 2D (miễn phí, không cần cài)**

Mình đang làm **Ragdoll Rift** — game đấu võ 2D kiểu ragdoll, chơi trên trình duyệt, có cả mobile. Mình cần người chơi thử để xem game có dễ hiểu và có muốn chơi lại không.

- Chơi 10–15 phút, **không cần đọc hướng dẫn trước**, cứ mở lên chơi tự nhiên.
- Desktop: WASD di chuyển, Space nhảy, chuột để ngắm + click chém, phím R chơi lại.
- Mobile: xoay ngang (landscape), joystick bên trái, nút **ATTACK** + **JUMP** cố định bên phải.
- Link: `[LINK]`
- Chơi xong, bấm nút **Playtest log** ở góc phải dưới → **Copy**, rồi gửi kèm 3 câu trả lời: **Bạn có muốn chơi lại không? (Có / Chắc / Không)** · **Điều gì làm bạn bực nhất?** · **Điều gì bạn thích nhất?**

Ai chơi xong, comment hoặc inbox giúp mình text log + 3 câu trả lời là được. Cảm ơn rất nhiều 🙏

---

## English (r/playmygame, r/WebGames, r/incremental_games, Discord)

**[Playtest] Ragdoll Rift — a 2D ragdoll brawler in the browser (10–15 min)**

I'm building a physics brawler where you fling a ragdoll fighter around an arena. I need fresh eyes to see if it's understandable and fun.

- Play 10–15 minutes. **Please don't read a guide first** — just open it and play.
- Desktop: WASD move, Space jump, mouse to aim + click to swing, R to retry.
- Mobile: rotate to landscape, left joystick, fixed **ATTACK** + **JUMP** buttons on the right.
- Link: `[LINK]`
- After playing, click **Playtest log** (bottom right) → **Copy**, and send that text with 3 quick questions: **Would you play it again? (Yes / Maybe / No)** · **What frustrated you most?** · **What did you like most?**

No signup, no download. A comment with the log + your 3 answers is all I need. Thanks!

---

## Cách host demo (không cần account trước)

1. `npm run build` → thư mục `dist/` (đã có sẵn `playtests/ragdoll-rift-demo.zip`).
2. Netlify: mở <https://app.netlify.com/drop> → kéo `dist/` (hoặc file zip) vào → nhận link `*.netlify.app`.
3. itch.io (dùng cho tester mobile, có nút fullscreen): tạo project → Kind of project = **HTML** → upload `ragdoll-rift-demo.zip` → tick "This file will be played in the browser" → Visibility = **Draft/Unlisted**.

Lưu ý: build dùng `base: './'` nên chạy được ở mọi static host, kể cả subpath.
