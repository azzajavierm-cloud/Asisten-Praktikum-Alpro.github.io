-- Manual integration test for the failure-only access rate limiter.
-- Run ONLY against a local or disposable staging database, never production.
-- The transaction is rolled back so test counters do not persist.

begin;

do $test$
declare
  v_source text := md5(clock_timestamp()::text || random()::text) || md5(random()::text);
  v_now timestamptz := '2099-01-01 00:00:00+00';
  v_allowed boolean;
  i integer;
begin
  select allowed into v_allowed
  from public.check_grade_access_rate_limit(v_source, v_now);
  if not v_allowed then
    raise exception 'Expected a fresh source bucket to be allowed';
  end if;

  for i in 1..5 loop
    perform * from public.record_grade_access_failure(v_source, v_now + make_interval(secs => i));
  end loop;

  select allowed into v_allowed
  from public.check_grade_access_rate_limit(v_source, v_now + interval '6 seconds');
  if not v_allowed then
    raise exception 'Five source failures should remain below the blocking threshold';
  end if;

  perform * from public.record_grade_access_failure(v_source, v_now + interval '7 seconds');
  select allowed into v_allowed
  from public.check_grade_access_rate_limit(v_source, v_now + interval '8 seconds');
  if v_allowed then
    raise exception 'The sixth source failure should block that source bucket';
  end if;

  select allowed into v_allowed
  from public.check_grade_access_rate_limit(v_source, v_now + interval '15 minutes 1 second');
  if v_allowed then
    raise exception 'The lockout must remain active through its full cooldown';
  end if;

  select allowed into v_allowed
  from public.check_grade_access_rate_limit(v_source, v_now + interval '15 minutes 8 seconds');
  if not v_allowed then
    raise exception 'The source bucket should reopen after the full cooldown';
  end if;

  perform public.clear_grade_access_source_attempts(v_source);
  select allowed into v_allowed
  from public.check_grade_access_rate_limit(v_source, v_now + interval '9 seconds');
  if not v_allowed then
    raise exception 'Clearing source failures should reopen the source bucket';
  end if;

  -- A new time window isolates the global threshold from the source test above.
  for i in 1..200 loop
    perform * from public.record_grade_access_failure(null, v_now + interval '1 hour');
  end loop;

  select allowed into v_allowed
  from public.check_grade_access_rate_limit(null, v_now + interval '1 hour');
  if not v_allowed then
    raise exception 'Two hundred global failures should remain below the blocking threshold';
  end if;

  perform * from public.record_grade_access_failure(null, v_now + interval '1 hour');
  select allowed into v_allowed
  from public.check_grade_access_rate_limit(null, v_now + interval '1 hour');
  if v_allowed then
    raise exception 'The 201st global failure should block the global bucket';
  end if;

  raise notice 'PASS: source threshold, source reset, and global threshold';
end;
$test$;

rollback;
