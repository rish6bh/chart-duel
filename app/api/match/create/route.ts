import { db, claimSignature, publicView, type MatchRow } from "@/lib/server/db";
import { isValidAddress, verifyDeposit } from "@/lib/server/solana";
import { fail, readJson, newId, newToken, errorMessage } from "@/lib/server/http";
import { newPlayerState, WAGER_LAMPORTS } from "@/lib/game";

/** Player 1 has already sent the wager to escrow; check it and open a room. */
export async function POST(req: Request) {
  try {
    const { wallet, sig } = await readJson(req);
    if (!isValidAddress(wallet)) return fail("Invalid wallet address");
    if (typeof sig !== "string" || sig.length < 40) return fail("Missing deposit signature");

    const problem = await verifyDeposit(sig, wallet, WAGER_LAMPORTS);
    if (problem) return fail(problem);
    if (!(await claimSignature(sig))) return fail("This deposit was already used");

    const token = newToken();
    const { data, error } = await db()
      .from("matches")
      .insert({
        id: newId(6),
        status: "waiting",
        wager_lamports: WAGER_LAMPORTS,
        p1_wallet: wallet,
        p1_token: token,
        p1_state: newPlayerState(),
      })
      .select("*")
      .single();
    if (error) return fail(error.message, 500);

    return Response.json({ match: publicView(data as MatchRow), token, seat: "p1" });
  } catch (e) {
    return fail(errorMessage(e), 500);
  }
}
