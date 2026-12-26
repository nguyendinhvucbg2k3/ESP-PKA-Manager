# Báo cáo Kiểm thử 4 Tầng (End-to-End QA Blueprint) & Duyệt Go / No-Go — ESP-PKA-Manager

**Ngày kiểm thử:** 2026-12-26  
**Kết luận:** 🟢 **GO (0 lỗi P0 · Đạt 100% Go Criteria)**

## 1. Chuỗi Kiểm thử Tự động 4 Tầng
- **Frontend Build (`npm run build`)**: `0` lỗi TypeScript, `0` lỗi Vite, `index` ~460 kB.
- **Tầng 1 — Unit & Bracket Engine (`npm run test:tier1` · 8/8 PASS)**: Chia nhánh lẻ 19/27/30 đội trong khung 32 (cấp Bye chuẩn Seed 1–B, 0 Bye-vs-Bye, tự đẩy R2), kiểm tra BO1/3/5/7 + W.O/DQ, AoV Swiss Dynamic BO & Buchholz & Bounty Hunter, Riot TFT 6-step Tie-breaker, VALORANT VCT Subgroup Tie-breaker, Offline Queue deduplication, Static Security & Rust P0 markers.
- **Tầng 2 — Security, IDOR, Rollback, Idempotency & Rate Limit (`npm run test:tier2` · 11/11 PASS)**: Guest `401`, Leader Group IDOR `403`, BO invalid `400`, 5× burst double-click chỉ cộng điểm đúng 1 lần, Optimistic Locking `409 VERSION_CONFLICT`, Safe Rollback + Audit Log + khóa vòng sau `409 DOWNSTREAM_LOCKED`, Parallel 50ms advancement, W.O outcome, Rate Limit `429`, Admin/Leader Backup RBAC.
- **Tầng 3 — 2-Tab Browser Realtime Sync & Chaos E2E (PASS)**:
  - **2-Tab Realtime Sync (`/obs/scoreboard` 1920×1080 ↔ `/` Trọng tài, không F5):** **`11 ms`** (SLA `< 1,000 ms`).
  - **OBS 1080p Long Vietnamese Name (34 ký tự `"Đội Tuyển Điện Tử ĐH Phenikaa [VN]"`):** cắt ellipsis gọn, `0` tràn khung, `data-broadcast-mode="true"`.
  - **Chaos F5 Reload:** tự khôi phục phiên Admin, bảo toàn tỷ số & nhánh đẩy.
  - **Mobile Trọng tài (`360px`):** nút `+`/`-` & CTA đạt chuẩn `≥44×44px`, `0` tràn ngang, `0` console error.
- **Tầng 4 — Load & Spike Test (`npm run test:tier4` · PASS)**:
  - **Write Spike (19 trọng tài ghi đồng thời):** `p50 = 37.1 ms`, `p95 = 40.4 ms` (`< 300ms`), `0` lỗi 5xx.
  - **Read Spike (500 VU khán giả đọc đồng thời):** `p50 = 57.2 ms`, `p95 = 93.6 ms` (`< 300ms`), `errorRate = 0.000%` (`< 0.1%`).

## 2. CI/CD & Tài liệu Vận hành Ngày Thi đấu
- **GitHub Actions CI/CD:** `.github/workflows/qa-pipeline.yml` (tự động chạy Frontend Build, Tier 1, Rust `cargo test`, build & khởi chạy binary Rust `pec-server` thật, chạy Tier 2 Security & Tier 4 Load 500 VU).
- **Diễn tập thực chiến & Code Freeze 48h:** `docs/UAT_DRESS_REHEARSAL_90M.md`.
- **Bảng tính dự phòng khẩn cấp 32 đội:** `docs/BACKUP_TOURNAMENT_FALLBACK_32.csv`.
