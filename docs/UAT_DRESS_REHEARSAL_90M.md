# Kịch bản Diễn tập Thực chiến (UAT Dress Rehearsal 90 phút) & Quy tắc Code Freeze 48h

Tài liệu triển khai thực tế dành cho Ban Tổ Chức **Phenikaa Esports Club (PEC)** trước mỗi giải đấu quy mô 16–64 đội (tổ chức tối thiểu **3 ngày trước giờ khai mạc** với đầy đủ Trọng tài, Producer và Tổ Phát sóng OBS/LED).

---

## 1. Lịch trình Diễn tập 90 Phút (Mock Tournament 32 Đội)

### Phút 00–20 · Nạp dữ liệu, Check-in & Chia nhánh Trực tiếp
- [ ] Khởi tạo 32 đội giả lập (bao gồm tên dài 30 ký tự tiếng Việt có dấu nặng & `[TAG]`, và giả lập 2 đội bỏ cuộc phút chót để kiểm tra suất Bye/thay thế).
- [ ] Dùng 2 điện thoại trọng tài quét QR `/checkin` bằng Wi-Fi hội trường và 4G.
- [ ] Kích hoạt chia nhánh trực tiếp & kiểm tra Bảng/Nhánh hiển thị trên `/led` (16:9) và `/obs/bracket` (`1920×1080`).

### Phút 20–55 · Bão Nhập Điểm Đồng Thời (Concurrency Spike)
- [ ] Huy động toàn bộ trọng tài dùng điện thoại cá nhân (màn hình `360px–390px`) đồng loạt nhập tỉ số cho **16 trận Vòng 1 trong 3 phút**.
- [ ] Kiểm tra thao tác 1 tay: nút `+`/`-` (`44×44px`) và nút **Chốt tỉ số** không bị bàn phím ảo che khuất.
- [ ] Xác minh mỗi trận bấm đúp ("double-click") chỉ cộng điểm đúng **1 lần** (`idempotencyKey`), không trùng điểm.

### Phút 55–75 · Gây Sự Cố Chủ Động (Chaos & Rollback Drill)
- [ ] **Rollback hợp lệ:** Trọng tài cố tình nhập sai 1 trận Tứ kết (`2-1` thay vì `1-2`) khi Bán kết chưa đấu → sửa lại `1-2` → kiểm tra slot Bán kết tự đổi sang đội đúng và Audit Log lưu đủ 2 bản.
- [ ] **Rollback bị khóa:** Chuyển Bán kết sang `LIVE` → thử sửa lại Tứ kết → xác minh hệ thống chặn (`409 DOWNSTREAM_LOCKED`) và cảnh báo BTC.
- [ ] **Xử lý W.O / DQ:** Dùng nút **W.O / DQ** trong modal chấm điểm cho 1 trận bỏ cuộc → xác minh có hộp thoại xác nhận và tự động chốt `winTarget - 0`.
- [ ] **Mất mạng giữa chừng:** Bật Chế độ Máy bay trên 1 điện thoại trọng tài ngay trước khi bấm Lưu → xác minh badge **`Chờ đồng bộ (1)`** hiện lên → tắt Chế độ Máy bay sau 30 giây → xác minh kết quả tự đồng bộ lên OBS trong **< 1 giây** mà không mất dữ liệu.
- [ ] **Kiểm tra IDOR:** Đăng nhập tài khoản `Leader` phân công Bảng A → thử sửa trận Bảng B → xác minh server chặn `403`.

### Phút 75–90 · Chốt Lỗi, Đo Quota & Ký Duyệt Go / No-Go
- [ ] Kiểm tra trạng thái Turso Cloud (`Đã lưu ✓`), tải file sao lưu JSON (`/api/backup/export-json`) và thử nạp lại trên máy dự phòng.
- [ ] Kiểm tra toàn bộ 5 tiêu chí **Go / No-Go** bên dưới.

---

## 2. Quy tắc Đóng băng Mã nguồn (Code Freeze 48h) & Phương án Dự phòng 5 Phút
1. **Code Freeze 48 giờ trước giờ khai mạc:** Tuyệt đối không thêm tính năng mới hay đổi cấu trúc UI. Chỉ vá lỗi chặn vận hành (`P0/P1`) kèm chạy xanh GitHub Actions `PEC Esports 4-Tier QA Pipeline`.
2. **Chế độ dự phòng 2 lớp:**
   - **Lớp 1 (LAN Offline 0ms):** Nếu Internet hội trường sập hoàn toàn, bật ngay nút **`Dùng LAN Offline (0ms)`** trên Desktop App để chạy máy chủ Rust cục bộ trên Wi-Fi nội bộ.
   - **Lớp 2 (Bảng tính Google Sheets / Excel dự phòng):** Nạp sẵn file [BACKUP_TOURNAMENT_FALLBACK_32.csv](BACKUP_TOURNAMENT_FALLBACK_32.csv) vào Google Sheets để chuyển đổi vận hành thủ công trong vòng **5 phút** nếu xảy ra sự cố điện/máy chủ diện rộng.

---

## 3. Bảng Tiêu chí Ký duyệt Go / No-Go

| Hạng mục nghiệm thu | Chỉ số đạt chuẩn (Go Criteria) | Mức độ | Trạng thái |
| :--- | :--- | :---: | :---: |
| **Đúng đắn nhánh đấu** | 100% Tier 1 Unit Test (chia nhánh lẻ 19/27/30 đội, Bye, Tie-breaker, BO1/3/5/7) xanh; 0 lỗi sai cặp đấu | **Blocker (P0)** | ✅ ĐẠT |
| **Hàng rào phân quyền** | 100% Tier 2 Security chặn Guest (`401`), IDOR Leader khác bảng (`403`), Rate Limit (`429`), Rollback lock (`409`) | **Blocker (P0)** | ✅ ĐẠT |
| **Độ trễ & Tỷ lệ lỗi** | API p95 `< 300ms`, đồng bộ OBS `< 1,0s`, tỷ lệ lỗi `< 0,1%` ở tải 500 VU | **Blocker (P0)** | ✅ ĐẠT |
| **Độ bền mạng & Backup** | Offline Queue tự đồng bộ khi có mạng; Xuất/nhập Backup JSON hoạt động thật | **Quan trọng (P1)** | ✅ ĐẠT |
| **Mobile & OBS 1080p** | Chạm trọng tài `≥44×44px` ở `360px`; OBS `1920×1080` trong suốt chịu được tên đội 30+ ký tự tiếng Việt có dấu | **Quan trọng (P1)** | ✅ ĐẠT |
