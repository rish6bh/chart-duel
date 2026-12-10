import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { PlayerState } from "@/lib/game";

let client: SupabaseClient | null = null;

function supabase(): SupabaseClient {
  if (client) return client;
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) throw new Error("Missing SUPABASE_URL or SUPABASE_PUBLISHABLE_KEY environment variable");
  client = createClient(url, key, { auth: { persistSession: false } });
  return client;
}

/**
 * The tables are locked. The only way in is a few database functions that
 * require DUEL_DB_KEY, a secret that lives only in this server's settings.
 */
function serverKey(): string {
  const key = process.env.DUEL_DB_KEY;
  if (!key) throw new Error("Missing DUEL_DB_KEY environment variable");
  return key;
}

async function rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase().rpc(fn, { p_key: serverKey(), ...args });
  if (error) throw new Error(`Database error: ${error.message}`);
  return data as T;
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

export function getMatch(id: string): Promise<MatchRow | null> {
  return rpc<MatchRow | null>("duel_get", { p_id: id });
}

/** Records a deposit signature so it can never be used twice. Returns false if already used. */
export function claimSignature(sig: string): Promise<boolean> {
  return rpc<boolean>("duel_claim_sig", { p_sig: sig });
}

export function insertMatch(row: {
  id: string;
  status: "waiting";
  wager_lamports: number;
  p1_wallet: string;
  p1_token: string;
  p1_state: PlayerState;
}): Promise<MatchRow> {
  return rpc<MatchRow>("duel_insert", { p_row: row });
}

export type MatchConditions = {
  status?: MatchRow["status"];
  p2_wallet_null?: boolean;
  p1_rev?: number;
  p2_rev?: number;
};

/**
 * Changes only the given columns, and only if the match still meets `where`.
 * Returns the updated match, or null if the conditions no longer held.
 */
export function updateMatch(id: string, patch: Partial<MatchRow>, where: MatchConditions = {}): Promise<MatchRow | null> {
  return rpc<MatchRow | null>("duel_update", { p_id: id, p_patch: patch, p_where: where });
}

export function whichPlayer(m: MatchRow, token: unknown): "p1" | "p2" | null {
  if (typeof token !== "string" || token.length < 10) return null;
  if (token === m.p1_token) return "p1";
  if (m.p2_token && token === m.p2_token) return "p2";
  return null;
}
