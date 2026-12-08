-- Stage 4B.1 remediation: rate-limit failed code verifications, not all requests.
-- The legacy consume_grade_access_attempt RPC is retained temporarily for compatibility.
-- New Edge Function code uses check_grade_access_rate_limit + record_grade_access_failure.

create or replace function public.check_grade_access_rate_limit(
  p_source_fingerprint text default null,
  p_now timestamptz default now()
)
returns table (allowed boolean, source_attempts integer, global_attempts integer)
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_key text;
  v_keys text[] := array['global'];
  v_count integer;
  v_window timestamptz;
  v_blocked timestamptz;
  v_source integer := 0;
  v_global integer := 0;
begin
  if p_source_fingerprint is not null
    and p_source_fingerprint !~ '^[0-9a-f]{64}$' then
    raise exception 'invalid source fingerprint';
  end if;

  if p_source_fingerprint is not null then
    v_keys := array_append(v_keys, 'source:' || p_source_fingerprint);
  end if;

  foreach v_key in array v_keys
  loop
    select a.failed_attempts, a.window_started_at, a.blocked_until
      into v_count, v_window, v_blocked
    from public.grade_access_attempts as a
    where a.bucket_key = v_key;

    if not found then
      v_count := 0;
      v_blocked := null;
    elsif v_blocked is not null and v_blocked > p_now then
      if v_key = 'global' then
        return query select false, v_source, v_count;
      else
        return query select false, v_count, v_global;
      end if;
      return;
    elsif v_window <= p_now - interval '15 minutes' then
      v_count := 0;
      v_blocked := null;
    end if;

    if v_key = 'global' then
      v_global := v_count;
      if v_count > 200 or (v_blocked is not null and v_blocked > p_now) then
        return query select false, v_source, v_global;
        return;
      end if;
    else
      v_source := v_count;
      if v_count > 5 or (v_blocked is not null and v_blocked > p_now) then
        return query select false, v_source, v_global;
        return;
      end if;
    end if;
  end loop;

  return query select true, v_source, v_global;
end;
$function$;

create or replace function public.record_grade_access_failure(
  p_source_fingerprint text default null,
  p_now timestamptz default now()
)
returns table (source_attempts integer, global_attempts integer)
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_key text;
  v_keys text[] := array['global'];
  v_count integer;
  v_source integer := 0;
  v_global integer := 0;
begin
  if p_source_fingerprint is not null
    and p_source_fingerprint !~ '^[0-9a-f]{64}$' then
    raise exception 'invalid source fingerprint';
  end if;

  if p_source_fingerprint is not null then
    v_keys := array_append(v_keys, 'source:' || p_source_fingerprint);
  end if;

  foreach v_key in array v_keys
  loop
    insert into public.grade_access_attempts as a
      (bucket_key, window_started_at, failed_attempts, blocked_until, updated_at)
    values (v_key, p_now, 1, null, p_now)
    on conflict (bucket_key) do update
      set window_started_at = case
            when a.window_started_at <= p_now - interval '15 minutes' then p_now
            else a.window_started_at
          end,
          failed_attempts = case
            when a.window_started_at <= p_now - interval '15 minutes' then 1
            else a.failed_attempts + 1
          end,
          blocked_until = case
            when a.blocked_until is not null and a.blocked_until > p_now then a.blocked_until
            when a.window_started_at <= p_now - interval '15 minutes' then null
            when (v_key = 'global' and a.failed_attempts + 1 > 200)
              or (v_key <> 'global' and a.failed_attempts + 1 > 5)
              then p_now + interval '15 minutes'
            else a.blocked_until
          end,
          updated_at = p_now
    returning a.failed_attempts into v_count;

    if v_key = 'global' then
      v_global := v_count;
    else
      v_source := v_count;
    end if;
  end loop;

  return query select v_source, v_global;
end;
$function$;

create or replace function public.clear_grade_access_source_attempts(
  p_source_fingerprint text
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if p_source_fingerprint is null
    or p_source_fingerprint !~ '^[0-9a-f]{64}$' then
    raise exception 'invalid source fingerprint';
  end if;

  delete from public.grade_access_attempts
  where bucket_key = 'source:' || p_source_fingerprint;
end;
$function$;

revoke all on function public.check_grade_access_rate_limit(text, timestamptz)
  from public, anon, authenticated;
revoke all on function public.record_grade_access_failure(text, timestamptz)
  from public, anon, authenticated;
revoke all on function public.clear_grade_access_source_attempts(text)
  from public, anon, authenticated;

grant execute on function public.check_grade_access_rate_limit(text, timestamptz)
  to service_role;
grant execute on function public.record_grade_access_failure(text, timestamptz)
  to service_role;
grant execute on function public.clear_grade_access_source_attempts(text)
  to service_role;

comment on function public.check_grade_access_rate_limit(text, timestamptz) is
  'Checks the 15-minute failed-verification windows without consuming an attempt.';
comment on function public.record_grade_access_failure(text, timestamptz) is
  'Atomically records one failed verification in the global and optional trusted-source buckets.';
