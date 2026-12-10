-- Paste this whole file into Supabase → SQL Editor → New query → Run.

create table if not exists public.matches (
  id             text primary key,
  status         text not null default 'waiting',  -- waiting | live | settling | finished | cancelled | error
  wager_lamports bigint not null,
  p1_wallet      text not null,
  p1_token       text not null,
  p1_state       jsonb not null,
  p1_rev         integer not null default 0,
  p2_wallet      text,
  p2_token       text,
  p2_state       jsonb,
  p2_rev         integer not null default 0,
  start_at       timestamptz,
  ends_at        timestamptz,
  final_price    double precision,
  p1_final       double precision,
  p2_final       double precision,
  winner         text,
  payout_sig     text,
  error          text,
  created_at     timestamptz not null default now()
);

-- Every deposit signature is recorded once so the same payment can't be reused.
create table if not exists public.used_signatures (
  sig        text primary key,
  created_at timestamptz not null default now()
);

-- Lock both tables: only the app's server (using the secret service role key) can read or write.
alter table public.matches enable row level security;
alter table public.used_signatures enable row level security;
