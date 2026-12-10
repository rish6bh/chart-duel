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

-- ---------------------------------------------------------------------------
-- Server-only access. The tables above have no policies, so nothing can touch
-- them directly. The app's server calls these functions instead, and each one
-- requires DUEL_DB_KEY, a secret stored here and in the server's settings.
-- After running this file, set the key:
--   insert into app_private.config (name, value) values ('server_key', 'YOUR-RANDOM-SECRET');
-- ---------------------------------------------------------------------------

create schema if not exists app_private;
revoke all on schema app_private from public, anon, authenticated;
create table if not exists app_private.config (name text primary key, value text not null);

create or replace function app_private.check_key(p_key text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_key is null or p_key is distinct from (select value from app_private.config where name = 'server_key') then
    raise exception 'unauthorized' using errcode = '42501';
  end if;
end $$;

create or replace function public.duel_get(p_key text, p_id text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform app_private.check_key(p_key);
  return (select to_jsonb(m) from public.matches m where m.id = p_id);
end $$;

create or replace function public.duel_claim_sig(p_key text, p_sig text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  perform app_private.check_key(p_key);
  insert into public.used_signatures (sig) values (p_sig) on conflict do nothing;
  return found;
end $$;

create or replace function public.duel_insert(p_key text, p_row jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare res jsonb;
begin
  perform app_private.check_key(p_key);
  insert into public.matches (id, status, wager_lamports, p1_wallet, p1_token, p1_state)
  values (p_row->>'id', p_row->>'status', (p_row->>'wager_lamports')::bigint,
          p_row->>'p1_wallet', p_row->>'p1_token', p_row->'p1_state')
  returning to_jsonb(matches.*) into res;
  return res;
end $$;

create or replace function public.duel_update(p_key text, p_id text, p_patch jsonb, p_where jsonb default '{}'::jsonb)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r public.matches; res jsonb;
begin
  perform app_private.check_key(p_key);
  r := jsonb_populate_record(null::public.matches, p_patch);
  update public.matches t set
    status      = case when p_patch ? 'status'      then r.status      else t.status end,
    p2_wallet   = case when p_patch ? 'p2_wallet'   then r.p2_wallet   else t.p2_wallet end,
    p2_token    = case when p_patch ? 'p2_token'    then r.p2_token    else t.p2_token end,
    p1_state    = case when p_patch ? 'p1_state'    then r.p1_state    else t.p1_state end,
    p2_state    = case when p_patch ? 'p2_state'    then r.p2_state    else t.p2_state end,
    p1_rev      = case when p_patch ? 'p1_rev'      then r.p1_rev      else t.p1_rev end,
    p2_rev      = case when p_patch ? 'p2_rev'      then r.p2_rev      else t.p2_rev end,
    start_at    = case when p_patch ? 'start_at'    then r.start_at    else t.start_at end,
    ends_at     = case when p_patch ? 'ends_at'     then r.ends_at     else t.ends_at end,
    final_price = case when p_patch ? 'final_price' then r.final_price else t.final_price end,
    p1_final    = case when p_patch ? 'p1_final'    then r.p1_final    else t.p1_final end,
    p2_final    = case when p_patch ? 'p2_final'    then r.p2_final    else t.p2_final end,
    winner      = case when p_patch ? 'winner'      then r.winner      else t.winner end,
    payout_sig  = case when p_patch ? 'payout_sig'  then r.payout_sig  else t.payout_sig end,
    error       = case when p_patch ? 'error'       then r.error       else t.error end
  where t.id = p_id
    and (p_where->>'status' is null or t.status = p_where->>'status')
    and (not coalesce((p_where->>'p2_wallet_null')::boolean, false) or t.p2_wallet is null)
    and (p_where->>'p1_rev' is null or t.p1_rev = (p_where->>'p1_rev')::int)
    and (p_where->>'p2_rev' is null or t.p2_rev = (p_where->>'p2_rev')::int)
  returning to_jsonb(t.*) into res;
  return res;
end $$;

revoke all on function public.duel_get(text, text) from public;
revoke all on function public.duel_claim_sig(text, text) from public;
revoke all on function public.duel_insert(text, jsonb) from public;
revoke all on function public.duel_update(text, text, jsonb, jsonb) from public;
grant execute on function public.duel_get(text, text) to anon;
grant execute on function public.duel_claim_sig(text, text) to anon;
grant execute on function public.duel_insert(text, jsonb) to anon;
grant execute on function public.duel_update(text, text, jsonb, jsonb) to anon;
revoke all on function app_private.check_key(text) from public;
