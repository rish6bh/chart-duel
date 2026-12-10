import type { NextRequest } from "next/server";
import { getMatch, publicView, updateMatch, whichPlayer } from "@/lib/server/db";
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
    const data =
      seat === "p1"
        ? await updateMatch(match.id, { p1_state: result.state, p1_rev: match.p1_rev + 1 }, { status: "live", p1_rev: match.p1_rev })
        : await updateMatch(match.id, { p2_state: result.state, p2_rev: match.p2_rev + 1 }, { status: "live", p2_rev: match.p2_rev });
    if (!data) return fail("Trade conflicted with another one, tap again", 409);

    return Response.json({ match: publicView(data), fillPrice: price });
  } catch (e) {
    return fail(errorMessage(e), 500);
  }
}
