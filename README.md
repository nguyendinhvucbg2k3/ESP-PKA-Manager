<div align="center">
  <img src="public/pec-logo.png" alt="PEC Esports Ops Logo" width="116" />
  <h1>PHENIKAA ESPORTS CLUB (PEC) — ESPORTS OPS STUDIO</h1>
  <p><strong>Hệ thống Quản lý, Điều hành &amp; Trình chiếu Giải đấu Esports Toàn diện (Hybrid Cloud 24/7 + LAN Offline 0ms)</strong></p>
  <p>
    <code>Rust (Axum + Tauri v2)</code> · <code>React 19 + TypeScript</code> · <code>SQLite + Turso Cloud</code> · <code>WebSocket Realtime (&lt;15ms)</code> · <code>0 lỗi P0</code>
  </p>
  <p>
    <a href="#2-giao-diện-thực-tế-screenshots">Ảnh chụp Giao diện</a> •
    <a href="#3-kiến-trúc-hệ-thống-hybrid-cloud--lan-offline">Kiến trúc</a> •
    <a href="#4-tính-năng-cốt-lõi--hệ-thống-3-bộ-môn">Tính năng</a> •
    <a href="#5-bảo-mật-p0-toàn-vẹn-nhánh-đấu--độ-bền-mạng">Bảo mật P0</a> •
    <a href="#6-trình-chiếu-obs-studio--màn-hình-led-169">OBS &amp; LED</a> •
    <a href="#7-chuỗi-kiểm-thử-qa-4-tầng--diễn-tập-uat">QA 4 Tầng</a> •
    <a href="#8-cài-đặt-phát-triển--triển-khai">Cài đặt &amp; Deploy</a>
  </p>
</div>

---

## 1. Tổng quan Dự án

**PEC Esports Ops Studio** (`ESP-PKA-Manager`) là nền tảng vận hành giải đấu Esports đầu-cuối (End-to-End) được thiết kế chuyên biệt cho **Phenikaa Esports Club (PEC)**, phục vụ mượt mà từ giải CLB sinh viên 8–32 đội đến quy mô bán chuyên 64 đội.

Hệ thống kết hợp **Giao diện Cozy Dual-Mode** (Sáng Kem dễ thương thoáng mắt ban ngày ↔ Tối Pastel dịu mắt trong hội trường tối, kèm linh vật *Bé Mèo Tai Nghe PEC*) cho Ban Tổ Chức, đồng thời khóa cứng **nền tối Esports tương phản cao** cho toàn bộ nguồn phát **OBS Studio & Màn hình LED sân khấu 16:9**.

### Điểm nổi bật cốt lõi
- **Vận hành kép Hybrid Cloud 24/7 + LAN Offline 0ms:** Đồng bộ liên tục qua **Render Cloud + Turso libSQL Cloud** để BTC truy cập mọi lúc bằng trình duyệt/điện thoại; tự động chuyển **LAN Offline (`127.0.0.1:8080` + SQLite nhúng)** trong 1 cú click nếu hội trường mất Internet hoàn toàn.
- **3 Bộ môn Chuyên sâu chuẩn Luật 2025–2026:** **Liên Quân Mobile** (Swiss 3W/3L BO3/BO5 động, Global Ban-Pick, ĐTDV Bounty Hunter, RR → SE/DE/Page Playoff), **VALORANT** (VCT Map Veto BO1/BO3/BO5, Map Round Scores, VCT Recursive Subgroup Tie-breaker, Triple Elim 3 mạng), và **Đấu Trường Chân Lý — TFT** (Riot 8→1, 6-step Tie-breaker, Snake/Swiss Reseed, Checkmate 20đ).
- **Chuyển giai đoạn 2 Tầng (Vòng bảng → Playoffs):** Giữ nguyên 100% kết quả & BXH Vòng bảng, tự động xếp hạt giống chéo (hoặc hoán đổi tay), khởi tạo nhánh Top 4 / Top 8 (SE, DE, ĐTDV Page Playoff) tức thì không giật lag.
- **Custom UI & Brand Studio (Đồng bộ Realtime):** Tùy biến bộ màu (7 Preset Esports/Pastel + Color Picker), tải lên Logo & Wallpaper tự nén, khẩu hiệu nhà tài trợ, độ đục thẻ OBS & 4 phong cách nền LED 16:9 — đồng bộ tức thì tới mọi máy BTC và màn hình phát sóng.
- **Khóa chặt 6 Lớp Bảo mật & Toàn vẹn P0:** Server-side BO1/3/5/7 Validation, W.O/DQ, Idempotency Key chống bấm đúp, Optimistic Locking (`version`) chống ghi đè mù, Rollback an toàn khóa trận vòng sau, Leader Group IDOR Guard, Sliding-Window Rate Limiter, và hàng đợi **Offline Pending Queue** chống mất điểm khi rớt 4G.

