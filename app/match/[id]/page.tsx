"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import {
  ArrowDownRight,
  ArrowUpRight,
  Check,
  Copy,
  Crown,
  ExternalLink,
  Loader2,
  Share2,
  Timer,
  X,
  XCircle,
} from "lucide-react";
import PriceChart, { type EntryLine } from "@/components/PriceChart";
import WalletBar from "@/components/WalletBar";
import { api, loadSeat, saveSeat, type PublicMatch, type Seat } from "@/lib/client/api";
import { explorerTx, sendWager, shortAddr, toSol } from "@/lib/client/solana";
import { useBtcFeed } from "@/lib/client/useBtcFeed";
import {
  equity,
  positionPnl,
  LEVERAGE_OPTIONS,
  SIZE_OPTIONS,
  START_CASH,
  WINNER_SHARE,
  type PlayerState,
} from "@/lib/game";

const usd = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 });
const pct = (n: number) => `${n >= 0 ? "+" : ""}${n.toFixed(2)}%`;
const clock = (ms: number) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

export default function MatchPage() {
  const params = useParams<{ id: string }>();
  const id = String(params.id).toUpperCase();

  const [match, setMatch] = useState<PublicMatch | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  // Your seat (if any) is remembered on this device. The first screen is always a loader, so reading it here is safe.
  const [seatInfo, setSeatInfo] = useState<{ token: string; seat: Seat } | null>(() => loadSeat(id));
  const [now, setNow] = useState(() => Date.now());
  const offsetRef = useRef(0); // server clock minus phone clock
  const feed = useBtcFeed();


  const applyMatch = useCallback((m: PublicMatch) => {
    offsetRef.current = m.serverNow - Date.now();
    setMatch(m);
  }, []);

  // Poll the server once a second for both players' state.
  const done = match && ["finished", "cancelled", "error"].includes(match.status);
  useEffect(() => {
    if (done) return;
    let stop = false;
    const tick = async () => {
      try {
        const m = await api.getMatch(id);
        if (!stop) {
          applyMatch(m);
          setLoadError(null);
        }
      } catch (e) {
        if (!stop) setLoadError(e instanceof Error ? e.message : String(e));
      }
    };
    tick();
    const t = setInterval(tick, 1000);
    return () => {
      stop = true;
      clearInterval(t);
    };
  }, [id, done, applyMatch]);

  // Smooth clock, synced to the server.
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now() + offsetRef.current), 200);
    return () => clearInterval(t);
  }, []);

  if (!match) {
    return (
      <Shell>
        {loadError ? (
          <Card>
            <p className="text-red-300">{loadError}</p>
            <Link href="/" className="mt-3 inline-block text-violet-300 underline">
              Back home
            </Link>
          </Card>
        ) : (
          <div className="flex justify-center py-20">
            <Loader2 className="animate-spin" />
          </div>
        )}
      </Shell>
    );
  }

  const mySeat = seatInfo?.seat ?? null;

  if (match.status === "waiting") {
    return (
      <Shell>
        {mySeat === "p1" ? (
          <InvitePanel match={match} token={seatInfo!.token} onUpdate={applyMatch} />
        ) : (
          <JoinPanel
            match={match}
            onJoined={(m, token, seat) => {
              saveSeat(m.id, { token, seat });
              setSeatInfo({ token, seat });
              applyMatch(m);
            }}
          />
        )}
      </Shell>
    );
  }

  if (match.status === "cancelled") {
    return (
      <Shell>
        <Card>
          <h2 className="text-xl font-bold">Match cancelled</h2>
          <p className="mt-1 text-sm text-gray-400">The wager was refunded.</p>
          {match.payoutSig && <TxLink sig={match.payoutSig} label="View refund" />}
          <Link href="/" className="mt-4 block rounded-xl bg-violet-600 py-3 text-center font-bold">
            New match
          </Link>
        </Card>
      </Shell>
    );
  }

  return <Arena match={match} now={now} feed={feed} seatInfo={seatInfo} onUpdate={applyMatch} />;
}

/* ---------------------------------- Game ---------------------------------- */

