import "server-only";

/**
 * Current BTC/USD price from Coinbase (works from US servers; Binance.com does not).
 * The server uses this for every fill and for the final settlement, so both
 * players are judged by the same price and nobody can fake one.
 */
export async function btcPrice(): Promise<number> {
  const sources: Array<() => Promise<number>> = [
    async () => {
      const r = await fetch("https://api.exchange.coinbase.com/products/BTC-USD/ticker", {
        cache: "no-store",
        headers: { "User-Agent": "chart-duel" },
      });
      const j = await r.json();
      return Number(j.price);
    },
    async () => {
      const r = await fetch("https://api.coinbase.com/v2/prices/BTC-USD/spot", { cache: "no-store" });
      const j = await r.json();
      return Number(j.data.amount);
    },
  ];
  for (const source of sources) {
    try {
      const p = await source();
      if (Number.isFinite(p) && p > 0) return p;
    } catch {
      // try the next source
    }
  }
  throw new Error("Could not fetch BTC price");
}
