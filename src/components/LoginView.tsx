import React, { useState } from "react";
import {
  Lock,
  User,
  Eye,
  EyeOff,
  AlertCircle,
  Send,
  ShieldCheck,
  X,
  ArrowRight,
  Trophy,
  Crosshair,
  Crown,
  Sun,
  Moon,
  Sparkles,
} from "lucide-react";
import { Account } from "../types";
import { apiPost } from "../api";
import { UiMode } from "../theme";
import { TacticalLoader, TacticalOptic } from "./fragma/TacticalGlass";
import { CuteMascot } from "./fragma/CuteMascot";

interface Props {
  uiMode?: UiMode;
  onToggleUiMode?: () => void;
  onSuccess: (account: Account, token: string, remember: boolean) => void;
}

export function LoginView({ uiMode = "light", onToggleUiMode, onSuccess }: Props) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [remember, setRemember] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Forgot password -> Report Admin modal
  const [forgotOpen, setForgotOpen] = useState(false);
  const [repName, setRepName] = useState("");
  const [repUser, setRepUser] = useState("");
  const [repContact, setRepContact] = useState("");
  const [repDept, setRepDept] = useState("COMPETITION");
  const [repNote, setRepNote] = useState("");
  const [forgotMsg, setForgotMsg] = useState<string | null>(null);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await apiPost<{
        ok: boolean;
        token?: string;
        account?: Account;
        message?: string;
      }>("/api/auth/login", { username: username.trim(), password });

      if (res.ok && res.account && res.token) {
        onSuccess(res.account, res.token, remember);
      } else {
        setError(res.message || "Đăng nhập thất bại.");
      }
    } catch {
      setError("Không kết nối được máy chủ PEC Cloud. Vui lòng kiểm tra Internet!");
    } finally {
      setLoading(false);
    }
  };

  const handleForgotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!repName.trim() || !repContact.trim()) return;
    const res = await apiPost<{ ok: boolean; message: string }>("/api/auth/forgot", {
      reporterName: repName.trim(),
      usernameHint: repUser.trim() || "Không nhớ username",
      contact: repContact.trim(),
      department: repDept,
      note: repNote.trim() || "Đề nghị Admin cấp lại mật khẩu tạm để tiếp tục vận hành.",
    });
    setForgotMsg(res.message);
    setRepName("");
    setRepUser("");
    setRepContact("");
    setRepNote("");
  };

  return (
    <div className="min-h-screen relative flex items-center justify-center p-4 sm:p-6 overflow-hidden">
      {/* Subtle atmospheric spotlights */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 overflow-hidden"
      >
        <div className="absolute -top-28 left-1/2 -translate-x-1/2 w-[680px] h-[340px] rounded-full bg-veloce-blue/20 blur-[110px]" />
        <div className="absolute bottom-[-120px] right-[-80px] w-[420px] h-[420px] rounded-full bg-veloce-cyan/10 blur-[120px]" />
      </div>

      {/* Cozy quick Light/Dark toggle in top-right */}
      {onToggleUiMode && (
        <button
          type="button"
          onClick={onToggleUiMode}
          className="fixed top-5 right-5 z-30 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border border-white/15 bg-white/10 shadow-cozy backdrop-blur-md text-xs font-display font-bold text-veloce-frost hover:scale-[1.03] transition"
        >
          {uiMode === "light" ? (
            <>
              <Sun className="w-4 h-4 text-amber-500" /> Sáng Kem
            </>
          ) : (
            <>
              <Moon className="w-4 h-4 text-sky-300" /> Tối Pastel
            </>
          )}
        </button>
      )}

      <div className="relative z-10 w-full max-w-md">
        <div className="hud-card-active rounded-[30px] p-7 sm:p-8 space-y-6 overflow-hidden">
          <TacticalOptic accent="rgba(56, 189, 248, 0.24)" />

          {/* Header & Cute Mascot Welcome */}
          <div className="relative text-center space-y-3">
            <div className="relative inline-flex items-center justify-center gap-2">
              <CuteMascot discipline="LIEN_QUAN" size={76} mood="happy" />
            </div>

            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[var(--accent-soft)] border border-[var(--accent-border)] text-[11px] font-display font-bold text-[var(--accent-secondary)]">
                <Sparkles className="w-3.5 h-3.5" />
                PHENIKAA ESPORTS CLUB · OPS STUDIO
              </div>
              <h1 className="font-display text-2xl sm:text-[26px] font-extrabold tracking-tight text-white pt-1">
                Chào mừng trở lại! ✨
              </h1>
              <p className="text-xs text-veloce-muted">
                Đăng nhập tài khoản BTC để bắt đầu điều hành giải đấu
              </p>
            </div>

            {/* 3 Supported Disciplines Strip */}
            <div className="flex flex-wrap items-center justify-center gap-1.5 pt-0.5">
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-sky-500/12 border border-sky-400/25 text-[10px] font-mono text-sky-200">
                <Trophy className="w-3 h-3" /> Liên Quân
              </span>
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#FF4655]/12 border border-[#FF4655]/30 text-[10px] font-mono text-rose-200">
                <Crosshair className="w-3 h-3" /> VALORANT
              </span>
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-400/12 border border-amber-400/30 text-[10px] font-mono text-amber-200">
                <Crown className="w-3 h-3" /> TFT
              </span>
            </div>
          </div>

          {/* Login Form */}
          <form onSubmit={handleLogin} className="relative space-y-4">
            <div className="space-y-1.5">
              <label
                htmlFor="pec-login-username"
                className="block text-[11px] font-mono font-semibold tracking-wider text-veloce-silver uppercase"
              >
                Tên đăng nhập (Username)
              </label>
              <div className="relative group">
                <User className="w-4 h-4 text-veloce-muted group-focus-within:text-veloce-cyan transition-colors absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="pec-login-username"
                  required
                  autoFocus
                  autoComplete="username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Nhập tên đăng nhập..."
                  className="tactical-input w-full rounded-xl pl-10 pr-3.5 py-2.5 text-sm"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="pec-login-password"
                className="block text-[11px] font-mono font-semibold tracking-wider text-veloce-silver uppercase"
              >
                Mật khẩu / Mã PIN
              </label>
              <div className="relative group">
                <Lock className="w-4 h-4 text-veloce-muted group-focus-within:text-veloce-cyan transition-colors absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="pec-login-password"
                  required
                  autoComplete="current-password"
                  type={showPw ? "text" : "password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Nhập mật khẩu bảo mật..."
                  className="tactical-input w-full rounded-xl pl-10 pr-10 py-2.5 text-sm"
                />
                <button
                  type="button"
                  aria-label={showPw ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
                  onClick={() => setShowPw((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 p-1 rounded-md text-veloce-muted hover:text-white hover:bg-white/10 transition"
                >
                  {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {/* Remember Me Glass Switch */}
            <label className="flex items-center justify-between gap-3 py-1 text-xs text-veloce-silver cursor-pointer select-none">
              <span>Ghi nhớ phiên đăng nhập tự động</span>
              <span className="relative inline-flex items-center shrink-0">
                <input
                  type="checkbox"
                  checked={remember}
                  onChange={(e) => setRemember(e.target.checked)}
                  className="sr-only peer"
                />
                <span className="w-9 h-5 rounded-full bg-white/10 border border-white/15 peer-checked:bg-veloce-blue peer-checked:border-veloce-cyan/60 transition-colors" />
                <span className="absolute left-0.5 top-0.5 w-4 h-4 rounded-full bg-white shadow transition-transform peer-checked:translate-x-4" />
              </span>
            </label>

            {error && (
              <div
                role="alert"
                className="p-3 rounded-xl bg-rose-500/15 border border-rose-400/35 text-xs text-rose-200 flex items-start gap-2.5"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-300" />
                <span className="leading-relaxed">{error}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="tactical-btn-primary w-full py-3 rounded-xl font-display font-bold text-base tracking-wide inline-flex items-center justify-center gap-2 disabled:opacity-60"
            >
              {loading ? (
                <TacticalLoader size={20} label="Đang xác thực SHA-256..." compact />
              ) : (
                <>
                  <span>ĐĂNG NHẬP HỆ THỐNG</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>

          {/* Footer Security & Recovery */}
          <div className="relative pt-3 border-t border-white/10 flex items-center justify-between gap-2 text-xs">
            <span className="text-veloce-muted inline-flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
              <span>Bảo mật Rust SHA-256</span>
            </span>
            <button
              type="button"
              onClick={() => {
                setForgotMsg(null);
                setForgotOpen(true);
              }}
              className="text-amber-300 hover:text-amber-200 font-semibold transition hover:underline underline-offset-4"
            >
              Quên tài khoản / mật khẩu?
            </button>
          </div>
        </div>
      </div>

      {/* Forgot Credentials -> Report to Admin Modal */}
      {forgotOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="pec-forgot-title"
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-center justify-center p-4"
        >
          <form
            onSubmit={handleForgotSubmit}
            className="hud-card-active rounded-3xl max-w-md w-full p-6 space-y-4 overflow-hidden"
          >
            <TacticalOptic accent="rgba(251, 191, 36, 0.2)" />

            <div className="relative flex items-start justify-between gap-3">
              <div>
                <div className="text-[10px] font-mono font-bold tracking-widest text-amber-300 uppercase">
                  BÁO CÁO SYSTEM ADMIN (REALTIME)
                </div>
                <h2
                  id="pec-forgot-title"
                  className="font-display text-xl font-bold text-white mt-0.5"
                >
                  Yêu cầu cấp lại Tài khoản / Mật khẩu
                </h2>
              </div>
              <button
                type="button"
                aria-label="Đóng hộp thoại"
                onClick={() => setForgotOpen(false)}
                className="p-1.5 rounded-xl bg-white/5 hover:bg-white/15 border border-white/10 text-veloce-silver transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="relative text-xs text-veloce-muted leading-relaxed">
              Yêu cầu sẽ bắn thông báo trực tiếp lên màn hình của{" "}
              <strong className="text-white">System Admin (Quản trị viên hệ thống)</strong>{" "}
              kèm địa chỉ IP thiết bị để cấp lại mật khẩu tạm thời.
            </p>

            <div className="relative space-y-2.5">
              <input
                required
                value={repName}
                onChange={(e) => setRepName(e.target.value)}
                placeholder="Họ và tên của bạn *"
                className="tactical-input w-full rounded-xl px-3.5 py-2.5 text-sm"
              />
              <div className="grid grid-cols-2 gap-2.5">
                <input
                  value={repUser}
                  onChange={(e) => setRepUser(e.target.value)}
                  placeholder="Username (nếu nhớ)"
                  className="tactical-input rounded-xl px-3 py-2.5 text-sm font-mono"
                />
                <input
                  required
                  value={repContact}
                  onChange={(e) => setRepContact(e.target.value)}
                  placeholder="SĐT / Zalo nhận mã *"
                  className="tactical-input rounded-xl px-3 py-2.5 text-sm"
                />
              </div>
              <select
                value={repDept}
                onChange={(e) => setRepDept(e.target.value)}
                className="tactical-input w-full rounded-xl px-3.5 py-2.5 text-xs"
              >
                <option value="COMPETITION">Ban Chuyên môn / Trọng tài</option>
                <option value="LOGISTICS">Ban Hậu cần / Check-in</option>
                <option value="MEDIA">Ban Truyền thông / OBS-LED</option>
                <option value="ALL">Ban Điều hành / Producer</option>
              </select>
              <textarea
                rows={2}
                value={repNote}
                onChange={(e) => setRepNote(e.target.value)}
                placeholder="Ghi chú thêm (vd: Đang trực tại sảnh check-in)..."
                className="tactical-input w-full rounded-xl px-3.5 py-2.5 text-sm"
              />
            </div>

            {forgotMsg && (
              <div className="relative p-3 rounded-xl bg-emerald-500/15 border border-emerald-400/35 text-xs text-emerald-200 font-semibold">
                {forgotMsg}
              </div>
            )}

            <div className="relative flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setForgotOpen(false)}
                className="px-4 py-2 rounded-xl bg-white/5 hover:bg-white/12 border border-white/10 text-xs text-veloce-silver transition"
              >
                Đóng
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs shadow-lg transition active:scale-[0.98]"
              >
                <Send className="w-3.5 h-3.5" /> Gửi báo cáo tới Admin
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
