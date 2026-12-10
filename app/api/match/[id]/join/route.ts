import type { NextRequest } from "next/server";
import { claimSignature, getMatch, publicView, updateMatch } from "@/lib/server/db";
import { isValidAddress, payOut, verifyDeposit } from "@/lib/server/solana";
import { fail, readJson, newToken, errorMessage } from "@/lib/server/http";
import { COUNTDOWN_MS, ROUND_MS, newPlayerState } from "@/lib/game";

/** Player 2 has sent the wager; check it, take the second seat and start the countdown. */
export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;
    const { wallet, sig } = await readJson(req);
    if (!isValidAddress(wallet)) return fail("Invalid wallet address");
    if (typeof sig !== "string" || sig.length < 40) return fail("Missing deposit signature");

    const match = await getMatch(id.toUpperCase());
    if (!match) return fail("Match not found", 404);

    const problem = await verifyDeposit(sig, wallet, Number(match.wager_lamports));
    if (problem) return fail(problem);
    if (!(await claimSignature(sig))) return fail("This deposit was already used");

    const startAt = Date.now() + COUNTDOWN_MS;
    const token = newToken();
    const data = await updateMatch(
      match.id,
      {
        status: "live",
        p2_wallet: wallet,
        p2_token: token,
        p2_state: newPlayerState(),
        start_at: new Date(startAt).toISOString(),
        ends_at: new Date(startAt + ROUND_MS).toISOString(),
      },
      { status: "waiting", p2_wallet_null: true },
    );

    if (!data) {
      // Someone else got the seat first (or P1 cancelled). Send this deposit back.
      const refundSig = await payOut([[wallet, Number(match.wager_lamports)]]);
      return fail(`Match is no longer open. Your deposit was refunded (tx ${refundSig.slice(0, 8)}…).`, 409);
    }

    return Response.json({ match: publicView(data), token, seat: "p2" });
  } catch (e) {
    return fail(errorMessage(e), 500);
  }
}
