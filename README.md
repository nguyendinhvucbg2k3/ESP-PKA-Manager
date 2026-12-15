<div align="center">
  <img src="public/pec-logo.png" alt="PEC Esports Ops Icon" width="112" />
  <h1>PHENIKAA ESPORTS CLUB (PEC) — ESPORTS OPS</h1>
  <p><strong>Phần mềm Máy tính Quản lý &amp; Vận hành Giải đấu Esports Sinh viên viết bằng Rust (Tauri v2 + Embedded SQLite + Axum LAN/4G)</strong></p>
  <p>
    <code>0đ Chi phí Server</code> · <code>Offline 100%</code> · <code>Liên Quân Mobile</code> · <code>VALORANT</code> · <code>Đấu Trường Chân Lý (TFT)</code> · <code>OBS &amp; LED Realtime</code>
  </p>
</div>

---

## 1. Giới thiệu & Điểm nổi bật

**PEC Esports Ops** là nền tảng phần mềm máy tính (Windows `.exe`, dung lượng cài đặt chỉ ~7 MB) được thiết kế chuyên biệt cho Ban Tổ Chức **Phenikaa Esports Club (PEC)** vận hành trọn vẹn các giải đấu Esports sinh viên từ khâu thu đơn đến lúc trao giải:

* **Lõi 100% Rust (`Tauri v2` + `SQLite nhúng` + `Axum WebSocket`):** Toàn bộ dữ liệu nằm gọn trong 1 file `pec_ops.db`, tự sao lưu (Auto-Backup) mỗi 5 phút, **không tốn chi phí thuê server**, chạy mượt kể cả khi hội trường mất Internet.
* **Hỗ trợ 3 Bộ môn Chuyên sâu (Chuyển đổi 1-Click):**
  * **Liên Quân Mobile:** Đội hình 5+2, Sơ đồ Cây Nhánh đấu SVG (Nhánh Thắng / Nhánh Thua), tự động nối dây đẩy đội thắng & đội thua.
  * **VALORANT:** Đội hình 5+2, **Công cụ Cấm/Chọn Bản đồ (Map Veto BO1/BO3/BO5 + Chọn phe Attack/Defense)** đồng bộ trực tiếp lên OBS (`/obs/veto`), kiểm tra định dạng Riot ID (`Name#TAG`).
  * **Đấu Trường Chân Lý (TFT):** Chuẩn Riot Esports — **Chia Lobby 8 tuyển thủ**, nhập hạng `1 → 8` tự cộng điểm (`8-7-6-5-4-3-2-1`), tự **Xếp lại Lobby (Reseed Snake Draft)** sau mỗi ván & bật/tắt **Luật Checkmate (20 điểm)** cho Chung kết (`/obs/tft`).
* **Google Form Factory (Tự động tạo Form 1-Click):** Tự sinh Google Form chuẩn cột (không thu MSSV, ô Khoa tự nhập không bắt buộc) kèm Google Sheet CSV liên kết và tự quét trùng UID/Riot ID.
* **Quét QR Check-in 1-Form (< 3 giây/đội) + Kiểm tra Địa chỉ IP tại Nơi Thi đấu:** Mã QR có chữ ký SHA-256 chống giả mạo, hỗ trợ cả **Wi-Fi LAN** lẫn **4G HTTPS** (qua Cloudflare Quick Tunnel 0đ), tự gắn nhãn 🟢 *IP Hội trường* / 🟡 *4G Leader* / 🔴 *IP Lạ*.
* **Bảo mật & Phân quyền Tinh gọn 3 Cấp (`Admin` → `Producer` → `Leader`):** Mật khẩu băm **SHA-256 + Salt**, tự động ghi nhớ phiên đăng nhập, chống dò mật khẩu sau 5 lần sai, và cơ chế **Quên mật khẩu → Báo cáo trực tiếp System Admin (Realtime)**.

---

## 2. Ảnh chụp Kiểm thử Thực tế (QA Screenshots)

| Đăng nhập Bảo mật SHA-256 | Tổng quan & Nhánh đấu Cây SVG |
| :---: | :---: |
| ![Login](docs/screenshots/01_login.png) | ![Overview](docs/screenshots/02_overview_bracket.png) |

