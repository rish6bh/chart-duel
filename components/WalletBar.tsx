"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useState } from "react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { WalletReadyState } from "@solana/wallet-adapter-base";
import { LAMPORTS_PER_SOL } from "@solana/web3.js";
import { Droplets, ExternalLink, RefreshCw } from "lucide-react";

// The wallet button reads browser-only state, so render it on the client only.
const WalletMultiButton = dynamic(
  () => import("@solana/wallet-adapter-react-ui").then((m) => m.WalletMultiButton),
  { ssr: false },
);

export function useBalance() {
  const { connection } = useConnection();
  const { publicKey } = useWallet();
  const [balance, setBalance] = useState<number | null>(null);
  const refresh = useCallback(async () => {
    if (!publicKey) return setBalance(null);
    try {
      setBalance((await connection.getBalance(publicKey)) / LAMPORTS_PER_SOL);
    } catch {
      setBalance(null);
    }
  }, [connection, publicKey]);
  useEffect(() => {
    const first = setTimeout(refresh, 0);
    const t = setInterval(refresh, 15_000);
    return () => {
      clearTimeout(first);
      clearInterval(t);
    };
  }, [refresh]);
  return { balance, refresh };
}

export default function WalletBar() {
  const { publicKey, wallets } = useWallet();
  const { connection } = useConnection();
  const { balance, refresh } = useBalance();
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [noWalletOnPhone, setNoWalletOnPhone] = useState(false);

  // On a phone's normal browser there is no wallet; offer to reopen inside the wallet app.
  useEffect(() => {
    const t = setTimeout(() => {
      const mobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
      const installed = wallets.some((w) => w.readyState === WalletReadyState.Installed);
      setNoWalletOnPhone(mobile && !installed);
    }, 0);
    return () => clearTimeout(t);
  }, [wallets]);

  const airdrop = async () => {
    if (!publicKey) return;
    setBusy(true);
    setMsg("Requesting 1 Devnet SOL…");
    try {
      const sig = await connection.requestAirdrop(publicKey, LAMPORTS_PER_SOL);
      await connection.confirmTransaction(sig, "confirmed");
      setMsg("Got 1 Devnet SOL!");
      refresh();
    } catch {
      setMsg("Airdrop is rate-limited right now. Use the web faucet link instead.");
    } finally {
      setBusy(false);
    }
  };

  const here = typeof window !== "undefined" ? window.location.href : "";
  const origin = typeof window !== "undefined" ? window.location.origin : "";

  return (
    <div className="flex flex-col gap-2 rounded-2xl border border-white/10 bg-white/[0.03] p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <WalletMultiButton />
        {publicKey && (
          <button onClick={refresh} className="flex items-center gap-1 text-sm text-gray-300">
            <RefreshCw size={14} />
            {balance === null ? "…" : `${balance.toFixed(3)} SOL`}
            <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-300">DEVNET</span>
          </button>
        )}
      </div>

      {noWalletOnPhone && (
        <div className="rounded-xl bg-violet-500/10 p-3 text-sm text-violet-200">
          On a phone, open this page inside your wallet app&apos;s browser:
          <div className="mt-2 flex gap-2">
            <a
              className="rounded-lg bg-violet-600 px-3 py-1.5 font-semibold text-white"
              href={`https://phantom.app/ul/browse/${encodeURIComponent(here)}?ref=${encodeURIComponent(origin)}`}
            >
              Open in Phantom
            </a>
            <a
              className="rounded-lg bg-orange-600 px-3 py-1.5 font-semibold text-white"
              href={`https://solflare.com/ul/v1/browse/${encodeURIComponent(here)}?ref=${encodeURIComponent(origin)}`}
            >
              Open in Solflare
            </a>
          </div>
        </div>
      )}

      {publicKey && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <button
            onClick={airdrop}
            disabled={busy}
            className="flex items-center gap-1 rounded-lg bg-sky-600/80 px-3 py-1.5 font-semibold disabled:opacity-50"
          >
            <Droplets size={14} /> Get 1 free Devnet SOL
          </button>
          <a
            href="https://faucet.solana.com"
            target="_blank"
            rel="noreferrer"
            className="flex items-center gap-1 text-sky-300 underline"
          >
            Web faucet <ExternalLink size={12} />
          </a>
        </div>
      )}
      {msg && <p className="text-xs text-gray-400">{msg}</p>}
    </div>
  );
}