---

## 2. Giao diện Thực tế (Screenshots)

### Trải nghiệm Điều hành BTC — Cozy Dual-Mode (Sáng Kem ↔ Tối Pastel)

| Đăng nhập Sáng Kem & Linh vật PEC | Tổng quan Cozy Bento Dashboard |
| :---: | :---: |
| ![Login Cozy Light](docs/screenshots/01_login.png) | ![Overview Bento Light](docs/screenshots/02_overview_bracket.png) |

| Sơ đồ Nhánh Playoffs (DE / SE / Page Playoff) | Custom UI Studio & Chế độ Tối Pastel (60FPS) |
| :---: | :---: |
| ![Playoffs Bracket SVG](docs/screenshots/03_playoffs_bracket.png) | ![Theme Studio Pastel Dark](docs/screenshots/04_theme_studio_dark.png) |

### Chuyên biệt 3 Bộ môn & Check-in Hội trường

| VALORANT Map Veto Studio (VCT BO3/BO5) | TFT Multi-Lobby 8 người & Checkmate 20đ |
| :---: | :---: |
| ![VALORANT Map Veto](docs/screenshots/05_valorant_veto.png) | ![TFT Lobby Checkmate](docs/screenshots/06_tft_lobby.png) |

| Cổng Quét QR Check-in 1-Form (Wi-Fi / 4G + IP) |
| :---: |
| ![QR Check-in Portal](docs/screenshots/07_qr_checkin.png) |

### Trình chiếu Sân khấu & Livestream (Tự động Khóa nền tối Esports 1080p)

| Màn hình LED Hội trường 16:9 Realtime (`/led`) | OBS Browser Source Trong suốt (`/obs/bracket`) |
| :---: | :---: |
| ![Stage LED 16:9](docs/screenshots/08_stage_led.png) | ![OBS Transparent Overlay](docs/screenshots/09_obs_overlay.png) |

---

## 3. Kiến trúc Hệ thống (Hybrid Cloud + LAN Offline)

```mermaid
flowchart LR
    subgraph Clients["Thiết bị Vận hành & Trình chiếu"]
        A["Desktop App (Tauri v2 / WebView2)\nCozy Dual-Mode + 60FPS Mode"]
        B["Điện thoại Trọng tài & Leader\nChạm >=44px + Offline Queue"]
        C["OBS Studio & Màn hình LED 16:9\nAuto Dark Broadcast Mode"]
    end

    subgraph Backend["Rust Axum Server (Cloud Render / LAN :8080)"]
        D["Auth & RBAC Middleware\nAdmin / Producer / Leader IDOR"]
        E["Rate Limiter + Score Engine\nBO Validation · Idempotency · Rollback"]
        F["WebSocket Broadcast Hub\nĐộ trễ đồng bộ ~11ms"]
    end

    subgraph Storage["Lưu trữ Bền vững 2 Lớp"]
        G["Embedded SQLite (pec_ops.db)\nNon-blocking spawn_blocking + Auto Backup"]
        H["Turso libSQL Cloud\nĐồng bộ 24/7 đa thiết bị"]
    end

    A <-->|HTTPS / WSS| D
    B <-->|4G / Wi-Fi LAN| D
    C <-->|WebSocket Live| F
    D --> E --> F
    E --> G
    E --> H
```

---

## 4. Tính năng Cốt lõi & Hệ thống 3 Bộ môn

