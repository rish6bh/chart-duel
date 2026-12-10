import "server-only";
import bs58 from "bs58";
import {
  Connection,
  Keypair,
  PublicKey,
  SystemProgram,
  Transaction,
  sendAndConfirmTransaction,
  type ParsedInstruction,
} from "@solana/web3.js";

export const DEVNET_RPC = process.env.NEXT_PUBLIC_SOLANA_RPC || "https://api.devnet.solana.com";

let conn: Connection | null = null;
export function connection(): Connection {
  if (!conn) conn = new Connection(DEVNET_RPC, "confirmed");
  return conn;
}

let escrow: Keypair | null = null;
/** The escrow wallet that holds match pots. Its secret key lives only in a server environment variable. */
export function escrowKeypair(): Keypair {
  if (escrow) return escrow;
  const raw = process.env.ESCROW_SECRET_KEY?.trim();
  if (!raw) throw new Error("Missing ESCROW_SECRET_KEY environment variable");
  const bytes = raw.startsWith("[") ? Uint8Array.from(JSON.parse(raw)) : bs58.decode(raw);
  escrow = Keypair.fromSecretKey(bytes);
  return escrow;
}

export function treasuryAddress(): PublicKey | null {
  const raw = process.env.TREASURY_WALLET?.trim();
  if (!raw) return null;
  try {
    return new PublicKey(raw);
  } catch {
    return null;
  }
}

export function isValidAddress(addr: unknown): addr is string {
  if (typeof addr !== "string") return false;
  try {
    new PublicKey(addr);
    return true;
  } catch {
    return false;
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Checks on Devnet that `sig` is a successful transfer of exactly `lamports`
 * from `fromWallet` into the escrow wallet, made in the last 15 minutes.
 */
export async function verifyDeposit(sig: string, fromWallet: string, lamports: number): Promise<string | null> {
  const escrowAddr = escrowKeypair().publicKey.toBase58();
  let tx = null;
  for (let i = 0; i < 12 && !tx; i++) {
    tx = await connection().getParsedTransaction(sig, {
      commitment: "confirmed",
      maxSupportedTransactionVersion: 0,
    });
    if (!tx) await sleep(1000);
  }
  if (!tx) return "Deposit transaction not found on Devnet yet. Try again in a few seconds.";
  if (tx.meta?.err) return "Deposit transaction failed on-chain.";
  if (tx.blockTime && Date.now() / 1000 - tx.blockTime > 15 * 60) return "Deposit is too old.";

  const ok = tx.transaction.message.instructions.some((ix) => {
    const p = ix as ParsedInstruction;
    if (p.program !== "system" || p.parsed?.type !== "transfer") return false;
    const info = p.parsed.info as { source: string; destination: string; lamports: number };
    return info.source === fromWallet && info.destination === escrowAddr && Number(info.lamports) === lamports;
  });
  return ok ? null : "Deposit does not match: wrong sender, receiver, or amount.";
}

/** Sends SOL out of escrow. `payments` are [address, lamports] pairs, all in one transaction. */
export async function payOut(payments: Array<[string, number]>): Promise<string> {
  const kp = escrowKeypair();
  const tx = new Transaction();
  for (const [to, lamports] of payments) {
    if (lamports <= 0) continue;
    tx.add(SystemProgram.transfer({ fromPubkey: kp.publicKey, toPubkey: new PublicKey(to), lamports }));
  }
  if (tx.instructions.length === 0) throw new Error("Nothing to pay");
  return sendAndConfirmTransaction(connection(), tx, [kp], { commitment: "confirmed" });
}
