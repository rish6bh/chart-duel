"use client";

import { useState } from "react";
import { ArrowDownRight, ArrowUpRight, Crown, Loader2, X } from "lucide-react";
import { positionPnl, LEVERAGE_OPTIONS, SIZE_OPTIONS, START_CASH, type PlayerState } from "@/lib/game";

export const usd = (n: number) =>
  n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 });
export const pct = (n: number) => `${n >= 0 ? "+" : ""}${n.toFixed(2)}%`;
export const clock = (ms: number) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

/** One player's live balance, P&L and open position. */
export function PlayerCard({
  label,
  subtitle,
  state,
  eq,
  price,
  isMe,
  leading,
  closed,
}: {
  label: string;
  subtitle: string;
  state: PlayerState | null;
  eq: number;
  price: number | null;
  isMe: boolean;
  leading: boolean;
  closed: boolean;
}) {
  const change = ((eq - START_CASH) / START_CASH) * 100;
  const pos = closed ? null : state?.position;
  const posPnl = pos && price ? positionPnl(pos, price) : 0;
  return (
    <div
      className={`rounded-2xl border p-2.5 ${isMe ? "border-violet-500/60 bg-violet-500/10" : "border-white/10 bg-white/[0.03]"}`}
    >
      <div className="flex items-center justify-between text-xs">
        <span className="font-bold">
          {label}
          {isMe && <span className="ml-1 rounded bg-violet-600 px-1 text-[10px]">YOU</span>}
        </span>
        <span className="flex items-center gap-1 text-gray-400">
          {leading && <Crown size={12} className="text-amber-400" />}
          {subtitle || "—"}
        </span>
      </div>
      <div className="mt-1 font-mono text-lg font-black tabular sm:text-xl">{usd(eq)}</div>
      <div className={`font-mono text-sm font-bold tabular ${change >= 0 ? "text-green-400" : "text-red-400"}`}>
        {pct(change)}
      </div>
      <div className="mt-1 min-h-[2.2em] text-[11px] leading-tight text-gray-300">
        {pos ? (
          <>
            <span className={pos.side === "long" ? "text-green-400" : "text-red-400"}>
              {pos.side.toUpperCase()} {pos.leverage}x
            </span>{" "}
            {usd(pos.margin)} @ {pos.entry.toFixed(1)}
            <br />
            <span className={posPnl >= 0 ? "text-green-400" : "text-red-400"}>
              {posPnl >= 0 ? "+" : ""}
              {usd(posPnl)}
            </span>
          </>
        ) : (
          <span className="text-gray-500">{closed ? "All closed at 0:00" : "No position"}</span>
        )}
      </div>
    </div>
  );
}

export type TradeFn = (action: "long" | "short" | "close", pct: number, leverage: number) => Promise<number>;

/** Size / leverage pickers and Long / Short / Close buttons. `onTrade` returns the fill price. */
export function TradeControls({
  state,
  disabled,
  onTrade,
}: {
  state: PlayerState | null;
  disabled: boolean;
  onTrade: TradeFn;
}) {
  const [size, setSize] = useState<number>(0.5);
  const [lev, setLev] = useState<number>(5);
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null);

  const send = async (action: "long" | "short" | "close") => {
    setBusy(action);
    setNote(null);
    try {
      const fill = await onTrade(action, size, lev);
      setNote({
        text: action === "close" ? `Closed @ ${fill.toFixed(2)}` : `${action.toUpperCase()} filled @ ${fill.toFixed(2)}`,
      });
    } catch (e) {
      setNote({ text: e instanceof Error ? e.message : String(e), bad: true });
    } finally {
      setBusy(null);
    }
  };

  const off = disabled || !!busy;
  const chip = (active: boolean) =>
    `flex-1 rounded-lg py-2 text-sm font-bold ${active ? "bg-white text-black" : "bg-white/5 text-gray-300"}`;

  return (
    <div className="flex flex-col gap-2 rounded-2xl border border-white/10 bg-white/[0.03] p-2.5">
      <div className="flex items-center gap-2">
        <span className="w-14 text-xs text-gray-400">Size</span>
        {SIZE_OPTIONS.map((s) => (
          <button key={s} onClick={() => setSize(s)} className={chip(size === s)}>
            {s * 100}%
          </button>
        ))}
      </div>
      <div className="flex items-center gap-2">
        <span className="w-14 text-xs text-gray-400">Leverage</span>
        {LEVERAGE_OPTIONS.map((l) => (
          <button key={l} onClick={() => setLev(l)} className={chip(lev === l)}>
            {l}x
          </button>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-2">
        <button
          onClick={() => send("long")}
          disabled={off}
          className="flex items-center justify-center gap-1 rounded-xl bg-green-600 py-4 text-lg font-black disabled:opacity-40"
        >
          {busy === "long" ? <Loader2 className="animate-spin" /> : <ArrowUpRight />} LONG
        </button>
        <button
          onClick={() => send("short")}
          disabled={off}
          className="flex items-center justify-center gap-1 rounded-xl bg-red-600 py-4 text-lg font-black disabled:opacity-40"
        >
          {busy === "short" ? <Loader2 className="animate-spin" /> : <ArrowDownRight />} SHORT
        </button>
      </div>
      <button
        onClick={() => send("close")}
        disabled={off || !state?.position}
        className="flex items-center justify-center gap-1 rounded-xl bg-white/10 py-3 font-bold disabled:opacity-30"
      >
        {busy === "close" ? <Loader2 className="animate-spin" size={18} /> : <X size={18} />} Close position
      </button>
      <p className={`min-h-[1.25rem] text-center text-xs ${note?.bad ? "text-red-300" : "text-gray-400"}`}>
        {note?.text ??
          `Uses ${size * 100}% of free cash (${usd((state?.cash ?? 0) * size)}) at ${lev}x. Opening the other side flips you.`}
      </p>
    </div>
  );
}
