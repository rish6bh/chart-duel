"use client";

import { useEffect, useState } from "react";
import bs58 from "bs58";
import { Connection, Keypair, LAMPORTS_PER_SOL, PublicKey } from "@solana/web3.js";
import { Check, Copy, KeyRound, ExternalLink } from "lucide-react";
import { api } from "@/lib/client/api";
import { DEVNET_RPC, explorerAddress } from "@/lib/client/solana";

/**
 * One-time setup helper (works on a phone):
 * 1. Generates the escrow wallet right here in your browser.
 * 2. After you deploy with it, shows its address and Devnet balance.
 */
export default function SetupPage() {
  const [kp, setKp] = useState<{ pub: string; secret: string } | null>(null);
  const [cfg, setCfg] = useState<{ escrow: string; treasury: string | null } | null>(null);
  const [cfgError, setCfgError] = useState<string | null>(null);
  const [balance, setBalance] = useState<number | null>(null);
  const [copied, setCopied] = useState<string | null>(null);

  useEffect(() => {
    api
      .config()
      .then(async (c) => {
        setCfg(c);
        const conn = new Connection(DEVNET_RPC, "confirmed");
        setBalance((await conn.getBalance(new PublicKey(c.escrow))) / LAMPORTS_PER_SOL);
      })
      .catch((e) => setCfgError(e instanceof Error ? e.message : String(e)));
  }, []);

  const generate = () => {
    const k = Keypair.generate();
    setKp({ pub: k.publicKey.toBase58(), secret: bs58.encode(k.secretKey) });
  };

  const copy = async (label: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(label);
      setTimeout(() => setCopied(null), 2000);
    } catch {
      // press-and-hold the text instead
    }
  };

  return (
    <main className="mx-auto flex max-w-md flex-col gap-4 px-4 py-8 text-sm">
      <h1 className="text-2xl font-black">Setup</h1>

      <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
        <h2 className="font-bold">Current server status</h2>
        {cfg ? (
          <div className="mt-2 space-y-1">
            <p className="text-green-400">✓ Escrow wallet is configured</p>
            <p className="break-all font-mono text-xs">{cfg.escrow}</p>
            <p>
              Balance: <b>{balance === null ? "…" : `${balance.toFixed(3)} Devnet SOL`}</b>
              {balance !== null && balance < 0.05 && (
                <span className="text-amber-300"> — fund it with ~1 SOL so it can pay network fees</span>
              )}
            </p>
            <a
              className="inline-flex items-center gap-1 text-sky-300 underline"
              href={explorerAddress(cfg.escrow)}
              target="_blank"
              rel="noreferrer"
            >
              View on Explorer <ExternalLink size={12} />
            </a>
            <p className={cfg.treasury ? "text-green-400" : "text-amber-300"}>
              {cfg.treasury ? `✓ Treasury: ${cfg.treasury}` : "No TREASURY_WALLET set — the 5% fee stays in escrow."}
            </p>
          </div>
        ) : (
          <p className="mt-2 text-amber-300">{cfgError ?? "Checking…"}</p>
        )}
      </section>

      <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
        <h2 className="font-bold">Generate an escrow wallet</h2>
        <p className="mt-1 text-gray-400">
          This runs only in your browser — nothing is sent anywhere. Copy the secret key into Vercel as{" "}
          <code className="text-violet-300">ESCROW_SECRET_KEY</code>. Never share it or use it on Mainnet.
        </p>
        <button
          onClick={generate}
          className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-violet-600 py-3 font-bold"
        >
          <KeyRound size={18} /> Generate new escrow wallet
        </button>
        {kp && (
          <div className="mt-3 space-y-3">
            <Field label="Public address (fund this with Devnet SOL)" value={kp.pub} copied={copied} onCopy={copy} />
            <Field label="ESCROW_SECRET_KEY (paste into Vercel)" value={kp.secret} copied={copied} onCopy={copy} />
          </div>
        )}
      </section>
    </main>
  );
}

function Field({
  label,
  value,
  copied,
  onCopy,
}: {
  label: string;
  value: string;
  copied: string | null;
  onCopy: (label: string, value: string) => void;
}) {
  return (
    <div>
      <p className="text-xs text-gray-400">{label}</p>
      <div className="mt-1 flex gap-2">
        <p className="min-w-0 flex-1 break-all rounded-lg bg-black/40 p-2 font-mono text-xs select-all">{value}</p>
        <button onClick={() => onCopy(label, value)} className="rounded-lg bg-white/10 px-3">
          {copied === label ? <Check size={16} /> : <Copy size={16} />}
        </button>
      </div>
    </div>
  );
}