| VALORANT Map Veto Studio | TFT Lobby 8 người & Checkmate |
| :---: | :---: |
| ![Valorant Veto](docs/screenshots/03_valorant_veto.png) | ![TFT Lobby](docs/screenshots/04_tft_lobby.png) |

| Kiểm tra IP Hội trường, 4G & OBS | Quét QR Check-in 1-Form (Kiểm tra IP) |
| :---: | :---: |
| ![Venue IP & OBS](docs/screenshots/05_network_ip_obs.png) | ![QR Check-in](docs/screenshots/06_qr_checkin.png) |

| Màn hình LED Hội trường 16:9 (Realtime) |
| :---: |
| ![Stage LED](docs/screenshots/07_stage_led.png) |

---

## 3. Cài đặt, Gỡ cài đặt & Cấu hình Tường lửa (Windows)

### Cách 1: Cài đặt hoàn chỉnh (Có Cài đặt & Có Gỡ cài đặt chuẩn Windows)
1. Tải và chạy file `release/PEC_Esports_Ops_3.0.0_x64-setup.exe`.
2. Nếu Windows SmartScreen hiện thông báo *"Windows protected your PC"* (do app nội bộ CLB chưa mua chứng chỉ ký số thương mại): đối chiếu mã băm trong `release/SHA256SUMS.txt` → bấm **More info → Run anyway**.
3. **Gỡ cài đặt bất kỳ lúc nào:** Mở *Windows Settings → Apps → Installed apps* (hoặc *Control Panel → Programs and Features*) → tìm **PEC Esports Ops** → bấm **Uninstall**.

### Cách 2: Chạy bản Portable (Không cần cài đặt)
Mở trực tiếp `release/portable/PEC_Esports_Ops.exe` (giữ thư mục `dist/` nằm cùng thư mục với file `.exe`).

### Cấu hình Windows Firewall để máy OBS, LED & Điện thoại kết nối qua Wi-Fi/LAN
Bấm chuột phải vào `allow-firewall-lan.ps1` → **Run with PowerShell as Administrator** (1 lần duy nhất) để mở chính thống cổng `TCP 8080` cho mạng nội bộ `Private/LAN`.

---

## 4. Sổ tay Hướng dẫn Người mới

<p align="center">
  <a href="https://html-preview.github.io/?url=https://raw.githubusercontent.com/nguyendinhvucbg2k3/ESP-PKA-Manager/main/docs/SO_TAY_HUONG_DAN_PEC.html">
    <strong>Xem trước Sổ tay Hướng dẫn trực tuyến</strong>
  </a>
</p>

Mở trực tiếp file **[docs/SO_TAY_HUONG_DAN_PEC.html](docs/SO_TAY_HUONG_DAN_PEC.html)** bằng trình duyệt (có thể bấm `Ctrl + P` → *Save as PDF* để in phát cho Ban Tổ Chức!).

---

## 5. Đường dẫn Trình chiếu OBS Studio & Màn hình LED
Khi mở phần mềm, máy tính của bạn tự mở máy chủ nội bộ tại `http://<IP-LAN>:8080`:

| Đường dẫn | Mục đích sử dụng |
|---|---|
| `/checkin` | Cổng Quét QR Check-in 1-Form trên điện thoại Leader (Wi-Fi / 4G) |
| `/obs/bracket` | OBS Browser Source — Sơ đồ Cây Nhánh đấu nền trong suốt |
| `/obs/scoreboard` | OBS Browser Source — Thanh tỉ số In-game Live |
| `/obs/next` | OBS Browser Source — Bảng giới thiệu trận đấu tiếp theo |
| `/obs/veto` | OBS Browser Source — Bảng Cấm/Chọn Bản đồ VALORANT Live |
| `/obs/tft` | OBS Browser Source — Bảng Xếp Hạng TFT (8→1 & Checkmate 20đ) |
| `/led` | Màn hình LED Hội trường 16:9 Fullscreen + Ticker thông báo khẩn |
| `/live-draw` | Màn hình Quay số Bốc thăm chia bảng trực tiếp |

---

## 6. Build từ Mã nguồn (Cho Developer)
```powershell
# Yêu cầu: Node.js 20+, Rust (MSVC toolchain), Visual Studio Build Tools
npm install
npm run build
npx tauri build --bundles nsis
```