### 15 Phân hệ Điều hành Hoàn chỉnh
1. **Tổng quan Giải đấu (`overview`):** Checklist khởi động nhanh 4 bước, Hero Bento kèm Mascot & lời chào theo khung giờ, 4 thẻ KPI live và bảng/nhánh trực tiếp.
2. **Thiết lập Giải đấu (`tournament-setup`):** Chọn 1-Click Official Presets 2026 (AIC/APL, ĐTDV Đông, Giải Sinh viên PEC, Tactician's Crown, TPC, VCT Kickoff Triple Elim, VCT Stage, VALORANT Champions).
3. **Quản lý Đội tuyển / Kỳ thủ (`team-manager`):** CRUD đầy đủ đội hình 5+2 / kỳ thủ TFT, cảnh báo & tự đồng bộ xung đột quy mô (`SYNC_EXACT` / `ADOPT_ACTUAL`).
4. **Google Form · Import · Bốc thăm (`setup-draw`):** Google Form Factory, nạp CSV/Google Sheet tự quét trùng MSSV/UID/Riot ID, Quay số Bốc thăm thông minh chống đụng cùng Khoa.
5. **Nhánh đấu & Bảng đấu (`bracket`):** Chuyển đổi tức thì **Giai đoạn 1 (Vòng Bảng / Swiss)** ↔ **Giai đoạn 2 (Playoffs)**; modal chấm điểm hỗ trợ Global Ban-Pick, Round từng Map, Nhật ký Trọng tài (`Tac Timeout`, `Tech Pause`, `Chronobreak`, `Remake`), xử thắng **W.O / DQ** và Engine chia nhánh lẻ (19, 27, 30 đội) tự cấp suất **Bye** cho hạt giống cao nhất.
6. **VALORANT Map Veto (`valorant-veto`):** Cấm/chọn 7 map chuẩn VCT (BO1/BO3/BO5) + chọn phe Attack/Defense đồng bộ sang `/obs/veto`.
7. **TFT Lobby 8 người & Checkmate (`tft-lobby`):** Nhập hạng `1 → 8` chống trùng, tự cộng điểm `8→1`, Snake/Swiss Reseed sau mỗi 2 ván, chốt Top 8 Chung kết Checkmate 20đ.
8. **Sơ đồ Chỗ ngồi (`seating`):** Quản lý bàn thi đấu Hội trường 1 & Hội trường 2 theo trạng thái (`EMPTY` / `ASSIGNED` / `READY` / `PLAYING` / `ISSUE`).
9. **Đội tuyển · QR Check-in · IP (`teams-qr`):** Sinh thẻ QR ký số HMAC/SHA-256, quét `< 3 giây/đội`, đối chiếu IP Hội trường vs 4G Leader vs IP Lạ.
10. **Khiếu nại & Sự cố (`disputes`):** Tiếp nhận và xử lý tranh chấp kèm lịch sử người giải quyết.
11. **Xử phạt & Quyết toán Cọc (`deposits`):** Áp dụng khung phạt điều lệ hoặc phạt thủ công, theo dõi hoàn cọc & xuất CSV quyết toán.
12. **Đầu công việc 5 Giai đoạn (`tasks`):** Quản trị tiến độ BTC từ *Pre-Event* đến *Post-Event*.
13. **IP Hội trường · 4G · OBS/LED (`network-obs`):** Ghim IP WAN/LAN, bật Cloudflare Quick Tunnel 0đ, điều khiển slide LED & Ticker khẩn cấp.
14. **Giao diện Custom & Thương hiệu (`theme-studio`):** 7 Preset Esports/Pastel, Color Picker, upload nén Logo (`256×256`) & Wallpaper (`1280×720`), tùy biến riêng OBS/LED, gạt Sáng Kem ↔ Tối Pastel & bật **Chế độ Hiệu năng cao 60FPS** (tắt blur/glow cục bộ trên WebView2).
15. **Phân quyền 3 Cấp & Khôi phục (`admin-rbac`):** Quản lý tài khoản `ADMIN` → `PRODUCER` → `LEADER`, xử lý báo quên mật khẩu realtime, sao lưu & phục hồi JSON Snapshot, Nhật ký Kiểm toán (`AuditLog`).

---

## 5. Bảo mật P0, Toàn vẹn Nhánh đấu & Độ bền Mạng

Toàn bộ các rủi ro chí mạng trong vận hành giải đấu Esports đã được khóa chặt ở tầng máy chủ Rust ([server.rs](src-tauri/src/server.rs), [importer.rs](src-tauri/src/importer.rs)) và phía client ([api.ts](src/api.ts)):

| Cơ chế bảo vệ | Chi tiết kỹ thuật | Mã phản hồi / Kết quả |
| :--- | :--- | :--- |
| **Chặn tỷ số vô lý (BO1/3/5/7)** | `validate_match_score` kiểm tra giới hạn thắng (`winTarget`) và tổng ván, chặn tỷ số hòa/lố ván (`2-2`, `3-0` trong BO3) trừ khi chọn **W.O / DQ**. | `400 INVALID_SCORE` |
| **Chống Double-Click (Idempotency)** | Mỗi lần gửi điểm đính kèm `idempotencyKey`; server đối chiếu `last_idempotency_key` để chặn ghi trùng và cộng lặp điểm. | `200 { idempotent: true }` |
| **Chống Ghi đè Mù (Optimistic Lock)** | So sánh `expectedVersion` với `match.version`; nếu 2 trọng tài mở cùng 1 trận, người lưu sau nhận cảnh báo xung đột. | `409 VERSION_CONFLICT` |
| **Hoàn tác An toàn (Safe Rollback)** | Khi sửa đội thắng vòng trước: tự đổi slot vòng sau & tính lại toàn bộ `wins/losses/points` từ đầu (`recompute_team_stats_from_matches`); khóa cứng nếu vòng sau đã `LIVE`/`COMPLETED`. | `409 DOWNSTREAM_LOCKED` |
| **Chống IDOR Trọng tài khác bảng** | `AuthContext` xác thực phía server khóa chặt tài khoản `LEADER` chỉ được chấm điểm các bảng trong `assignedGroups`. | `403 GROUP_IDOR_DENIED` |
| **Chống Spam (Rate Limiting)** | Sliding-window 60 giây trên `/api/checkin/confirm`, `/api/auth/forgot` và `/api/matches/{id}/score`. | `429 RATE_LIMITED` |
| **Chống Mất điểm khi Mất mạng** | **Offline Pending Queue** (`localStorage` + `idempotencyKey`) tự lưu tạm khi mất Wi-Fi/4G và tự đồng bộ ngay khi kết nối lại. | Badge `Chờ đồng bộ (N)` |
| **Chia nhánh lẻ chuẩn Hạt giống** | `build_seeded_elim_with_byes` hỗ trợ 19, 27, 30 đội trong khung 32: cấp đúng suất **Bye** cho Seed `1..B`, 0 cặp Bye gặp Bye, tự đẩy R2. | 100% Unit Test PASS |

---

## 6. Trình chiếu OBS Studio & Màn hình LED 16:9

Tất cả các đường dẫn dưới đây tự động khóa chế độ **Broadcast Dark (`data-broadcast-mode="true"`)** bất kể máy BTC đang dùng giao diện Sáng Kem, đồng bộ WebSocket không cần F5 và tự cắt ellipsis đẹp với tên đội dài 30+ ký tự tiếng Việt:

| Đường dẫn | Độ phân giải chuẩn | Mục đích sử dụng |
| :--- | :---: | :--- |
| `/obs/bracket` | `1920×1080` (Nền trong suốt) | OBS Browser Source — Sơ đồ Cây Nhánh đấu (Upper / Lower / Playoffs) |
| `/obs/standings` | `1920×1080` (Nền trong suốt) | OBS Browser Source — Bảng Xếp Hạng Vòng bảng / Swiss |
| `/obs/scoreboard` | `1920×1080` (Nền trong suốt) | OBS Browser Source — Thanh tỉ số In-game Live (Blue/Red · VALORANT Rounds · TFT Top 4) |
| `/obs/next` | `1920×1080` (Nền trong suốt) | OBS Browser Source — Màn hình chờ Trận đấu tiếp theo |
| `/obs/veto` | `1920×1080` (Nền trong suốt) | OBS Browser Source — Bảng Cấm/Chọn Bản đồ VALORANT Live |
| `/obs/tft` | `1920×1080` (Nền trong suốt) | OBS Browser Source — Bảng điểm TFT 8→1 & Checkmate 20đ |
| `/led` | `1920×1080` (Fullscreen 16:9) | Màn hình LED Hội trường + Đồng hồ Live + Thanh chạy chữ Ticker khẩn |
| `/live-draw` | `1920×1080` (Fullscreen 16:9) | Màn hình Quay số Bốc thăm chia bảng trực tiếp trên sân khấu |
| `/checkin` | Mobile `360px–430px` | Cổng Quét QR Check-in 1-Form trên điện thoại Leader (Wi-Fi / 4G) |

---

## 7. Chuỗi Kiểm thử QA 4 Tầng & Diễn tập UAT

Hệ thống tích hợp sẵn chuỗi kiểm thử tự động **4 tầng** theo chuẩn *End-to-End Esports QA Blueprint* (đạt **🟢 GO — 0 lỗi P0**):

| Tầng | Lệnh chạy | Phạm vi kiểm chứng | Kết quả thực đo |
| :--- | :--- | :--- | :--- |
| **Tầng 1 · Unit & Static** | `npm run test:tier1` | Chia nhánh lẻ 19/27/30 đội + Bye, BO1/3/5/7, Rule Engine 3 bộ môn, Offline Queue, Quét XSS/Secrets/Hooks | **8/8 PASS** |
| **Tầng 2 · Security & API** | `npm run test:tier2` | Guest `401`, Leader IDOR `403`, BO Invalid `400`, 5× Double-Click Idempotency, Optimistic Lock `409`, Rollback + Lock `409`, W.O, Rate Limit `429`, Backup RBAC | **11/11 PASS** |
| **Tầng 3 · E2E & Realtime** | Browser 2-Tab Live | Đồng bộ Trọng tài → `/obs/scoreboard` không F5, OBS `1920×1080` tên 34 ký tự, Mobile `360px` nút `≥44×44px`, Chaos F5 | **Sync `11 ms`** (`< 1,0s`) · `0` console error |
| **Tầng 4 · Load & Spike** | `npm run test:tier4` | Bão ghi 19–20 trọng tài đồng thời + Bão đọc **500 VU** khán giả Chung kết | Write `p95 = 40–56ms` · Read `p95 = 93–142ms` · **`0.000%` lỗi** |

### Tài liệu Vận hành & Dự phòng kèm theo
- 📊 **[docs/QA_REPORT.md](docs/QA_REPORT.md)** — Báo cáo kết quả kiểm thử tổng hợp.
- 🎬 **[docs/UAT_DRESS_REHEARSAL_90M.md](docs/UAT_DRESS_REHEARSAL_90M.md)** — Kịch bản Diễn tập thực chiến 90 phút, Quy tắc Code Freeze 48h & Bảng ký duyệt Go/No-Go.
- 📋 **[docs/BACKUP_TOURNAMENT_FALLBACK_32.csv](docs/BACKUP_TOURNAMENT_FALLBACK_32.csv)** — Bảng tính dự phòng 32 đội chuyển đổi khẩn cấp trong 5 phút nếu hạ tầng đám mây gặp sự cố diện rộng.
- 📖 **[docs/SO_TAY_HUONG_DAN_PEC.html](docs/SO_TAY_HUONG_DAN_PEC.html)** — Sổ tay hướng dẫn BTC (mở trình duyệt, bấm `Ctrl + P` để in PDF).
- ⚙️ **[docs/ci-qa-pipeline.yml](docs/ci-qa-pipeline.yml)** — Template GitHub Actions CI/CD (dán vào `.github/workflows/qa-pipeline.yml` để tự động chạy Frontend Build + Rust `cargo test` + Live Rust `pec-server` Tier 2 & Tier 4 ở mọi PR/Push).

---

## 8. Cài đặt, Phát triển & Triển khai

### A. Dành cho Ban Tổ Chức (Windows Desktop App)
1. **Bản cài đặt chuẩn:** Chạy `release/PEC_Esports_Ops_3.1.0_x64-setup.exe` (đối chiếu mã băm trong `release/SHA256SUMS.txt`; gỡ cài đặt bất kỳ lúc nào trong *Windows Settings → Apps*).
2. **Bản Portable:** Mở trực tiếp `release/portable/PEC_Esports_Ops.exe`.
3. **Mở cổng Firewall LAN (khi chạy Offline tại hội trường):** Nhấp chuột phải vào `allow-firewall-lan.ps1` → **Run with PowerShell as Administrator** (1 lần duy nhất để mở cổng `TCP 8080` mạng Private/LAN).

### B. Dành cho Lập trình viên (Local Dev & Test)
```powershell
# Yêu cầu: Node.js 20+ (và Rust MSVC toolchain nếu build binary Desktop/Server)
npm install

# 1. Chạy giao diện Dev (Vite :5173)
npm run dev

# 2. Biên dịch Frontend Production (TypeScript + Vite)
npm run build

# 3. Chạy bộ kiểm thử tự động Tầng 1, Tầng 2 & Tầng 4
npm run test:tier1
npm run test:tier2
npm run test:tier4

# 4. Chạy Rust Unit Test & Đóng gói Desktop Windows (.exe)
cargo test --manifest-path src-tauri/Cargo.toml --no-default-features
npx tauri build --bundles nsis
```

### C. Triển khai Cloud 24/7 (Render + Turso libSQL)
Dự án đã cấu hình sẵn `Dockerfile` và `render.yaml`. Khi push lên nhánh `main`, Render sẽ tự động biên dịch Frontend + Rust `pec-server` và kết nối tới CSDL vĩnh viễn thông qua các biến môi trường `TURSO_DATABASE_URL` và `TURSO_AUTH_TOKEN`.

---

<div align="center">
  <sub>Được phát triển &amp; bảo trì bởi <strong>Phenikaa Esports Club (PEC)</strong> · Sẵn sàng chinh chiến mọi mùa giải 2026 ✨</sub>
</div>
