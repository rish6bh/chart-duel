import type { NextRequest } from "next/server";
import { db, getMatch, publicView, whichPlayer, type MatchRow } from "@/lib/server/db";
import { btcPrice } from "@/lib/server/price";
import { fail, readJson, errorMessage } from "@/lib/server/http";
import { applyTrade, type PlayerState, type TradeAction } from "@/lib/game";

/** Long / Short / Close. The server picks the fill price, so nobody can fake one. */
export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;
    const body = await readJson(req);
    const match = await getMatch(id.toUpperCase());
    if (!match) return fail("Match not found", 404);

    const seat = whichPlayer(match, body.token);
    if (!seat) return fail("You are not a player in this match", 403);
    if (match.status !== "live" || !match.start_at || !match.ends_at) return fail("Match is not live");

    const now = Date.now();
    if (now < Date.parse(match.start_at)) return fail("Round has not started yet");
    if (now >= Date.parse(match.ends_at)) return fail("Round is over");

    let trade: TradeAction;
    if (body.action === "close") trade = { action: "close" };
    else if (body.action === "long" || body.action === "short")
      trade = { action: body.action, pct: Number(body.pct), leverage: Number(body.leverage) };
    else return fail("Unknown action");

    const price = await btcPrice();
    const current = (seat === "p1" ? match.p1_state : match.p2_state) as PlayerState;
    const result = applyTrade(current, trade, price, now);
    if (!result.ok) return fail(result.error);

    // Only save if nothing changed since we read it (stops double-taps from overwriting each other).
    const stateCol = `${seat}_state`;
    const revCol = `${seat}_rev`;
    const rev = seat === "p1" ? match.p1_rev : match.p2_rev;
    const { data } = await db()
      .from("matches")
      .update({ [stateCol]: result.state, [revCol]: rev + 1 })
      .eq("id", match.id)
      .eq(revCol, rev)
      .eq("status", "live")
      .select("*")
      .maybeSingle();
    if (!data) return fail("Trade conflicted with another one, tap again", 409);

    return Response.json({ match: publicView(data as MatchRow), fillPrice: price });
  } catch (e) {
    return fail(errorMessage(e), 500);
  }
}
