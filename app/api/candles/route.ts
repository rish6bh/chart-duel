import { fail } from "@/lib/server/http";

export const dynamic = "force-dynamic";

/** Last ~2 hours of 1-minute BTC/USD candles from Coinbase, oldest first. */
export async function GET() {
  try {
    const r = await fetch("https://api.exchange.coinbase.com/products/BTC-USD/candles?granularity=60", {
      cache: "no-store",
      headers: { "User-Agent": "chart-duel" },
    });
    // Coinbase format: [time, low, high, open, close, volume], newest first
    const rows = (await r.json()) as number[][];
    const candles = rows
      .slice(0, 120)
      .map(([time, low, high, open, close]) => ({ time, open, high, low, close }))
      .reverse();
    return Response.json(candles);
  } catch {
    return fail("Could not load candles", 502);
  }
}
