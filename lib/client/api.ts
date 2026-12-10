import type { PublicMatch } from "@/lib/server/db";

export type { PublicMatch };
export type Seat = "p1" | "p2";

async function call<T>(url: string, body?: unknown): Promise<T> {
  const res = await fetch(url, {
    method: body === undefined ? "GET" : "POST",
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: "no-store",
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || `Request failed (${res.status})`);
  return json as T;
}

export const api = {
  config: () => call<{ escrow: string; treasury: string | null; wagerLamports: number }>("/api/config"),
  getMatch: (id: string) => call<PublicMatch>(`/api/match/${id}`),
  create: (wallet: string, sig: string) =>
    call<{ match: PublicMatch; token: string; seat: Seat }>("/api/match/create", { wallet, sig }),
  join: (id: string, wallet: string, sig: string) =>
    call<{ match: PublicMatch; token: string; seat: Seat }>(`/api/match/${id}/join`, { wallet, sig }),
  trade: (id: string, token: string, action: "long" | "short" | "close", pct?: number, leverage?: number) =>
    call<{ match: PublicMatch; fillPrice: number }>(`/api/match/${id}/trade`, { token, action, pct, leverage }),
  cancel: (id: string, token: string) => call<{ match: PublicMatch }>(`/api/match/${id}/cancel`, { token }),
};

// Your seat in a match is remembered on this device only.
type SeatInfo = { token: string; seat: Seat };
export function saveSeat(id: string, info: SeatInfo) {
  try {
    localStorage.setItem(`duel:${id}`, JSON.stringify(info));
  } catch {
    // private browsing — seat only lasts this page view
  }
}
export function loadSeat(id: string): SeatInfo | null {
  try {
    const raw = localStorage.getItem(`duel:${id}`);
    return raw ? (JSON.parse(raw) as SeatInfo) : null;
  } catch {
    return null;
  }
}
