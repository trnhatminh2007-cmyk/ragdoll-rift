# BUILD LOG

| Date | Build Size (MB) | FPS Dev | FPS 4x | FPS iOS | Notes |
|---|---|---|---|---|---|
| 2026-12-04 | 0.83 | 60.1 | 60.0 | N/A | Week 1 baseline (`vite build`: 872,713 B; Chromium 158.0.8127.89 10s rAF: Dev 60.12 FPS / 4x Throttle 60.01 FPS, Mobile 390x844 touch 59.9 FPS; 0 console/page errors; `vitest`: 26/26 pass) |
| 2026-12-04 | 0.84 | 60.06 | 60.06 | 60.06 (emulated) | Week 2 Gate (`vite build`: 878,257 B / 0.8376 MB; `?stress=10` 10 ragdolls = 67 bodies continuous collisions over 10.5s rAF in Chrome 158.0.8127.89: Tier 1 Dev 60.06 FPS [max 16.9ms], Tier 2 4x CPU Throttle 60.06 FPS [max 16.9ms, 0 frames >50ms], Tier 3 iOS Safari Mobile 390x844 DPR 1.5 emulation 60.06 FPS [max 17.0ms]; Chrome + Edge 158.0.4370.45 Desktop & Mobile verified, 0 console/page errors; `vitest`: 33/33 pass incl. 36,000-step 10-min sim) |