function Arena({
  match,
  now,
  feed,
  seatInfo,
  onUpdate,
}: {
  match: PublicMatch;
  now: number;
  feed: ReturnType<typeof useBtcFeed>;
  seatInfo: { token: string; seat: Seat } | null;
  onUpdate: (m: PublicMatch) => void;
}) {
  const mySeat = seatInfo?.seat ?? null;
  const startAt = match.startAt ?? 0;
  const endsAt = match.endsAt ?? 0;
  const beforeStart = now < startAt;
  const finished = match.status === "finished";
  const timeUp = now >= endsAt;
  const price = finished && match.finalPrice ? match.finalPrice : feed.price;

  const p1Eq = finished && match.p1Final != null ? match.p1Final : price ? equity(match.p1.state, price) : START_CASH;
  const p2Eq =
    finished && match.p2Final != null
      ? match.p2Final
      : price && match.p2?.state
        ? equity(match.p2.state, price)
        : START_CASH;

  const lines = useMemo(() => {
    const out: EntryLine[] = [];
    if (finished) return out;
    const add = (s: PlayerState | null | undefined, who: Seat) => {
      if (!s?.position) return;
      const me = who === mySeat;
      out.push({
        price: s.position.entry,
        color: s.position.side === "long" ? "#22c55e" : "#ef4444",
        title: `${me ? "YOU" : who.toUpperCase()} ${s.position.side.toUpperCase()} ${s.position.leverage}x`,
        dashed: !me,
      });
    };
    add(match.p1.state, "p1");
    add(match.p2?.state, "p2");
    return out;
  }, [match.p1.state, match.p2?.state, mySeat, finished]);

  const timeLeft = endsAt - now;
  const urgent = !beforeStart && timeLeft < 30_000 && !timeUp;

  return (
    <main className="mx-auto flex min-h-dvh max-w-3xl flex-col gap-2 px-2 pb-4 pt-2">
      {/* Timer */}
      <div className="flex items-center justify-between rounded-2xl border border-white/10 bg-white/[0.03] px-3 py-2">
        <Link href="/" className="text-xs text-gray-400">
          ← Room {match.id}
        </Link>
        <div
          className={`flex items-center gap-2 font-mono text-3xl font-black tabular ${urgent ? "animate-pulse text-red-400" : ""}`}
        >
          <Timer size={22} />
          {beforeStart ? "3:00" : clock(timeLeft)}
        </div>
        <div className="text-right text-xs">
          <div className="text-gray-400">BTC/USD</div>
          <div className="font-mono font-bold tabular">{price ? price.toFixed(2) : "…"}</div>
        </div>
      </div>

      {/* Scoreboard */}
      <div className="grid grid-cols-2 gap-2">
        <PlayerCard
          label="P1"
          wallet={match.p1.wallet}
          state={match.p1.state}
          eq={p1Eq}
          price={price}
          isMe={mySeat === "p1"}
          leading={p1Eq > p2Eq}
          closed={finished}
        />
        <PlayerCard
          label="P2"
          wallet={match.p2?.wallet ?? ""}
          state={match.p2?.state ?? null}
          eq={p2Eq}
          price={price}
          isMe={mySeat === "p2"}
          leading={p2Eq > p1Eq}
          closed={finished}
        />
      </div>

      {/* Chart */}
      <div className="relative h-[42dvh] min-h-[260px] overflow-hidden rounded-2xl border border-white/10 bg-black/30">
        <PriceChart history={feed.history} last={feed.last} lines={lines} />
        {!feed.live && (
          <span className="absolute left-2 top-2 rounded bg-amber-500/20 px-2 py-0.5 text-[10px] text-amber-300">
            reconnecting feed…
          </span>
        )}
        {beforeStart && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/70 backdrop-blur-sm">
            <p className="text-sm uppercase tracking-widest text-gray-300">Duel starts in</p>
            <p className="text-8xl font-black tabular">{Math.max(1, Math.ceil((startAt - now) / 1000))}</p>
          </div>
        )}
        {!beforeStart && timeUp && !finished && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/70 backdrop-blur-sm">
            <Loader2 className="animate-spin" size={32} />
            <p className="font-bold">Time&apos;s up! Closing positions & paying the winner…</p>
          </div>
        )}
      </div>

      {finished || match.status === "error" ? (
        <Results match={match} mySeat={mySeat} />
      ) : mySeat ? (
        <Controls
          match={match}
          token={seatInfo!.token}
          state={(mySeat === "p1" ? match.p1.state : match.p2?.state) ?? null}
          disabled={beforeStart || timeUp}
          onUpdate={onUpdate}
        />
      ) : (
        <Card>
          <p className="text-center text-sm text-gray-400">You&apos;re watching this duel as a spectator.</p>
        </Card>
      )}
    </main>
  );
}

