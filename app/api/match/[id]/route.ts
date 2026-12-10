import type { NextRequest } from "next/server";
import { getMatch, publicView } from "@/lib/server/db";
import { settleIfDue } from "@/lib/server/settle";
import { fail, errorMessage } from "@/lib/server/http";

export const dynamic = "force-dynamic";

/** Current match state. Also settles and pays out the match once the timer hits 0:00. */
export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;
    const match = await getMatch(id.toUpperCase());
    if (!match) return fail("Match not found", 404);
    return Response.json(publicView(await settleIfDue(match)));
  } catch (e) {
    return fail(errorMessage(e), 500);
  }
}
