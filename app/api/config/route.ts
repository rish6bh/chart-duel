import { escrowKeypair, treasuryAddress } from "@/lib/server/solana";
import { fail, errorMessage } from "@/lib/server/http";
import { WAGER_LAMPORTS } from "@/lib/game";

export const dynamic = "force-dynamic";

/** Public settings the browser needs: where to send the wager and how much. */
export async function GET() {
  try {
    return Response.json({
      escrow: escrowKeypair().publicKey.toBase58(),
      treasury: treasuryAddress()?.toBase58() ?? null,
      wagerLamports: WAGER_LAMPORTS,
    });
  } catch (e) {
    return fail(errorMessage(e), 500);
  }
}
