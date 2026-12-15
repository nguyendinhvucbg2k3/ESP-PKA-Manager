import { AppState } from "./types";

export function getApiBase(): string {
  if (typeof window === "undefined") return "http://127.0.0.1:8080";
  // Inside Tauri WebView (tauri:// or http://tauri.localhost), talk directly to local Axum server
  if (
    window.location.protocol === "tauri:" ||
    window.location.hostname === "tauri.localhost" ||
    window.location.port === "5173"
  ) {
    return "http://127.0.0.1:8080";
  }
  // When opened via LAN IP or Cloudflare HTTPS Tunnel on phone/OBS/LED
  return window.location.origin;
}

export function getWsUrl(): string {
  const base = getApiBase();
  return base.replace(/^http/, "ws") + "/ws";
}

export async function apiGet<T>(path: string): Promise<T> {
  const res = await fetch(`${getApiBase()}${path}`);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

export async function apiPost<T = unknown>(path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${getApiBase()}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : "{}",
  });
  return res.json();
}

export async function apiPut<T = unknown>(path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${getApiBase()}${path}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : "{}",
  });
  return res.json();
}

export async function apiDelete<T = unknown>(path: string): Promise<T> {
  const res = await fetch(`${getApiBase()}${path}`, { method: "DELETE" });
  return res.json();
}

export function getPublicOrigin(network: AppState["network"]): string {
  if (network.tunnelUrl) return network.tunnelUrl.replace(/\/+$/, "");
  if (typeof window !== "undefined") {
    const { protocol, hostname, origin } = window.location;
    const isLocalHost =
      protocol === "tauri:" ||
      hostname === "localhost" ||
      hostname === "127.0.0.1" ||
      hostname === "tauri.localhost";
    if (protocol === "https:" || !isLocalHost) {
      return origin.replace(/\/+$/, "");
    }
  }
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
