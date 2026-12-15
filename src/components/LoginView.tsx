import React, { useState } from "react";
import { Lock, User, Eye, EyeOff, AlertCircle, Send, ShieldCheck, X } from "lucide-react";
import { Account } from "../types";
import { apiPost } from "../api";

interface Props {
  onSuccess: (account: Account, token: string, remember: boolean) => void;
}

export function LoginView({ onSuccess }: Props) {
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
    <div className="min-h-screen flex items-center justify-center p-4 bg-veloce-abyss">
      <div className="hud-card-active rounded-3xl max-w-md w-full p-8 space-y-6">
        <div className="text-center space-y-2">
          <img
            src="/pec-logo.png"
            alt="PEC Logo"
            className="w-16 h-16 mx-auto rounded-2xl shadow-glow-strong"
          />
          <div className="text-[11px] font-mono tracking-[0.25em] text-veloce-cyan uppercase">
            PHENIKAA ESPORTS CLUB (PEC) · RUST DESKTOP
          </div>
          <h1 className="font-display text-2xl font-bold text-white">
            Đăng nhập Hệ thống Điều hành
          </h1>
          <p className="text-xs text-veloce-muted">
            Hỗ trợ Liên Quân Mobile · VALORANT · Đấu Trường Chân Lý (TFT)
          </p>
        </div>

        <form onSubmit={handleLogin} className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-mono text-veloce-muted uppercase">
              Tên đăng nhập (Username)
            </label>
            <div className="relative">
              <User className="w-4 h-4 text-veloce-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                required
                autoFocus
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Nhập tên đăng nhập..."
                className="w-full bg-veloce-abyss border border-white/15 focus:border-veloce-cyan rounded-xl pl-10 pr-3.5 py-2.5 text-sm text-white outline-none"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-mono text-veloce-muted uppercase">
              Mật khẩu / Mã PIN
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-veloce-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                required
                type={showPw ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Nhập mật khẩu bảo mật..."
                className="w-full bg-veloce-abyss border border-white/15 focus:border-veloce-cyan rounded-xl pl-10 pr-10 py-2.5 text-sm text-white outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPw((v) => !v)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-veloce-muted hover:text-white"
              >
                {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {/* Remember Me Auto-Login Checkbox */}
          <label className="flex items-center gap-2.5 text-xs text-veloce-silver cursor-pointer select-none">
            <input
              type="checkbox"
              checked={remember}
              onChange={(e) => setRemember(e.target.checked)}
              className="w-4 h-4 accent-veloce-cyan rounded"
            />
            <span>Ghi nhớ phiên đăng nhập (tự động đăng nhập lần sau)</span>
          </label>

          {error && (
            <div className="p-3 rounded-xl bg-rose-500/20 border border-rose-500/40 text-xs text-rose-200 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full py-3 rounded-xl bg-veloce-blue hover:bg-veloce-cyan text-white font-display font-bold text-base shadow-glow transition disabled:opacity-50"
          >
            {loading ? "Đang xác thực SHA-256..." : "ĐĂNG NHẬP"}
          </button>
        </form>

        <div className="pt-2 border-t border-white/10 flex items-center justify-between text-xs">
          <span className="text-veloce-muted flex items-center gap-1">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" /> Bảo mật Rust SHA-256
          </span>
          <button
            type="button"
            onClick={() => {
              setForgotMsg(null);
              setForgotOpen(true);
            }}
            className="text-amber-300 hover:text-amber-200 font-semibold underline"
          >
            Quên tài khoản / mật khẩu?
          </button>
        </div>
      </div>

      {/* Forgot Credentials -> Report to Admin Modal */}
      {forgotOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <form
            onSubmit={handleForgotSubmit}
            className="hud-card-active rounded-2xl max-w-md w-full p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <div>
                <div className="text-[10px] font-mono text-amber-300 uppercase">
                  BÁO CÁO SYSTEM ADMIN (REALTIME)
                </div>
                <h2 className="font-display text-xl font-bold text-white">
                  Yêu cầu cấp lại Tài khoản / Mật khẩu
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setForgotOpen(false)}
                className="p-1.5 rounded-lg hover:bg-white/10 text-veloce-silver"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="text-xs text-veloce-muted">
              Yêu cầu sẽ bắn thông báo trực tiếp lên màn hình của{" "}
              <strong className="text-white">System Admin (Quản trị viên hệ thống)</strong> kèm địa chỉ IP thiết bị để cấp lại mật khẩu tạm thời.
            </p>

            <div className="space-y-2.5">
              <input
                required
                value={repName}
                onChange={(e) => setRepName(e.target.value)}
                placeholder="Họ và tên của bạn *"
                className="w-full bg-veloce-abyss border border-white/15 rounded-xl px-3 py-2 text-sm text-white"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  value={repUser}
                  onChange={(e) => setRepUser(e.target.value)}
                  placeholder="Username (nếu nhớ)"
                  className="bg-veloce-abyss border border-white/15 rounded-xl px-3 py-2 text-sm text-white font-mono"
                />
                <input
                  required
                  value={repContact}
                  onChange={(e) => setRepContact(e.target.value)}
                  placeholder="SĐT / Zalo nhận mã *"
                  className="bg-veloce-abyss border border-white/15 rounded-xl px-3 py-2 text-sm text-white"
                />
              </div>
              <select
                value={repDept}
                onChange={(e) => setRepDept(e.target.value)}
                className="w-full bg-veloce-abyss border border-white/15 rounded-xl px-3 py-2 text-xs text-white"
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
                className="w-full bg-veloce-abyss border border-white/15 rounded-xl px-3 py-2 text-sm text-white"
              />
            </div>

            {forgotMsg && (
              <div className="p-3 rounded-xl bg-emerald-500/20 border border-emerald-500/40 text-xs text-emerald-200 font-semibold">
                {forgotMsg}
              </div>
            )}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setForgotOpen(false)}
                className="px-4 py-2 rounded-xl bg-white/10 text-xs text-veloce-silver"
              >
                Đóng
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs"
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
