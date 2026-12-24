import React, { useState } from "react";
import {
  BookOpen,
  CheckCircle2,
  ChevronRight,
  FileSpreadsheet,
  GitBranch,
  HelpCircle,
  QrCode,
  Tv,
  Wifi,
  X,
  Sparkles,
} from "lucide-react";
import { AppState } from "../types";

interface QuickStartProps {
  state: AppState;
  onJump: (tab: "setup-draw" | "network-obs" | "teams-qr" | "bracket") => void;
  onOpenGuide: () => void;
}

export function QuickStartChecklist({ state, onJump, onOpenGuide }: QuickStartProps) {
  const [hidden, setHidden] = useState(false);
  if (hidden) return null;

  const hasTeams = state.teams.length > 0;
  const hasCheckedIn = state.teams.some((t) => t.checkedIn);
  const hasVenueIp = state.network.whitelistedIps.length >= 2;
  const hasMatchProgress = state.matches.some(
    (m) => m.status === "LIVE" || m.status === "COMPLETED"
  );

  const steps = [
    {
      done: hasTeams,
      title: "1. Nhập Google Form & Bốc thăm",
      desc: "Import CSV/Sheet, lọc trùng UID/Riot ID và chia bảng",
      action: () => onJump("setup-draw"),
    },
    {
      done: hasVenueIp,
      title: "2. Ghim IP Hội trường & 4G",
      desc: "Ghim IP mạng tại chỗ để chống check-in từ xa",
      action: () => onJump("network-obs"),
    },
    {
      done: hasCheckedIn,
      title: "3. Quét QR Check-in (1-Form)",
      desc: "Leader mở điện thoại quét QR, xác nhận 5+2 < 3s",
      action: () => onJump("teams-qr"),
    },
    {
      done: hasMatchProgress,
      title: "4. Điều hành Cây SVG & OBS/LED",
      desc: "Click trận nhập tỉ số → tự nhảy nhánh & lên màn LED",
      action: () => onJump("bracket"),
    },
  ];

  const doneCount = steps.filter((s) => s.done).length;

  return (
    <div className="hud-card rounded-3xl p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="p-2.5 rounded-xl bg-[var(--accent-soft)] border border-[var(--accent-border)] text-[var(--accent-secondary)]">
            <Sparkles className="w-4 h-4" />
          </span>
          <div>
            <h2 className="font-display text-base font-bold text-white">
              Lộ trình vận hành nhanh cho người mới ({doneCount}/4 bước sẵn sàng)
            </h2>
            <p className="text-xs text-veloce-muted">
              Bấm vào từng bước để đi thẳng tới khu vực thao tác tương ứng.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onOpenGuide}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[var(--accent-soft)] hover:bg-[var(--accent-primary)] border border-[var(--accent-border)] text-white text-xs font-semibold transition"
          >
            <BookOpen className="w-3.5 h-3.5" /> Xem Hướng dẫn chi tiết
          </button>
          <button
            type="button"
            onClick={() => setHidden(true)}
            className="p-1.5 rounded-xl bg-white/5 hover:bg-white/12 border border-white/10 text-veloce-muted hover:text-white transition"
            title="Ẩn bảng khởi động nhanh"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
        {steps.map((s) => (
          <button
            key={s.title}
            type="button"
            onClick={s.action}
            className="p-3.5 rounded-2xl bg-black/35 hover:bg-black/50 border border-white/[0.08] hover:border-[var(--accent-border)] text-left transition hover:-translate-y-0.5 group flex flex-col justify-between gap-2"
          >
            <div className="flex items-center justify-between">
              <span
                className={`text-[11px] font-mono font-bold flex items-center gap-1 ${
                  s.done ? "text-emerald-300" : "text-amber-300"
                }`}
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                {s.done ? "Sẵn sàng" : "Cần thao tác"}
              </span>
              <ChevronRight className="w-4 h-4 text-veloce-muted group-hover:text-[var(--accent-secondary)] transition" />
            </div>
            <div>
              <div className="text-xs font-bold text-white">{s.title}</div>
              <div className="text-[11px] text-veloce-muted mt-0.5">{s.desc}</div>
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}

interface GuideModalProps {
  open: boolean;
  onClose: () => void;
}

const GUIDE_SECTIONS = [
  {
    icon: FileSpreadsheet,
    color: "text-amber-400",
    title: "Bước 1: Chuẩn bị & Import danh sách từ Google Form",
    bullets: [
      "Vào mục 'Google Form · Kê khai · Bốc thăm' → bấm 'Tải mẫu Google Form CSV' để đồng bộ cột với Form đăng ký của trường.",
      "Dán trực tiếp Link Google Sheet (đã bật chia sẻ Xem) hoặc chọn file .CSV tải về → bấm 'Import & Quét trùng UID / Riot ID'.",
      "Lõi Rust tự động kiểm tra và báo đỏ nếu phát hiện trùng UID/Riot ID giữa 2 đội (không yêu cầu thu MSSV; ô Khoa cho phép tự nhập không bắt buộc).",
    ],
  },
  {
    icon: GitBranch,
    color: "text-veloce-cyan",
    title: "Bước 2: Kê khai thông số giải & Bốc thăm chia bảng",
    bullets: [
      "Sang tab '2. Kê khai Giải đấu' điền Tên giải, Bộ môn, Số đội, Cơ cấu 5+2, Số bảng, Thể thức (DE/SE...) và Tiền cọc.",
      "Sang tab '3. Sắp xếp & Bốc thăm': Kéo-thả trực tiếp thẻ đội giữa các bảng, hoặc tick 'Chống đụng cùng Khoa/Lớp' rồi bấm 'Random chia bảng ngay'.",
      "Bấm 'Mở màn hình Quay số Live Draw' để chiếu kết quả bốc thăm trực tiếp lên màn hình LED hội trường!",
    ],
  },
  {
    icon: Wifi,
    color: "text-emerald-400",
    title: "Bước 3: Ghim IP Hội trường & Bật cổng 4G (0đ)",
    bullets: [
      "Vào mục 'IP Hội trường · 4G · OBS/LED' → bấm '+ Ghim IP hội trường hiện tại' để lưu IP Wi-Fi/LAN tại địa điểm thi đấu.",
      "Nếu Leader dùng điện thoại mạng 4G để quét QR, bấm nút 'Bật Cổng 4G HTTPS (0đ)' (dùng Cloudflare Quick Tunnel miễn phí — trình duyệt điện thoại cần HTTPS mới mở được Camera).",
      "Bật 'Chế độ Khóa chặt IP Hội trường' nếu muốn chặn tuyệt đối các lượt check-in từ ngoài địa điểm thi đấu.",
    ],
  },
  {
    icon: QrCode,
    color: "text-sky-400",
    title: "Bước 4: Quét QR Check-in 1-Form siêu tốc (< 3 giây/đội)",
    bullets: [
      "Vào mục 'Đội tuyển · QR Check-in · IP' bấm 'Xem Thẻ QR' để in hoặc gửi trước cho Đội trưởng.",
      "Leader dùng điện thoại quét mã QR trên màn hình 'IP Hội trường' để mở Cổng Check-in (/checkin).",
      "Khi quét QR của đội, chỉ hiện 1 Form duy nhất (Tên đội, Bàn ngồi, Cọc, 5+2 đã tick sẵn, Nhãn IP) → bấm 1 nút 'XÁC NHẬN CHECK-IN' là xong và tự chuyển xanh trên Sơ đồ chỗ ngồi!",
    ],
  },
  {
    icon: Tv,
    color: "text-purple-400",
    title: "Bước 5: Vận hành Nhánh cây SVG, OBS Studio & Quyết toán Cọc",
    bullets: [
      "Trong 'Nhánh đấu Sơ đồ Cây (SVG)', click thẳng vào từng trận để đặt LIVE hoặc nhập tỉ số → bấm 'Chốt tỉ số & Đẩy nhánh cây' để tự động nối dây đẩy đội thắng lên trên và đội thua xuống nhánh dưới.",
      "Trong OBS Studio: Thêm nguồn Browser Source và dán các link /obs/bracket (nhánh cây nền trong suốt) hoặc /obs/scoreboard (thanh tỉ số Live) — cập nhật tức thì không cần F5.",
      "Cuối giải, vào 'Xử phạt & Quyết toán Cọc' bấm 'Xuất file CSV Quyết toán (Rust)' để lấy bảng hoàn cọc chuẩn xác 100%.",
    ],
  },
];

export function NewcomerGuideModal({ open, onClose }: GuideModalProps) {
  const [activeIdx, setActiveIdx] = useState(0);
  if (!open) return null;

  const current = GUIDE_SECTIONS[activeIdx];
  const Icon = current.icon;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Hướng dẫn sử dụng PHENIKAA ESPORTS CLUB (PEC)"
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div className="hud-card-active rounded-2xl max-w-3xl w-full overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="p-5 border-b border-white/10 flex items-center justify-between bg-veloce-abyss/80">
          <div className="flex items-center gap-3">
            <span className="p-2 rounded-xl bg-veloce-blue/30 text-veloce-cyan">
              <HelpCircle className="w-5 h-5" />
            </span>
            <div>
              <div className="text-[10px] font-mono uppercase tracking-widest text-veloce-cyan">
                HƯỚNG DẪN NGƯỜI MỚI · PHENIKAA ESPORTS CLUB (PEC)
              </div>
              <h2 className="font-display text-xl font-bold text-white">
                Cẩm nang 5 Bước Vận hành Giải đấu Sinh viên
              </h2>
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="Đóng hướng dẫn"
            className="p-2 rounded-lg hover:bg-white/10 text-veloce-silver"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="grid grid-cols-1 md:grid-cols-3 flex-1 overflow-y-auto">
          {/* Left step selector */}
          <div className="p-4 border-b md:border-b-0 md:border-r border-white/10 space-y-1.5 bg-veloce-abyss/50">
            {GUIDE_SECTIONS.map((sec, idx) => {
              const SecIcon = sec.icon;
              return (
                <button
                  key={sec.title}
                  onClick={() => setActiveIdx(idx)}
                  className={`w-full text-left p-3 rounded-xl text-xs font-semibold flex items-center gap-2.5 transition ${
                    activeIdx === idx
                      ? "bg-veloce-blue/30 border border-veloce-cyan/50 text-white"
                      : "text-veloce-silver hover:bg-white/5 border border-transparent"
                  }`}
                >
                  <SecIcon className={`w-4 h-4 shrink-0 ${sec.color}`} />
                  <span className="line-clamp-2">{sec.title}</span>
                </button>
              );
            })}
          </div>

          {/* Right detail */}
          <div className="md:col-span-2 p-6 space-y-4">
            <div className="flex items-center gap-3">
              <div className="p-3 rounded-2xl bg-veloce-abyss border border-white/10">
                <Icon className={`w-6 h-6 ${current.color}`} />
              </div>
              <h3 className="font-display text-lg font-bold text-white">{current.title}</h3>
            </div>

            <div className="space-y-3">
              {current.bullets.map((b, i) => (
                <div
                  key={i}
                  className="p-3.5 rounded-xl bg-veloce-abyss/75 border border-white/10 text-sm text-veloce-frost leading-relaxed flex gap-3"
                >
                  <span className="w-6 h-6 rounded-full bg-veloce-blue/30 text-veloce-cyan font-mono text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                    {i + 1}
                  </span>
                  <span>{b}</span>
                </div>
              ))}
            </div>

            <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-200">
              <strong>Phân quyền 3 cấp bảo mật:</strong> Tài khoản Producer và Leader do System Admin cấp trực tiếp trong mục <em>Phân quyền 3 Cấp & Khôi phục</em>.
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-white/10 flex items-center justify-between bg-veloce-abyss/80">
          <button
            disabled={activeIdx === 0}
            onClick={() => setActiveIdx((i) => Math.max(0, i - 1))}
            className="px-4 py-2 rounded-xl bg-white/10 text-xs font-semibold text-white disabled:opacity-30"
          >
            ← Bước trước
          </button>
          <span className="text-xs font-mono text-veloce-muted">
            {activeIdx + 1} / {GUIDE_SECTIONS.length}
          </span>
          {activeIdx < GUIDE_SECTIONS.length - 1 ? (
            <button
              onClick={() => setActiveIdx((i) => i + 1)}
              className="px-4 py-2 rounded-xl bg-veloce-blue hover:bg-veloce-cyan text-xs font-bold text-white"
            >
              Bước tiếp theo →
            </button>
          ) : (
            <button
              onClick={onClose}
              className="px-5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-xs font-bold text-slate-950"
            >
              Bắt đầu vận hành ✓
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
