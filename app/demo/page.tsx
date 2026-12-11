"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Bot, Play, RotateCcw, Timer, Trophy } from "lucide-react";
import PriceChart, { type EntryLine } from "@/components/PriceChart";
import { PlayerCard, TradeControls, clock, pct, usd } from "@/components/DuelParts";
import { useBtcFeed } from "@/lib/client/useBtcFeed";
import {
  applyTrade,
  equity,
  finalEquity,
  newPlayerState,
  positionPnl,
  LEVERAGE_OPTIONS,
  SIZE_OPTIONS,
  START_CASH,
  type PlayerState,
} from "@/lib/game";

/**
 * Practice mode: you vs. a bot on the same live BTC chart.
 * Everything runs in your browser. No wallet, no SOL, nothing saved on a server.
 */

type Phase = "ready" | "countdown" | "live" | "done";
type Level = "easy" | "hard";

const COUNTDOWN = 3_000;
const LENGTHS = [
  { label: "1 min", ms: 60_000 },
  { label: "3 min", ms: 180_000 },
];
const BEST_KEY = "duel:demo-best";

const pick = <T,>(xs: readonly T[]) => xs[Math.floor(Math.random() * xs.length)];

function loadBest(): number | null {
  try {
    const v = localStorage.getItem(BEST_KEY);
    return v === null ? null : Number(v);
  } catch {
    return null;
  }
}
function saveBest(v: number) {
  try {
    localStorage.setItem(BEST_KEY, String(v));
  } catch {
    // private browsing: best score only lasts this visit
  }
}

