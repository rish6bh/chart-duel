import type { NextRequest } from "next/server";
import { getMatch, publicView, updateMatch, whichPlayer } from "@/lib/server/db";
import { payOut } from "@/lib/server/solana";
import { fail, readJson, errorMessage } from "@/lib/server/http";

/** Player 1 can cancel before anyone joins and get the wager back. */
export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;
    const { token } = await readJson(req);
    const match = await getMatch(id.toUpperCase());
    if (!match) return fail("Match not found", 404);
    if (whichPlayer(match, token) !== "p1") return fail("Only the match creator can cancel", 403);

    const data = await updateMatch(match.id, { status: "cancelled" }, { status: "waiting" });
    if (!data) return fail("Match can no longer be cancelled");

    const refundSig = await payOut([[match.p1_wallet, Number(match.wager_lamports)]]);
    const updated = await updateMatch(match.id, { payout_sig: refundSig });
    return Response.json({ match: publicView(updated ?? data) });
  } catch (e) {
    return fail(errorMessage(e), 500);
  }
}
