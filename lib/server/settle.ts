import "server-only";
import { db, type MatchRow } from "./db";
import { btcPrice } from "./price";
import { payOut, treasuryAddress } from "./solana";
import { finalEquity, WINNER_SHARE } from "@/lib/game";

/**
 * Settles a match whose timer has run out. Called whenever anyone loads the
 * match after 0:00, so no background job is needed. The status change to
 * "settling" only succeeds once, which guarantees a single payout.
 */
export async function settleIfDue(m: MatchRow): Promise<MatchRow> {
  if (m.status !== "live" || !m.ends_at || Date.now() < Date.parse(m.ends_at)) return m;

  const { data: claimed } = await db()
    .from("matches")
    .update({ status: "settling" })
    .eq("id", m.id)
    .eq("status", "live")
    .select("*")
    .maybeSingle();
  if (!claimed) return m; // someone else is settling it right now

  const match = claimed as MatchRow;
  try {
    const price = await btcPrice();
    const p1Final = finalEquity(match.p1_state, price);
    const p2Final = finalEquity(match.p2_state!, price);
    const winner = p1Final > p2Final ? "p1" : p2Final > p1Final ? "p2" : "tie";

    const pot = Number(match.wager_lamports) * 2;
    let payments: Array<[string, number]>;
    if (winner === "tie") {
      // Draw: everyone gets their wager back.
      payments = [
        [match.p1_wallet, Number(match.wager_lamports)],
        [match.p2_wallet!, Number(match.wager_lamports)],
      ];
    } else {
      const winnerWallet = winner === "p1" ? match.p1_wallet : match.p2_wallet!;
      const prize = Math.floor(pot * WINNER_SHARE);
      payments = [[winnerWallet, prize]];
      const treasury = treasuryAddress();
      if (treasury) payments.push([treasury.toBase58(), pot - prize]);
    }

    const payoutSig = await payOut(payments);

    const { data } = await db()
      .from("matches")
      .update({
        status: "finished",
        final_price: price,
        p1_final: p1Final,
        p2_final: p2Final,
        winner,
        payout_sig: payoutSig,
      })
      .eq("id", match.id)
      .select("*")
      .single();
    return data as MatchRow;
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    const { data } = await db()
      .from("matches")
      .update({ status: "error", error: `Settlement failed: ${message}` })
      .eq("id", match.id)
      .select("*")
      .single();
    return data as MatchRow;
  }
}
