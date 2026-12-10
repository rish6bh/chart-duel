// Shared game rules. Used by the server (the source of truth) and by the
// browser (to show live P&L between server updates).

export const START_CASH = 10_000;
export const COUNTDOWN_MS = 5_000;
export const ROUND_MS = 3 * 60 * 1000;
export const WAGER_SOL = 0.05;
export const WAGER_LAMPORTS = Math.round(WAGER_SOL * 1_000_000_000);
export const WINNER_SHARE = 0.95; // winner gets 95% of the pot, 5% to treasury
export const SIZE_OPTIONS = [0.25, 0.5, 1] as const;
export const LEVERAGE_OPTIONS = [1, 5, 10] as const;

export type Side = "long" | "short";

export type Position = {
  side: Side;
  entry: number; // BTC price when opened
  margin: number; // dollars put up
  leverage: number;
  openedAt: number;
};

export type PlayerState = {
  cash: number; // free cash, not counting money locked in a position
  position: Position | null;
  trades: number;
  lastFill: { action: string; price: number; at: number; pnl?: number } | null;
};

export function newPlayerState(): PlayerState {
  return { cash: START_CASH, position: null, trades: 0, lastFill: null };
}

/** Profit or loss of an open position at `price`. A loss can never exceed the margin (that is a liquidation). */
export function positionPnl(pos: Position, price: number): number {
  const direction = pos.side === "long" ? 1 : -1;
  const raw = pos.margin * pos.leverage * ((price - pos.entry) / pos.entry) * direction;
  return Math.max(raw, -pos.margin);
}

/** Total account value: free cash + margin + unrealized P&L. */
export function equity(state: PlayerState, price: number): number {
  if (!state.position) return state.cash;
  return state.cash + state.position.margin + positionPnl(state.position, price);
}

export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function closeInto(state: PlayerState, price: number, now: number): PlayerState {
  if (!state.position) return state;
  const pnl = positionPnl(state.position, price);
  return {
    cash: round2(state.cash + state.position.margin + pnl),
    position: null,
    trades: state.trades + 1,
    lastFill: { action: "close", price, at: now, pnl: round2(pnl) },
  };
}

export type TradeAction =
  | { action: "close" }
  | { action: Side; pct: number; leverage: number };

/**
 * Apply a trade at `price`. Opening a new position while one is open
 * closes the old one first (so tapping Short while Long flips you).
 */
export function applyTrade(
  state: PlayerState,
  trade: TradeAction,
  price: number,
  now: number,
): { ok: true; state: PlayerState } | { ok: false; error: string } {
  if (trade.action === "close") {
    if (!state.position) return { ok: false, error: "No open position" };
    return { ok: true, state: closeInto(state, price, now) };
  }

  if (!SIZE_OPTIONS.includes(trade.pct as (typeof SIZE_OPTIONS)[number])) {
    return { ok: false, error: "Invalid size" };
  }
  if (!LEVERAGE_OPTIONS.includes(trade.leverage as (typeof LEVERAGE_OPTIONS)[number])) {
    return { ok: false, error: "Invalid leverage" };
  }

  const flat = closeInto(state, price, now);
  const margin = round2(flat.cash * trade.pct);
  if (margin < 1) return { ok: false, error: "Not enough cash" };

  return {
    ok: true,
    state: {
      cash: round2(flat.cash - margin),
      position: { side: trade.action, entry: price, margin, leverage: trade.leverage, openedAt: now },
      trades: flat.trades + 1,
      lastFill: { action: trade.action, price, at: now },
    },
  };
}

/** Close everything at the final price and return final equity. */
export function finalEquity(state: PlayerState, price: number): number {
  return round2(equity(state, price));
}
