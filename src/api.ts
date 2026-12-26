import { AppState } from "./types";

export const CLOUD_ORIGIN = "https://esp-pka-manager-1.onrender.com";
export const LOCAL_ORIGIN = "http://127.0.0.1:8080";
const LEGACY_LOCAL_KEY = "pec_connection_mode_v3";
const SESSION_MODE_KEY = "pec_session_conn_mode";

export type ConnectionMode = "CLOUD" | "LOCAL";

export function isDesktopRuntime(): boolean {
  if (typeof window === "undefined") return false;
  return (
    "__TAURI_INTERNALS__" in window ||
    window.location.protocol === "tauri:" ||
    window.location.hostname === "tauri.localhost" ||
    window.location.hostname.endsWith(".tauri.localhost") ||
    window.location.port === "5173"
  );
}

export function getConnectionMode(): ConnectionMode {
  if (typeof window === "undefined") return "CLOUD";
  // Clear legacy localStorage key so Desktop App NEVER stays stuck in LOCAL mode across restarts
  try {
    localStorage.removeItem(LEGACY_LOCAL_KEY);
  } catch {
    // ignore
  }
  // When opened directly in a web browser via HTTPS Cloud, always CLOUD
  if (!isDesktopRuntime() && window.location.protocol === "https:") {
    return "CLOUD";
  }
  // When opened directly in a web browser on a local HTTP LAN server (e.g. :8080), use LOCAL immediately
  if (!isDesktopRuntime() && window.location.protocol === "http:") {
    return "LOCAL";
  }
  // Only allow temporary LOCAL LAN failover within the current session
  const sessionMode = sessionStorage.getItem(SESSION_MODE_KEY);
  if (sessionMode === "LOCAL") return "LOCAL";
  return "CLOUD";
}

export function setConnectionMode(mode: ConnectionMode): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.removeItem(LEGACY_LOCAL_KEY);
  } catch {
    // ignore
  }
  if (mode === "LOCAL") {
    sessionStorage.setItem(SESSION_MODE_KEY, "LOCAL");
  } else {
    sessionStorage.removeItem(SESSION_MODE_KEY);
  }
}

export function getApiBase(): string {
  if (typeof window === "undefined") return CLOUD_ORIGIN;
  if (isDesktopRuntime()) {
    return getConnectionMode() === "LOCAL" ? LOCAL_ORIGIN : CLOUD_ORIGIN;
  }
  // When opened via browser on Cloud HTTPS or LAN IP
  return window.location.origin;
}

export function getWsUrl(): string {
  const base = getApiBase();
  return base.replace(/^http/, "ws") + "/ws";
}

const AUTH_TOKEN_KEY = "veloce_auth_token_v3";

export function getStoredAuthToken(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return (
      localStorage.getItem(AUTH_TOKEN_KEY) ||
      sessionStorage.getItem(AUTH_TOKEN_KEY)
    );
  } catch {
    return null;
  }
}

export function getAuthHeaders(extra?: Record<string, string>): Record<string, string> {
  const headers: Record<string, string> = { ...(extra || {}) };
  const token = getStoredAuthToken();
  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }
  return headers;
}

export async function apiGet<T>(path: string): Promise<T> {
  const res = await fetch(`${getApiBase()}${path}`, {
    headers: getAuthHeaders(),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

export async function apiPost<T = unknown>(path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${getApiBase()}${path}`, {
    method: "POST",
    headers: getAuthHeaders({ "Content-Type": "application/json" }),
    body: body ? JSON.stringify(body) : "{}",
  });
  const text = await res.text();
  try {
    return JSON.parse(text) as T;
  } catch {
    return {
      ok: false,
      message:
        res.status >= 500
          ? "Máy chủ đang bận xử lý. Vui lòng thử lại sau giây lát."
          : `Yêu cầu không thành công (mã HTTP ${res.status}).`,
    } as T;
  }
}

/* ==================== OFFLINE RESILIENCE QUEUE (P1 CHAOS GUARD) ==================== */
const OFFLINE_QUEUE_KEY = "veloce_offline_queue_v1";

export interface OfflineQueuedOp {
  id: string;
  path: string;
  body: Record<string, unknown>;
  createdAt: number;
}

function readOfflineQueue(): OfflineQueuedOp[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(OFFLINE_QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeOfflineQueue(items: OfflineQueuedOp[]): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(items));
    window.dispatchEvent(new CustomEvent("veloce:offline-queue", { detail: items.length }));
  } catch {
    // ignore quota errors
  }
}

export function getOfflineQueueCount(): number {
  return readOfflineQueue().length;
}

export function enqueueOfflinePost(path: string, body: Record<string, unknown>): void {
  const queue = readOfflineQueue();
  const id = String(body.idempotencyKey || `${path}-${Date.now()}`);
  if (!queue.some((q) => q.id === id)) {
    queue.push({ id, path, body, createdAt: Date.now() });
    writeOfflineQueue(queue);
  }
}

export async function flushOfflineQueue(): Promise<{ synced: number; remaining: number }> {
  const queue = readOfflineQueue();
  if (queue.length === 0) return { synced: 0, remaining: 0 };
  const remaining: OfflineQueuedOp[] = [];
  let synced = 0;
  for (const item of queue) {
    try {
      const res = await fetch(`${getApiBase()}${item.path}`, {
        method: "POST",
        headers: getAuthHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify(item.body),
      });
      if (res.ok || res.status === 400 || res.status === 403 || res.status === 409) {
        // Server received & decided (either succeeded, idempotent, or business rejection)
        synced += 1;
      } else {
        remaining.push(item);
      }
    } catch {
      remaining.push(item);
    }
  }
  writeOfflineQueue(remaining);
  return { synced, remaining: remaining.length };
}

export async function apiPut<T = unknown>(path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${getApiBase()}${path}`, {
    method: "PUT",
    headers: getAuthHeaders({ "Content-Type": "application/json" }),
    body: body ? JSON.stringify(body) : "{}",
  });
  return res.json();
}

export async function apiDelete<T = unknown>(path: string): Promise<T> {
  const res = await fetch(`${getApiBase()}${path}`, {
    method: "DELETE",
    headers: getAuthHeaders(),
  });
  return res.json();
}

export interface CloudHealthResponse {
  ok: boolean;
  service?: string;
  storage?: string;
  tursoStatus?: string;
}

export async function pingCloudHealth(timeoutMs = 12000): Promise<CloudHealthResponse | null> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(`${CLOUD_ORIGIN}/api/health`, { signal: ctrl.signal });
    if (!res.ok) return null;
    return (await res.json()) as CloudHealthResponse;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export function getPublicOrigin(network: AppState["network"]): string {
  // Desktop app in CLOUD mode or browser on Cloud HTTPS always uses Cloud HTTPS origin
  if (getConnectionMode() === "CLOUD") {
    if (typeof window !== "undefined" && !isDesktopRuntime() && window.location.protocol === "https:") {
      return window.location.origin.replace(/\/+$/, "");
    }
    return CLOUD_ORIGIN;
  }
  if (network.tunnelUrl) return network.tunnelUrl.replace(/\/+$/, "");
  return `http://${network.lanIp}:${network.port}`;
}

export function buildQrCheckinUrl(
  network: AppState["network"],
  token: string,
  sig: string
): string {
  const host = getPublicOrigin(network);
  return `${host}/checkin?token=${encodeURIComponent(token)}&sig=${encodeURIComponent(sig)}`;
}
