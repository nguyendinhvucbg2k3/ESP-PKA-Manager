import React, { createContext, useContext, useState } from "react";
import { AlertTriangle, Cloud, ExternalLink, Globe, ShieldCheck, X } from "lucide-react";
import { CLOUD_ORIGIN, LOCAL_ORIGIN, isDesktopRuntime } from "../api";

interface PendingLink {
  url: string;
  label?: string;
}

interface ExternalLinkCtx {
  openExternal: (url: string, label?: string) => void;
}

const Ctx = createContext<ExternalLinkCtx>({
  openExternal: (url) => window.open(url, "_blank", "noopener,noreferrer"),
});

export function useExternalLink() {
  return useContext(Ctx);
}

export function ExternalLinkProvider({ children }: { children: React.ReactNode }) {
  const [pending, setPending] = useState<PendingLink | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const openExternal = (url: string, label?: string) => {
    setStatusMsg(null);
    setPending({ url, label });
  };

  const confirmOpen = async () => {
    if (!pending) return;
    const url = pending.url;
    if (isDesktopRuntime()) {
      try {
        // Always use the local embedded Windows Rust helper to launch default browser
        const resp = await fetch(`${LOCAL_ORIGIN}/api/system/open-external`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ url }),
        });
        const res = (await resp.json()) as { ok?: boolean };
        if (res.ok) {
          setPending(null);
          return;
        }
      } catch {
        // Fallback to browser window.open
      }
    }
    window.open(url, "_blank", "noopener,noreferrer");
    setPending(null);
  };

  const isCloudHost = pending?.url.startsWith(CLOUD_ORIGIN);
  const isLocalHost =
    pending?.url.includes("127.0.0.1") ||
    pending?.url.includes("localhost") ||
    pending?.url.includes("192.168.");

  return (
    <Ctx.Provider value={{ openExternal }}>
      {children}

      {pending && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Cảnh báo mở liên kết bên ngoài"
          className="fixed inset-0 z-[100] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="hud-card-active rounded-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="p-2 rounded-xl bg-amber-400/20 text-amber-300">
                  <AlertTriangle className="w-5 h-5" />
                </span>
                <div>
                  <div className="text-[10px] font-mono uppercase tracking-widest text-amber-300">
                    CẢNH BÁO LIÊN KẾT BÊN NGOÀI
                  </div>
                  <h3 className="font-display text-lg font-bold text-white">
                    Mở bằng Trình duyệt Mặc định?
                  </h3>
                </div>
              </div>
              <button
                onClick={() => setPending(null)}
                aria-label="Đóng cảnh báo"
                className="p-1.5 rounded-lg hover:bg-white/10 text-veloce-silver"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="text-xs text-veloce-silver leading-relaxed">
              Bạn sắp rời khỏi cửa sổ phần mềm <strong>PEC Esports Ops</strong> để mở đường dẫn{" "}
              {pending.label ? <strong className="text-white">"{pending.label}"</strong> : "sau"} trên trình duyệt mặc định của máy tính:
            </p>

            <div className="p-3 rounded-xl bg-veloce-abyss border border-white/15 space-y-1.5">
              <div className="flex items-center gap-1.5 text-[11px] font-mono">
                {isCloudHost ? (
                  <span className="inline-flex items-center gap-1 text-emerald-300">
                    <Cloud className="w-3.5 h-3.5" /> Máy chủ Cloud PEC (HTTPS 24/7)
                  </span>
                ) : isLocalHost ? (
                  <span className="inline-flex items-center gap-1 text-emerald-300">
                    <ShieldCheck className="w-3.5 h-3.5" /> Máy chủ nội bộ PEC (LAN/Local)
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-amber-300">
                    <Globe className="w-3.5 h-3.5" /> Liên kết Internet bên ngoài
                  </span>
                )}
              </div>
              <div className="text-xs font-mono text-veloce-cyan break-all">
                {pending.url}
              </div>
            </div>

            {statusMsg && (
              <div className="text-xs text-rose-300">{statusMsg}</div>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <button
                onClick={() => setPending(null)}
                className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-veloce-silver"
              >
                Hủy bỏ
              </button>
              <button
                onClick={confirmOpen}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-veloce-blue hover:bg-veloce-cyan text-white text-xs font-bold shadow-glow"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Mở bằng Trình duyệt mặc định
              </button>
            </div>
          </div>
        </div>
      )}
    </Ctx.Provider>
  );
}
