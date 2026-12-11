"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import Link from "next/link";
import { Bot, Swords, LogIn, Loader2 } from "lucide-react";
import WalletBar from "@/components/WalletBar";
import { api, saveSeat } from "@/lib/client/api";
import { sendWager } from "@/lib/client/solana";
import { WAGER_SOL } from "@/lib/game";

export default function Home() {
  const router = useRouter();
  const wallet = useWallet();
  const { connection } = useConnection();
  const [step, setStep] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [code, setCode] = useState("");

  const createMatch = async () => {
    setError(null);
    try {
      if (!wallet.publicKey) throw new Error("Connect your wallet first");
      setStep("Loading match settings…");
      const cfg = await api.config();
      const sig = await sendWager(connection, wallet, cfg.escrow, cfg.wagerLamports, setStep);
      setStep("Server is checking your deposit…");
      const { match, token, seat } = await api.create(wallet.publicKey.toBase58(), sig);
      saveSeat(match.id, { token, seat });
      router.push(`/match/${match.id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setStep(null);
    }
  };

  const joinByCode = () => {
    const id = code.trim().toUpperCase();
    if (id) router.push(`/match/${id}`);
  };

  return (
    <main className="mx-auto flex max-w-md flex-col gap-5 px-4 py-8">
      <header className="text-center">
        <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-violet-600 to-fuchsia-500">
          <Swords size={28} />
        </div>
        <h1 className="text-3xl font-black tracking-tight">Chart Duel</h1>
        <p className="mt-1 text-sm text-gray-400">
          1v1 · 3 minutes · live BTC/USD · $10,000 paper cash · winner takes 95% of the pot
        </p>
      </header>

      <Link
        href="/demo"
        className="flex items-center gap-3 rounded-2xl border border-sky-500/30 bg-sky-500/10 p-4"
      >
        <Bot size={28} className="shrink-0 text-sky-300" />
        <div className="flex-1">
          <p className="font-bold">Practice vs. bot</p>
          <p className="text-xs text-gray-400">Play solo on the live chart. No wallet or SOL needed.</p>
        </div>
        <span className="rounded-lg bg-sky-600 px-3 py-1.5 text-sm font-bold">Play</span>
      </Link>

      <WalletBar />

      <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
        <h2 className="font-bold">Create a match</h2>
        <p className="mt-1 text-sm text-gray-400">
          You put in {WAGER_SOL} Devnet SOL. You get an invite link to send your friend.
        </p>
        <button
          onClick={createMatch}
          disabled={!!step || !wallet.publicKey}
          className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-violet-600 py-3 text-lg font-bold disabled:opacity-40"
        >
          {step ? <Loader2 className="animate-spin" size={20} /> : <Swords size={20} />}
          {step ? "Working…" : `Create match (${WAGER_SOL} SOL)`}
        </button>
        {!wallet.publicKey && <p className="mt-2 text-xs text-gray-500">Connect a wallet to create a match.</p>}
        {step && <p className="mt-2 text-sm text-violet-300">{step}</p>}
        {error && <p className="mt-2 rounded-lg bg-red-500/10 p-2 text-sm text-red-300">{error}</p>}
      </section>

      <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
        <h2 className="font-bold">Have a room code?</h2>
        <div className="mt-3 flex gap-2">
          <input
            value={code}
            onChange={(e) => setCode(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && joinByCode()}
            placeholder="e.g. K7Q2MX"
            maxLength={6}
            className="min-w-0 flex-1 rounded-xl border border-white/10 bg-black/40 px-3 py-2 font-mono uppercase tracking-widest outline-none focus:border-violet-500"
          />
          <button onClick={joinByCode} className="flex items-center gap-1 rounded-xl bg-white/10 px-4 font-semibold">
            <LogIn size={16} /> Go
          </button>
        </div>
      </section>

      <p className="text-center text-xs text-gray-500">
        Devnet only — test SOL with no real value. Prototype, not audited.
      </p>
    </main>
  );
}