function PlayerCard({
  label,
  wallet,
  state,
  eq,
  price,
  isMe,
  leading,
  closed,
}: {
  closed: boolean;
  label: string;
  wallet: string;
  state: PlayerState | null;
  eq: number;
  price: number | null;
  isMe: boolean;
  leading: boolean;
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
          {wallet ? shortAddr(wallet) : "—"}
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

function Controls({
  match,
  token,
  state,
  disabled,
  onUpdate,
}: {
  match: PublicMatch;
  token: string;
  state: PlayerState | null;
  disabled: boolean;
  onUpdate: (m: PublicMatch) => void;
}) {
  const [size, setSize] = useState<number>(0.5);
  const [lev, setLev] = useState<number>(5);
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null);

  const send = async (action: "long" | "short" | "close") => {
    setBusy(action);
    setNote(null);
    try {
      const r = await api.trade(match.id, token, action, size, lev);
      onUpdate(r.match);
      setNote({
        text: action === "close" ? `Closed @ ${r.fillPrice.toFixed(2)}` : `${action.toUpperCase()} filled @ ${r.fillPrice.toFixed(2)}`,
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

function Results({ match, mySeat }: { match: PublicMatch; mySeat: Seat | null }) {
  if (match.status === "error") {
    return (
      <Card>
        <p className="font-bold text-red-300">Something went wrong settling this match.</p>
        <p className="mt-1 text-xs text-gray-400">{match.error}</p>
      </Card>
    );
  }
  const pot = toSol(match.wagerLamports * 2);
  const tie = match.winner === "tie";
  const iWon = match.winner === mySeat;
  return (
    <Card>
      <div className="text-center">
        {tie ? (
          <h2 className="text-2xl font-black">It&apos;s a draw — wagers refunded</h2>
        ) : mySeat ? (
          <h2 className={`text-3xl font-black ${iWon ? "text-green-400" : "text-red-400"}`}>
            {iWon ? "🏆 You won!" : "You lost"}
          </h2>
        ) : (
          <h2 className="text-2xl font-black">{match.winner?.toUpperCase()} wins!</h2>
        )}
        {!tie && (
          <p className="mt-1 text-sm text-gray-300">
            Winner received {(pot * WINNER_SHARE).toFixed(3)} Devnet SOL ({WINNER_SHARE * 100}% of the {pot} SOL pot)
          </p>
        )}
        <p className="mt-1 text-xs text-gray-400">
          Settled at BTC {match.finalPrice?.toFixed(2)} · P1 {usd(match.p1Final ?? 0)} vs P2 {usd(match.p2Final ?? 0)}
        </p>
        {match.payoutSig && <TxLink sig={match.payoutSig} label="View payout on Solana Explorer" />}
        <Link href="/" className="mt-4 block rounded-xl bg-violet-600 py-3 text-center font-bold">
          Play again
        </Link>
      </div>
    </Card>
  );
}

/* --------------------------------- Lobby ---------------------------------- */

function InvitePanel({
  match,
  token,
  onUpdate,
}: {
  match: PublicMatch;
  token: string;
  onUpdate: (m: PublicMatch) => void;
}) {
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const link = typeof window !== "undefined" ? `${window.location.origin}/match/${match.id}` : "";

  const share = async () => {
    const text = `1v1 me on Chart Duel (${toSol(match.wagerLamports)} Devnet SOL). Room ${match.id}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: "Chart Duel", text, url: link });
        return;
      }
    } catch {
      // user closed the share sheet
      return;
    }
    copy();
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("Couldn't copy — press and hold the link to copy it.");
    }
  };
  const cancel = async () => {
    setBusy(true);
    setError(null);
    try {
      onUpdate((await api.cancel(match.id, token)).match);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <p className="text-xs uppercase tracking-widest text-gray-400">Room code</p>
      <p className="font-mono text-5xl font-black tracking-[0.2em]">{match.id}</p>
      <p className="mt-3 text-sm text-gray-300">
        Your {toSol(match.wagerLamports)} SOL is locked in. Send this link to your friend — the duel starts 5 seconds
        after they deposit.
      </p>
      <div className="mt-3 break-all rounded-xl bg-black/40 p-3 font-mono text-xs text-gray-300 select-all">{link}</div>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <button onClick={share} className="flex items-center justify-center gap-2 rounded-xl bg-violet-600 py-3 font-bold">
          <Share2 size={18} /> Share
        </button>
        <button onClick={copy} className="flex items-center justify-center gap-2 rounded-xl bg-white/10 py-3 font-bold">
          {copied ? <Check size={18} /> : <Copy size={18} />} {copied ? "Copied" : "Copy link"}
        </button>
      </div>
      <div className="mt-4 flex items-center justify-center gap-2 text-sm text-gray-400">
        <Loader2 className="animate-spin" size={16} /> Waiting for player 2…
      </div>
      <button
        onClick={cancel}
        disabled={busy}
        className="mt-4 flex w-full items-center justify-center gap-1 text-sm text-red-300 disabled:opacity-40"
      >
        <XCircle size={16} /> {busy ? "Refunding…" : "Cancel & refund"}
      </button>
      {error && <p className="mt-2 text-sm text-red-300">{error}</p>}
    </Card>
  );
}

function JoinPanel({
  match,
  onJoined,
}: {
  match: PublicMatch;
  onJoined: (m: PublicMatch, token: string, seat: Seat) => void;
}) {
  const wallet = useWallet();
  const { connection } = useConnection();
  const [step, setStep] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const join = async () => {
    setError(null);
    try {
      if (!wallet.publicKey) throw new Error("Connect your wallet first");
      setStep("Loading match settings…");
      const cfg = await api.config();
      const sig = await sendWager(connection, wallet, cfg.escrow, match.wagerLamports, setStep);
      setStep("Server is checking your deposit…");
      const r = await api.join(match.id, wallet.publicKey.toBase58(), sig);
      onJoined(r.match, r.token, r.seat);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setStep(null);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <p className="text-xs uppercase tracking-widest text-gray-400">You&apos;ve been challenged</p>
        <h1 className="mt-1 text-2xl font-black">
          {shortAddr(match.p1.wallet)} wants a 1v1
        </h1>
        <ul className="mt-3 space-y-1 text-sm text-gray-300">
          <li>• Wager: {toSol(match.wagerLamports)} Devnet SOL each</li>
          <li>• 3 minutes, live BTC/USD, $10,000 paper cash, up to 10x</li>
          <li>• Highest balance at 0:00 wins 95% of the pot</li>
        </ul>
      </Card>
      <WalletBar />
      <button
        onClick={join}
        disabled={!!step || !wallet.publicKey}
        className="flex items-center justify-center gap-2 rounded-xl bg-violet-600 py-4 text-lg font-black disabled:opacity-40"
      >
        {step && <Loader2 className="animate-spin" />}
        {step ? "Working…" : `Accept & deposit ${toSol(match.wagerLamports)} SOL`}
      </button>
      {step && <p className="text-center text-sm text-violet-300">{step}</p>}
      {error && <p className="rounded-lg bg-red-500/10 p-2 text-sm text-red-300">{error}</p>}
    </div>
  );
}

/* --------------------------------- Bits ----------------------------------- */

function Shell({ children }: { children: React.ReactNode }) {
  return <main className="mx-auto flex max-w-md flex-col gap-4 px-4 py-8">{children}</main>;
}

function Card({ children }: { children: React.ReactNode }) {
  return <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">{children}</div>;
}

function TxLink({ sig, label }: { sig: string; label: string }) {
  return (
    <a
      href={explorerTx(sig)}
      target="_blank"
      rel="noreferrer"
      className="mt-2 inline-flex items-center gap-1 text-sm text-sky-300 underline"
    >
      {label} <ExternalLink size={12} />
    </a>
  );
}
