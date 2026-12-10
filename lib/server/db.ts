import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { PlayerState } from "@/lib/game";

let client: SupabaseClient | null = null;

/** Server-only Supabase client. Uses the secret service role key, which never reaches the browser. */
export function db(): SupabaseClient {
  if (client) return client;
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error("Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY environment variable");
  }
  client = createClient(url, key, { auth: { persistSession: false } });
  return client;
}

export type MatchRow = {
  id: string;
  status: "waiting" | "live" | "settling" | "finished" | "cancelled" | "error";
  wager_lamports: number;
  p1_wallet: string;
  p1_token: string;
  p1_state: PlayerState;
  p1_rev: number;
  p2_wallet: string | null;
  p2_token: string | null;
  p2_state: PlayerState | null;
  p2_rev: number;
  start_at: string | null;
  ends_at: string | null;
  final_price: number | null;
  p1_final: number | null;
  p2_final: number | null;
  winner: "p1" | "p2" | "tie" | null;
  payout_sig: string | null;
  error: string | null;
  created_at: string;
};

/** What the browser is allowed to see (no secret player tokens). */
export function publicView(m: MatchRow) {
  return {
    id: m.id,
    status: m.status,
    wagerLamports: Number(m.wager_lamports),
    p1: { wallet: m.p1_wallet, state: m.p1_state },
    p2: m.p2_wallet ? { wallet: m.p2_wallet, state: m.p2_state } : null,
    startAt: m.start_at ? Date.parse(m.start_at) : null,
    endsAt: m.ends_at ? Date.parse(m.ends_at) : null,
    finalPrice: m.final_price,
    p1Final: m.p1_final,
    p2Final: m.p2_final,
    winner: m.winner,
    payoutSig: m.payout_sig,
    error: m.error,
    serverNow: Date.now(),
  };
}

export type PublicMatch = ReturnType<typeof publicView>;

export async function getMatch(id: string): Promise<MatchRow | null> {
  const { data, error } = await db().from("matches").select("*").eq("id", id).maybeSingle();
  if (error) throw new Error(error.message);
  return data as MatchRow | null;
}

/** Records a deposit signature so it can never be used twice. Returns false if already used. */
export async function claimSignature(sig: string): Promise<boolean> {
  const { error } = await db().from("used_signatures").insert({ sig });
  if (!error) return true;
  if (error.code === "23505") return false; // unique violation = already used
  throw new Error(error.message);
}

export function whichPlayer(m: MatchRow, token: unknown): "p1" | "p2" | null {
  if (typeof token !== "string" || token.length < 10) return null;
  if (token === m.p1_token) return "p1";
  if (m.p2_token && token === m.p2_token) return "p2";
  return null;
}
