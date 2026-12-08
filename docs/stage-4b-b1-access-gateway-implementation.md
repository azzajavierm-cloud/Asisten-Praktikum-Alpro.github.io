# Stage 4B.1 — Access Gateway Implementation

## Scope

This PR implements the shared-code access gateway foundation only. It does not create lecturer accounts, a grade portal UI, or a grade-reading endpoint. The public Provicom frontend is unchanged.

## Components

- Migration `20261207000200_grade_access_gateway.sql`: creates gateway configuration, session, attempt, and audit tables; enables RLS; revokes browser-role access; grants service-role access only.
- Edge Function `grade-access`: supports `verify`, `check`, `revoke`, and administrator-only `rotate` actions.
- Contract tests: validate exactly 10 ASCII digits, including leading zeroes.

## Security behavior

- Shared code is a string of exactly 10 digits and is hashed with Argon2id (random 16-byte salt; t=2, m=32 MiB, p=1). The server-only pepper is included in the Argon2id input so a database-only leak is insufficient for offline code guessing.
- Session token is 256-bit random opaque bearer token; only SHA-256 digest is stored.
- Session lifetime is 30 minutes.
- Rotating the code increments `code_version` and revokes existing sessions.
- Rate limits count **failed code verifications only**, not successful verifications. A source bucket blocks after more than 5 failures in 15 minutes; a global bucket blocks after more than 200 failures in 15 minutes. The source fingerprint is an HMAC of `cf-connecting-ip`, but only when that trusted edge header is present and plausible. If it is absent, source-specific throttling is skipped and the global failed-attempt limit remains active. No client-supplied `X-Forwarded-For` is trusted.
- Gateway tables have RLS enabled and no policies for `anon` or `authenticated`; browser roles receive no table grants.
- Privileged Supabase service-role key is used only in Edge Function secrets.
- Responses are no-store; CORS is restricted to the configured portal origin.
- No application-level log or audit record stores submitted codes, raw tokens, student data, or grades. Restrict access to platform invocation logs as well, because requests necessarily carry the code in their JSON body.

## Rate-limit remediation

Migration `20261208090000_fix_grade_access_failed_attempt_rate_limit.sql` adds two service-role-only RPCs:

- `check_grade_access_rate_limit` checks the active 15-minute failure counters without incrementing them.
- `record_grade_access_failure` atomically increments the global counter and, when a trusted source fingerprint exists, that source's counter.

The Edge Function checks the counters before running Argon2id and records a failure only when the supplied code is malformed or incorrect. Successful verification clears that source's failure counter but does not erase the global failure counter. A missing trusted IP header no longer puts every user into one shared `unknown-source` bucket.

The legacy `consume_grade_access_attempt` RPC is retained temporarily for compatibility but is no longer called by the updated Edge Function.

A rollback-safe SQL integration test is provided at `supabase/tests/grade_access_rate_limit.sql`. Run it only against a local or disposable staging database. It exercises the source threshold, source reset, and global threshold inside a transaction that rolls back.

## Required Edge Function secrets

Set these in Supabase Dashboard → Edge Functions → Secrets before deployment:

- `GRADE_ACCESS_PEPPER`: at least 32 random bytes; used both as a server-side Argon2id pepper and to HMAC source fingerprints. Keep it stable across deployments; rotating it requires reprovisioning the shared code.
- `GRADE_ACCESS_ADMIN_KEY`: at least 32 random bytes; required in `x-grade-admin-key` for code rotation.
- `GRADE_PORTAL_ORIGIN`: exact allowed browser origin, no trailing slash.
- `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`: Supabase project server-side credentials. Never place these in GitHub Pages or browser code.

Do not put the shared 10-digit code in repository files, CI variables exposed to frontend builds, or chat. After deployment, an administrator provisions it by POSTing to the function's `rotate` action from a trusted terminal, with the admin key in a local environment variable and the code entered without echo. Rotation invalidates all existing sessions.

## Deployment order (after PR approval)

1. Apply the existing B1 migration if it has not already been applied, then apply `20261208090000_fix_grade_access_failed_attempt_rate_limit.sql`.
2. Configure the four required secrets (Supabase URL/service-role key are normally available to Edge Functions; confirm their names in the project).
3. Deploy `grade-access` with platform JWT verification disabled because the function validates its own shared-code/session/admin credentials. The function must keep its internal checks.
4. Provision the first 10-digit code out-of-band using the rotate action.
5. Test valid/invalid code, leading zeroes, throttling, session expiry, revoke, rotation invalidation, CORS, and direct browser-role denial.
6. Do not load real grades until B2 provides the read-only grade API and a separate security review.

## Important limitations

A shared code does not establish a lecturer's identity. Anyone who obtains it can request a session. This is a temporary shared-secret access gate, not individual lecturer authentication. The code's 10-digit search space makes rate limiting and secret protection essential.

## Manual provisioning example

Use a trusted terminal after the function is deployed. Do not commit this command with real values:

```sh
read -rsp "New 10-digit lecturer code: " GRADE_CODE; echo
curl --fail-with-body -X POST "$SUPABASE_URL/functions/v1/grade-access" \
  -H "apikey: $SUPABASE_ANON_KEY" \
  -H "Content-Type: application/json" \
  -H "x-grade-admin-key: $GRADE_ACCESS_ADMIN_KEY" \
  --data "$(jq -n --arg code "$GRADE_CODE" '{action:"rotate",code:$code}')"
unset GRADE_CODE
```
