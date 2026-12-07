-- Stage 4B.1: shared-code access gateway.
-- No lecturer accounts and no grade-reading endpoint are created here.
-- Browser roles receive no access to these tables or the privileged RPCs.

create table if not exists public.grade_access_config (
  id smallint primary key default 1 check (id = 1),
  code_hash text not null,
  code_salt text not null,
  code_version bigint not null default 1 check (code_version > 0),
  enabled boolean not null default true,
  session_ttl_seconds integer not null default 1800
    check (session_ttl_seconds between 300 and 7200),
  updated_at timestamptz not null default now()
);

create table if not exists public.grade_access_sessions (
  id uuid primary key default gen_random_uuid(),
  token_hash text not null unique,
  code_version bigint not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  last_used_at timestamptz,
  revoked_at timestamptz,
  constraint grade_access_session_expiry check (expires_at > created_at)
);

create index if not exists grade_access_sessions_active_idx
  on public.grade_access_sessions (expires_at)
  where revoked_at is null;

create table if not exists public.grade_access_attempts (
  bucket_key text primary key,
  window_started_at timestamptz not null,
  failed_attempts integer not null default 0 check (failed_attempts >= 0),
  blocked_until timestamptz,
  updated_at timestamptz not null default now()
);

create table if not exists public.grade_access_audit (
  id uuid primary key default gen_random_uuid(),
  event_type text not null check (event_type in (
    'verify_success', 'verify_failed', 'rate_limited',
    'session_created', 'session_revoked', 'session_invalid',
    'code_rotated', 'gateway_disabled'
  )),
  session_id uuid references public.grade_access_sessions(id) on delete set null,
  code_version bigint,
  source_fingerprint text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists grade_access_audit_created_at_idx
  on public.grade_access_audit (created_at desc);

alter table public.grade_access_config enable row level security;
alter table public.grade_access_sessions enable row level security;
alter table public.grade_access_attempts enable row level security;
alter table public.grade_access_audit enable row level security;

revoke all privileges on table
  public.grade_access_config,
  public.grade_access_sessions,
  public.grade_access_attempts,
  public.grade_access_audit
from public, anon, authenticated, service_role;

grant all privileges on table
  public.grade_access_config,
  public.grade_access_sessions,
  public.grade_access_attempts,
  public.grade_access_audit
to service_role;

-- Atomically reserve one verification attempt in both source and global buckets.
-- The source fingerprint is a keyed HMAC created by the Edge Function, never a raw IP.
create or replace function public.consume_grade_access_attempt(
  p_source_fingerprint text,
  p_now timestamptz default now()
)
returns table (allowed boolean, source_attempts integer, global_attempts integer)
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_key text;
  v_count integer;
  v_source integer := 0;
  v_global integer := 0;
  v_blocked timestamptz;
begin
  if p_source_fingerprint is null or length(p_source_fingerprint) < 32 then
    raise exception 'invalid source fingerprint';
  end if;

  foreach v_key in array array['global', 'source:' || p_source_fingerprint]
  loop
    insert into public.grade_access_attempts as a
      (bucket_key, window_started_at, failed_attempts, blocked_until, updated_at)
    values (v_key, p_now, 1, null, p_now)
    on conflict (bucket_key) do update
      set window_started_at = case
            when a.window_started_at <= p_now - interval '15 minutes' then p_now
            else a.window_started_at end,
          failed_attempts = case
            when a.window_started_at <= p_now - interval '15 minutes' then 1
            else a.failed_attempts + 1 end,
          blocked_until = case
            when a.window_started_at <= p_now - interval '15 minutes' then null
            when (v_key = 'global' and a.failed_attempts + 1 > 200)
              or (v_key <> 'global' and a.failed_attempts + 1 > 5)
              then p_now + interval '15 minutes'
            else a.blocked_until end,
          updated_at = p_now
    returning a.failed_attempts, a.blocked_until
      into v_count, v_blocked;

    if v_key = 'global' then v_global := v_count; else v_source := v_count; end if;
    if v_blocked is not null and v_blocked > p_now then
      return query select false, v_source, v_global;
      return;
    end if;
    if (v_key = 'global' and v_count > 200) or (v_key <> 'global' and v_count > 5) then
      return query select false, v_source, v_global;
      return;
    end if;
  end loop;

  return query select true, v_source, v_global;
end;
$function$;

create or replace function public.clear_grade_access_source_attempts(
  p_source_fingerprint text
)
returns void
language sql
security definer
set search_path = ''
as $function$
  delete from public.grade_access_attempts
  where bucket_key = 'source:' || p_source_fingerprint;
$function$;

revoke all on function public.consume_grade_access_attempt(text, timestamptz)
  from public, anon, authenticated;
revoke all on function public.clear_grade_access_source_attempts(text)
  from public, anon, authenticated;
grant execute on function public.consume_grade_access_attempt(text, timestamptz)
  to service_role;
grant execute on function public.clear_grade_access_source_attempts(text)
  to service_role;

-- No anonymous or authenticated policies are intentionally created.
-- The Edge Function uses the service role from server-side secrets only.
