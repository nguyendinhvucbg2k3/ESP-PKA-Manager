# Báo cáo Kiểm thử Toàn diện Hệ thống — ESP-PKA-Manager

**Ngày kiểm thử:** 2026-12-24  
**Trạng thái:** Production-Ready (33/33 Automated Tests PASS + Full Browser E2E Verified)

## 1. Kết quả Biên dịch
- **Frontend (`npm run build`)**: 0 lỗi TypeScript, 0 cảnh báo chunk >500 kB (`index` ~439 kB).
- **Backend Rust (`cargo build --no-default-features --bin pec-server`)**: 0 lỗi, 0 cảnh báo.

## 2. Kiểm thử Tự động Full-Stack & Rule Engine (33 / 33 PASS)
- **Core, Auth, RBAC & Realtime (9/9 PASS)**: Health, Seeded State, Wrong Password, Brute-force 5-attempt lockout, Unauthenticated `401`, Leader RBAC `403`, Admin Login (`PEC_ADMIN_2026`), Recovery Reset, WebSocket `/ws` realtime broadcast.
- **3 Bộ môn & Công cụ Trọng tài (10/10 PASS)**: AoV Swiss + Global Ban-Pick persistence + Referee Incident Logger (`POST /api/incidents`), Swiss next-round, AoV `RR_TO_SE`, VALORANT `TRIPLE_ELIM` + `mapScores` + `winnerId`, VALORANT Map Veto BO3, TFT Checkmate 20 edge-case (`R3: 24đ -> check=true, champ=false -> R4: 32đ -> champ=true`), CSV Anti-Fraud, QR HMAC Signature verification, Deposits/Disputes/Backup.
- **Team/TFT CRUD, Conflict Sync, Latency & Stage 2 Playoffs (9/9 PASS)**:
  - Team CRUD (`POST/PUT/DELETE /api/teams`) + Leader `403` RBAC.
  - TFT Player CRUD (`POST/PUT/DELETE /api/tft/players`) + auto lobby rebuild.
  - Conflict Resolution (`SYNC_EXACT`): AoV `32→16` (4 bảng × 4 đội), VALORANT `16→8 + Veto BO5`, TFT `8p (1 Lobby)` & `16p (2 Lobby)`.
  - API Latency Benchmark: trung bình **11ms** (non-blocking SQLite write via `spawn_blocking`).
  - **Dual-Stage Playoffs (8-team DE)**: giữ nguyên 100% trận Vòng bảng, tự động đẩy đội thắng UB / rơi LB, và `DELETE /api/bracket/playoffs` đặt lại sạch mà không mất Vòng bảng.
  - **AoV 4-team ĐTDV Page Playoff (`PAGE_DE`)**: định tuyến chính xác UB Final thắng → GF(A), thua → LB Final(A).
  - **TFT Vòng loại (16p) → Chung kết Top 8 Checkmate 20đ**: reset điểm về 0 & tạo 1 Lobby Chung kết duy nhất.
- **Pure Rule Engine Unit Tests (5/5 PASS)**: AoV Swiss Dynamic BO, Swiss Buchholz, ĐTDV Bounty Hunter Leg 1 & 2, Riot TFT 6-step Tie-breaker, VCT Recursive Subgroup Tie-breaker.

## 3. Kiểm thử Trực tiếp trên Trình duyệt (Browser E2E) & Các bản vá Resilience
- Xác minh hiển thị & không tràn ngang trên toàn bộ 13 tab, 3 bộ môn và màn hình `/led` 16:9 (`1280×720` & `1920×1080`).
- **4 cải tiến độ bền đã vá ngay sau Browser E2E**:
  1. `src/api.ts`: Tự động chọn chế độ `LOCAL` khi truy cập trực tiếp qua trình duyệt ở `http://<lan-ip>:8080`, bỏ qua màn hình đánh thức Cloud Render.
  2. `src/App.tsx`: Thêm `TacticalErrorBoundary` bọc `<Suspense>` (key theo `activeTab`) chống màn hình trắng khi mạng hội trường chập chờn.
  3. `src/components/AdvancePlayoffsModal.tsx` & `src/components/TftLobbyView.tsx`: Hiển thị rõ thông báo lỗi API/quyền truy cập trong modal thay vì im lặng.
  4. `src/components/AdvancePlayoffsModal.tsx`: Rút gọn nhãn `<select>` thể thức Playoffs tránh cắt chữ và bổ sung `role="dialog" aria-modal="true"`.
