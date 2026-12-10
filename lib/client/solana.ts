import { Connection, PublicKey, SystemProgram, Transaction, LAMPORTS_PER_SOL } from "@solana/web3.js";
import type { WalletContextState } from "@solana/wallet-adapter-react";

// This app is locked to Devnet: every transaction is built and sent through this endpoint.
export const DEVNET_RPC = process.env.NEXT_PUBLIC_SOLANA_RPC || "https://api.devnet.solana.com";

export const explorerTx = (sig: string) => `https://explorer.solana.com/tx/${sig}?cluster=devnet`;
export const explorerAddress = (a: string) => `https://explorer.solana.com/address/${a}?cluster=devnet`;
export const shortAddr = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;
export const toSol = (lamports: number) => lamports / LAMPORTS_PER_SOL;

/**
 * Sends the wager to the escrow wallet on Devnet.
 * We ask the wallet only to SIGN, then broadcast it ourselves to Devnet —
 * so even if the wallet is set to Mainnet, no real SOL can move.
 */
export async function sendWager(
  connection: Connection,
  wallet: WalletContextState,
  escrow: string,
  lamports: number,
  onStep: (s: string) => void,
): Promise<string> {
  if (!wallet.publicKey) throw new Error("Connect your wallet first");
  if (!wallet.signTransaction) throw new Error("This wallet can't sign transactions");

  const balance = await connection.getBalance(wallet.publicKey);
  if (balance < lamports + 10_000) {
    throw new Error(
      `Not enough Devnet SOL. You have ${toSol(balance).toFixed(3)}, need ${toSol(lamports).toFixed(2)} + fees. Use the faucet button.`,
    );
  }

  const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash("confirmed");
  const tx = new Transaction({ feePayer: wallet.publicKey, blockhash, lastValidBlockHeight }).add(
    SystemProgram.transfer({ fromPubkey: wallet.publicKey, toPubkey: new PublicKey(escrow), lamports }),
  );

  onStep("Approve the transaction in your wallet…");
  const signed = await wallet.signTransaction(tx);

  onStep("Sending to Devnet…");
  const sig = await connection.sendRawTransaction(signed.serialize());

  onStep("Waiting for Devnet confirmation…");
  const res = await connection.confirmTransaction({ signature: sig, blockhash, lastValidBlockHeight }, "confirmed");
  if (res.value.err) throw new Error("Transaction failed on Devnet");
  return sig;
}
