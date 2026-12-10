# Chart Duel ⚔️

1v1 live BTC/USD paper-trading duels with a Devnet SOL wager. 3 minutes, $10,000 paper cash, Long/Short up to 10x. Highest balance at 0:00 wins 95% of the pot.

**Devnet only. Test SOL has no value. This is a prototype, not audited.**

---

## How it works (the architecture choices)

| Piece | Choice | Why |
|---|---|---|
| App | Next.js (App Router) + Tailwind | One project = website + server code. Deploys free on Vercel. |
| Price chart | `lightweight-charts` + Coinbase public websocket | Free, no API key. Binance blocks US users, so Coinbase. |
| Escrow | **Server-held escrow wallet** (not an Anchor program) | Fastest for a beginner: no Rust, no program deploy. The server holds one Devnet wallet, checks each deposit on-chain, and pays the winner automatically. |
| Multiplayer | Supabase (Postgres) + 1-second polling | Free tier, one SQL paste to set up. Polling is simpler and more reliable than websockets on Vercel for a 2-player game. Tables are locked; the server reaches them only through key-protected database functions. |
| Anti-cheat | Server decides every fill price and the final result | Players can't fake trades or prices from their browser. |

**Tradeoff to know:** a server-held escrow means players trust your server (whoever has `ESCROW_SECRET_KEY` could move the pot). That's fine on Devnet. Before ever using real money you'd replace it with an on-chain Anchor program and get it audited.

### Game flow
1. Player 1 connects wallet → **Create match** → signs a 0.05 SOL transfer to escrow → server verifies it on Devnet → gets a room code + invite link.
2. Player 2 opens the link → **Accept & deposit** → server verifies → 5-second countdown → 3-minute duel.
3. Each tap of Long/Short/Close goes to the server, which fills it at the live Coinbase price.
4. At 0:00 the first page load settles: closes all positions at one final price, picks the winner, and sends 95% of the pot to the winner and 5% to `TREASURY_WALLET` in a single Devnet transaction. A draw refunds both.

Rules: size = % of your free cash used as margin; leverage multiplies it. Losses on a position can't go below its margin (liquidation). Opening the opposite side flips you.

---

## Setup from a phone (no computer needed)

### 1. Free accounts
- **GitHub** — github.com (holds the code)
- **Supabase** — supabase.com (database) — sign in with GitHub
- **Vercel** — vercel.com (hosting) — sign in with GitHub
- **Phantom** wallet app (or Solflare)

### 2. Supabase database
1. New project → any name → set a database password → Create.
2. Left menu → **SQL Editor** → New query → paste everything in `supabase/schema.sql` → **Run**.
3. Make up a long random secret and store it: run `insert into app_private.config (name, value) values ('server_key', 'YOUR-SECRET');`. That same secret is `DUEL_DB_KEY`.
4. **Project Settings → API Keys**. Copy the **Project URL** (`SUPABASE_URL`) and the **publishable** key (`SUPABASE_PUBLISHABLE_KEY`). The publishable key is safe; the tables only open up through functions that also need `DUEL_DB_KEY`.

### 3. Deploy on Vercel
1. Vercel → **Add New → Project** → import the `chart-duel` GitHub repo.
2. Open **Environment Variables** and add:
   - `SUPABASE_URL`
   - `SUPABASE_PUBLISHABLE_KEY`
   - `DUEL_DB_KEY`
   - `ESCROW_SECRET_KEY` → leave out for now, step 4 makes it
   - `TREASURY_WALLET` → your own Phantom address (receives the 5% fee)
3. **Deploy**. You get a URL like `chart-duel-xyz.vercel.app`.

### 4. Make the escrow wallet
1. Open `https://YOUR-URL.vercel.app/setup` → **Generate new escrow wallet**.
2. Copy the **secret key** → Vercel → Settings → Environment Variables → add `ESCROW_SECRET_KEY`.
3. Copy the **public address** → faucet.solana.com → paste → request Devnet SOL (1 SOL is plenty; it pays network fees).
4. Vercel → Deployments → ⋯ on the latest → **Redeploy** (env var changes only apply after a redeploy).
5. Reload `/setup` → it should say "✓ Escrow wallet is configured" with a balance.

### 5. Set your wallet to Devnet
Phantom → Settings → **Developer Settings** → turn on **Testnet Mode** → choose **Solana Devnet**. (The app only ever broadcasts to Devnet anyway, but this makes your balance show correctly.)

### 6. Play
- **On a phone you must open the site inside Phantom's built-in browser** (tap the 🌐 / search tab in Phantom and type your URL). Regular Safari/Chrome on a phone has no wallet. The app shows an "Open in Phantom" button if you forget.
- Tap **Get 1 free Devnet SOL** (or use faucet.solana.com if it's rate-limited).
- **Create match** → **Share** → text the link to your friend. They open it in Phantom's browser too.

---

## Running on a computer (optional)

```bash
git clone https://github.com/YOU/chart-duel.git
cd chart-duel
npm install
cp .env.example .env.local   # then fill in the values
npm run dev
```

Open http://localhost:3000 in two different browsers (e.g. Chrome + a Brave/Firefox window, each with its own Phantom wallet set to Devnet). Create in one, paste the invite link into the other.

## Files

```
app/
  page.tsx                 Home: connect wallet, faucet, create / join by code
  match/[id]/page.tsx      Lobby, countdown, duel screen, results
  setup/page.tsx           Escrow wallet generator + status check
  api/config               Escrow address + wager amount
  api/candles              Recent 1-min BTC candles (Coinbase)
  api/match/create         Verify P1 deposit, open room
  api/match/[id]           Match state (+ auto-settles at 0:00)
  api/match/[id]/join      Verify P2 deposit, start countdown
  api/match/[id]/trade     Long / Short / Close at server price
  api/match/[id]/cancel    P1 cancels before anyone joins → refund
components/                Chart, wallet bar, wallet providers
lib/game.ts                Paper trading rules (shared)
lib/client/                Browser helpers (price feed, wager tx, API calls)
lib/server/                Database, Solana escrow, price, settlement
supabase/schema.sql        Database tables
```

## Troubleshooting
- **"Missing … environment variable"** → add it in Vercel, then Redeploy.
- **"Deposit transaction not found"** → Devnet was slow; your SOL is in escrow. Check the tx on explorer.solana.com (cluster: devnet).
- **Settlement failed** → usually the escrow wallet ran out of Devnet SOL for fees. Refill it at the faucet.
- **Chart says "reconnecting feed"** → Coinbase websocket dropped; it retries every 2 seconds.
- **Airdrop button fails** → Devnet faucet limits; use faucet.solana.com.