export default function DemoPage() {
  const feed = useBtcFeed();
  const [phase, setPhase] = useState<Phase>("ready");
  const [lengthMs, setLengthMs] = useState(LENGTHS[1].ms);
  const [level, setLevel] = useState<Level>("easy");
  const [startAt, setStartAt] = useState(0);
  const [endsAt, setEndsAt] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const [me, setMe] = useState<PlayerState>(newPlayerState);
  const [bot, setBot] = useState<PlayerState>(newPlayerState);
  const [finalPrice, setFinalPrice] = useState<number | null>(null);
  const [best, setBest] = useState<number | null>(null);
  const [newBest, setNewBest] = useState(false);

  // Refs so timers always see the latest values.
  const priceRef = useRef<number | null>(null);
  const meRef = useRef(me);
  const botRef = useRef(bot);
  useEffect(() => {
    priceRef.current = feed.price;
  }, [feed.price]);
  useEffect(() => {
    meRef.current = me;
  }, [me]);
  useEffect(() => {
    botRef.current = bot;
  }, [bot]);

  useEffect(() => {
    const t = setTimeout(() => setBest(loadBest()), 0);
    return () => clearTimeout(t);
  }, []);

  // Clock.
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(t);
  }, []);

  const start = () => {
    if (!priceRef.current) return;
    const s = Date.now() + COUNTDOWN;
    setMe(newPlayerState());
    setBot(newPlayerState());
    setFinalPrice(null);
    setNewBest(false);
    setStartAt(s);
    setEndsAt(s + lengthMs);
    setPhase("countdown");
  };

  // Countdown → live → done.
  useEffect(() => {
    if (phase === "countdown" && now >= startAt) {
      const t = setTimeout(() => setPhase("live"), 0);
      return () => clearTimeout(t);
    }
    if (phase === "live" && now >= endsAt) {
      const t = setTimeout(() => {
        const p = priceRef.current ?? 0;
        const mine = finalEquity(meRef.current, p);
        setFinalPrice(p);
        setPhase("done");
        const ret = ((mine - START_CASH) / START_CASH) * 100;
        const prev = loadBest();
        if (prev === null || ret > prev) {
          saveBest(ret);
          setBest(ret);
          setNewBest(true);
        }
      }, 0);
      return () => clearTimeout(t);
    }
  }, [phase, now, startAt, endsAt]);

  // The bot. Checks once a second.
  // Easy: picks a random side and size, holds for a random time.
  // Hard: follows the recent trend, takes profit and cuts losses.
  useEffect(() => {
    if (phase !== "live") return;
    const prices: number[] = [];
    let holdUntil = 0;
    let nextLookAt = Date.now() + 2_000 + Math.random() * 4_000;

    const t = setInterval(() => {
      const p = priceRef.current;
      if (!p) return;
      prices.push(p);
      if (prices.length > 30) prices.shift();
      const nowMs = Date.now();
      const state = botRef.current;
      const pos = state.position;

      const act = (action: "long" | "short" | "close") => {
        const trade =
          action === "close"
            ? ({ action } as const)
            : ({ action, pct: level === "hard" ? 0.5 : pick(SIZE_OPTIONS), leverage: pick(LEVERAGE_OPTIONS) } as const);
        const r = applyTrade(botRef.current, trade, p, nowMs);
        if (r.ok) {
          botRef.current = r.state;
          setBot(r.state);
        }
      };

      if (pos) {
        const gain = positionPnl(pos, p) / pos.margin; // share of margin won or lost
        const timeUp = nowMs >= holdUntil;
        const hardExit = level === "hard" && (gain > 0.04 || gain < -0.025);
        if (timeUp || hardExit) {
          act("close");
          nextLookAt = nowMs + 2_000 + Math.random() * 5_000;
        }
        return;
      }

      if (nowMs < nextLookAt || prices.length < 6) return;
      let side: "long" | "short";
      if (level === "hard") {
        const move = (p - prices[0]) / prices[0];
        if (Math.abs(move) < 0.00005) return; // no clear trend yet, wait
        side = move > 0 ? "long" : "short";
      } else {
        side = Math.random() < 0.5 ? "long" : "short";
      }
      act(side);
      holdUntil = nowMs + (level === "hard" ? 20_000 + Math.random() * 25_000 : 8_000 + Math.random() * 30_000);
    }, 1000);

    return () => clearInterval(t);
  }, [phase, level]);

  const trade = useCallback(async (action: "long" | "short" | "close", size: number, lev: number) => {
    const p = priceRef.current;
    if (!p) throw new Error("Waiting for the price feed…");
    const t = action === "close" ? ({ action } as const) : ({ action, pct: size, leverage: lev } as const);
    const r = applyTrade(meRef.current, t, p, Date.now());
    if (!r.ok) throw new Error(r.error);
    meRef.current = r.state;
    setMe(r.state);
    return p;
  }, []);

  const done = phase === "done";
  const price = done && finalPrice ? finalPrice : feed.price;
  const meEq = price ? (done ? finalEquity(me, price) : equity(me, price)) : START_CASH;
  const botEq = price ? (done ? finalEquity(bot, price) : equity(bot, price)) : START_CASH;

  const lines = useMemo(() => {
    if (done) return [];
    const out: EntryLine[] = [];
    if (me.position)
      out.push({
        price: me.position.entry,
        color: me.position.side === "long" ? "#22c55e" : "#ef4444",
        title: `YOU ${me.position.side.toUpperCase()} ${me.position.leverage}x`,
      });
    if (bot.position)
      out.push({
        price: bot.position.entry,
        color: bot.position.side === "long" ? "#22c55e" : "#ef4444",
        title: `BOT ${bot.position.side.toUpperCase()} ${bot.position.leverage}x`,
        dashed: true,
      });
    return out;
  }, [me.position, bot.position, done]);

  const timeLeft = phase === "ready" ? lengthMs : endsAt - now;
  const urgent = phase === "live" && timeLeft < 15_000;
  const chip = (active: boolean) =>
    `flex-1 rounded-lg py-2 text-sm font-bold ${active ? "bg-white text-black" : "bg-white/5 text-gray-300"}`;

  return (
    <main className="mx-auto flex min-h-dvh max-w-3xl flex-col gap-2 px-2 pb-4 pt-2">
      {/* Timer */}
      <div className="flex items-center justify-between rounded-2xl border border-white/10 bg-white/[0.03] px-3 py-2">
        <Link href="/" className="text-xs text-gray-400">
          ← Home
          <span className="ml-1 rounded bg-sky-500/20 px-1.5 py-0.5 text-[10px] font-bold text-sky-300">PRACTICE</span>
        </Link>
        <div
          className={`flex items-center gap-2 font-mono text-3xl font-black tabular ${urgent ? "animate-pulse text-red-400" : ""}`}
        >
          <Timer size={22} />
          {phase === "countdown" ? clock(lengthMs) : clock(timeLeft)}
        </div>
        <div className="text-right text-xs">
          <div className="text-gray-400">BTC/USD</div>
          <div className="font-mono font-bold tabular">{price ? price.toFixed(2) : "…"}</div>
        </div>
      </div>

      {/* Scoreboard */}
      <div className="grid grid-cols-2 gap-2">
        <PlayerCard
          label="You"
          subtitle="Practice"
          state={me}
          eq={meEq}
          price={price}
          isMe
          leading={phase !== "ready" && meEq > botEq}
          closed={done}
        />
        <PlayerCard
          label="Bot"
          subtitle={level === "hard" ? "Hard" : "Easy"}
          state={bot}
          eq={botEq}
          price={price}
          isMe={false}
          leading={phase !== "ready" && botEq > meEq}
          closed={done}
        />
      </div>

      {/* Chart */}
      <div className="relative h-[42dvh] min-h-[260px] overflow-hidden rounded-2xl border border-white/10 bg-black/30">
        <PriceChart history={feed.history} last={feed.last} lines={lines} />
        {!feed.live && (
          <span className="absolute left-2 top-2 rounded bg-amber-500/20 px-2 py-0.5 text-[10px] text-amber-300">
            connecting to live price…
          </span>
        )}
        {phase === "countdown" && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/70 backdrop-blur-sm">
            <p className="text-sm uppercase tracking-widest text-gray-300">Starts in</p>
            <p className="text-8xl font-black tabular">{Math.max(1, Math.ceil((startAt - now) / 1000))}</p>
          </div>
        )}
      </div>

      {phase === "ready" && (
        <div className="flex flex-col gap-3 rounded-2xl border border-white/10 bg-white/[0.03] p-3">
          <div className="flex items-center gap-2">
            <Bot size={20} className="text-sky-300" />
            <div>
              <p className="font-bold">Practice vs. a bot</p>
              <p className="text-xs text-gray-400">Live BTC price, $10,000 paper cash. No wallet or SOL needed.</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className="w-14 text-xs text-gray-400">Length</span>
            {LENGTHS.map((l) => (
              <button key={l.ms} onClick={() => setLengthMs(l.ms)} className={chip(lengthMs === l.ms)}>
                {l.label}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2">
            <span className="w-14 text-xs text-gray-400">Bot</span>
            <button onClick={() => setLevel("easy")} className={chip(level === "easy")}>
              Easy
            </button>
            <button onClick={() => setLevel("hard")} className={chip(level === "hard")}>
              Hard
            </button>
          </div>
          <button
            onClick={start}
            disabled={!feed.price}
            className="flex items-center justify-center gap-2 rounded-xl bg-sky-600 py-4 text-lg font-black disabled:opacity-40"
          >
            <Play size={20} /> {feed.price ? "Start practice" : "Loading price…"}
          </button>
          {best !== null && <p className="text-center text-xs text-gray-400">Your best: {pct(best)}</p>}
        </div>
      )}

      {(phase === "countdown" || phase === "live") && (
        <TradeControls state={me} disabled={phase !== "live"} onTrade={trade} />
      )}

      {done && (
        <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 text-center">
          <h2
            className={`text-3xl font-black ${meEq > botEq ? "text-green-400" : meEq < botEq ? "text-red-400" : ""}`}
          >
            {meEq > botEq ? "🏆 You beat the bot!" : meEq < botEq ? "The bot won" : "Draw"}
          </h2>
          <p className="mt-1 text-sm text-gray-300">
            You {usd(meEq)} ({pct(((meEq - START_CASH) / START_CASH) * 100)}) · Bot {usd(botEq)} (
            {pct(((botEq - START_CASH) / START_CASH) * 100)})
          </p>
          {newBest && (
            <p className="mt-1 flex items-center justify-center gap-1 text-sm font-bold text-amber-300">
              <Trophy size={14} /> New personal best!
            </p>
          )}
          <p className="mt-1 text-xs text-gray-500">Settled at BTC {finalPrice?.toFixed(2)}</p>
          <div className="mt-4 grid grid-cols-2 gap-2">
            <button
              onClick={() => setPhase("ready")}
              className="flex items-center justify-center gap-2 rounded-xl bg-sky-600 py-3 font-bold"
            >
              <RotateCcw size={18} /> Play again
            </button>
            <Link href="/" className="flex items-center justify-center rounded-xl bg-violet-600 py-3 font-bold">
              Real 1v1
            </Link>
          </div>
        </div>
      )}
    </main>
  );
}
