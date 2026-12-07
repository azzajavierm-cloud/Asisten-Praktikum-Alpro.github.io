# Provicom Stage 4B.1 — Access Gateway Specification

## Status

- Scope: technical specification only.
- No database migration, Edge Function, frontend change, or secret has been deployed.
- The public Provicom frontend remains unchanged.
- The shared-code gateway is a temporary access control, not individual lecturer authentication.

## Decisions

| Area | Decision |
|---|---|
| Public frontend | Keep the existing Vite/GitHub Pages frontend unchanged |
| Grade portal | Separate route/page, implemented in a later stage |
| User accounts | Deferred; no lecturer or student login in this stage |
| Access credential | One shared numeric code of exactly 10 digits for all lecturers; treat it as a string so leading zeroes are preserved |
| Network restriction | None; access may originate from campus or off-campus networks |
| Permission | Read-only grade viewing |
| Session lifetime | 30 minutes initially; configurable |
| Rotation | Administrator can replace the shared code and invalidate all existing sessions |
| Data API | No direct anonymous access to academic tables |

## Security boundary

The 10-digit shared code proves possession of a shared secret only. It is easier to remember but has a smaller search space than a long random passphrase, so strict server-side throttling and monitoring are mandatory. It does not establish the identity of the person using it. Anyone who receives or discovers the code can obtain the same read-only access. The portal must therefore be treated as restricted-but-not-identity-authenticated, and the code must not be described as lecturer identity verification.

The browser must never receive a Supabase secret/service-role key. All grade queries must pass through a server-side Supabase Edge Function. The Edge Function validates the temporary session before it requests grade data. No `anon` grants or policies are added to `public.grades`, `public.students`, or related academic tables.

## Proposed database objects

All gateway tables belong in the existing non-exposed `private` schema. They are not directly accessible through the browser Data API.

### 1. `private.grade_access_config`

A singleton configuration row:

- `id`: fixed singleton key / primary key constraint.
- `code_hash`: Argon2id hash of the shared 10-digit numeric code; never store plaintext. Validate exactly 10 ASCII digits (`^[0-9]{10}# Provicom Stage 4B.1 — Access Gateway Specification

## Status

- Scope: technical specification only.
- No database migration, Edge Function, frontend change, or secret has been deployed.
- The public Provicom frontend remains unchanged.
- The shared-code gateway is a temporary access control, not individual lecturer authentication.

## Decisions

| Area | Decision |
|---|---|
| Public frontend | Keep the existing Vite/GitHub Pages frontend unchanged |
| Grade portal | Separate route/page, implemented in a later stage |
| User accounts | Deferred; no lecturer or student login in this stage |
| Access credential | One shared numeric code of exactly 10 digits for all lecturers; treat it as a string so leading zeroes are preserved |
| Network restriction | None; access may originate from campus or off-campus networks |
| Permission | Read-only grade viewing |
| Session lifetime | 30 minutes initially; configurable |
| Rotation | Administrator can replace the shared code and invalidate all existing sessions |
| Data API | No direct anonymous access to academic tables |

## Security boundary

The 10-digit shared code proves possession of a shared secret only. It is easier to remember but has a smaller search space than a long random passphrase, so strict server-side throttling and monitoring are mandatory. It does not establish the identity of the person using it. Anyone who receives or discovers the code can obtain the same read-only access. The portal must therefore be treated as restricted-but-not-identity-authenticated, and the code must not be described as lecturer identity verification.

The browser must never receive a Supabase secret/service-role key. All grade queries must pass through a server-side Supabase Edge Function. The Edge Function validates the temporary session before it requests grade data. No `anon` grants or policies are added to `public.grades`, `public.students`, or related academic tables.

## Proposed database objects

All gateway tables belong in the existing non-exposed `private` schema. They are not directly accessible through the browser Data API.

### 1. `private.grade_access_config`

A singleton configuration row:

- `id`: fixed singleton key / primary key constraint.
) and handle the value as a string, not a number, to preserve leading zeroes.
- `code_version`: monotonically increasing integer.
- `enabled`: emergency disable switch.
- `session_ttl_seconds`: initially 1800.
- `updated_at`: timestamp.

Only trusted administrator database operations may change this row. The initial code is provisioned out-of-band after the migration; it is never committed to GitHub or sent in chat.

### 2. `private.grade_access_sessions`

One row per issued session:

- `id`: UUID primary key.
- `token_hash`: SHA-256 digest of a cryptographically random 256-bit opaque token; unique.
- `code_version`: version of the shared code used to create the session.
- `created_at`, `expires_at`, `last_used_at`.
- `revoked_at`: nullable revocation timestamp.

Only the raw token is returned once to the browser. The database stores only its digest. A session is valid only when it is not revoked, has not expired, and its code version matches the current configuration version.

### 3. `private.grade_access_attempts`

Persistent, atomic rate-limit state:

- `source_fingerprint`: keyed HMAC fingerprint of the trusted client source identifier; never store raw IP addresses.
- `window_started_at`, `failed_attempts`, `blocked_until`, `updated_at`.

The implementation must use an atomic database operation so concurrent requests cannot bypass the counter. Do not trust arbitrary client-supplied `X-Forwarded-For` values. Use only a source-IP header that is confirmed to be set/normalized by the Supabase gateway; if this cannot be verified, retain a conservative global limiter and add a challenge before production rather than pretending spoofable IP limits are effective.

### 4. `private.grade_access_audit`

Append-only security event log:

- `id`, `event_type`, `session_id` (nullable), `code_version`, `created_at`.
- `source_fingerprint` (nullable).
- `metadata`: allowlisted, non-sensitive event metadata only.

Record successful verification, failed verification, rate-limit blocks, session creation, session revocation, expiry/invalid-session attempts, and administrator code rotation. Never record the submitted code, raw token, student name, student number, or grade values.

## Edge Function contract

One server-side function named `grade-access` owns the gateway operations.

### `POST /verify`

Request body: `{ "code": "<10-digit-code-as-string>" }`

- Validate request method, content type, payload size, and configured CORS origin.
- Apply rate limits before expensive password-hash verification.
- Verify the code against the Argon2id hash using a maintained, pinned implementation.
- Return a generic error for invalid, disabled, or blocked access.
- On success, issue a random 256-bit token; persist only its SHA-256 digest.
- Return the raw token once with `expires_at`; set `Cache-Control: no-store`.
- Never log the request body or credential.

### `POST /revoke`

- Accept the session token as a bearer credential.
- Hash it and revoke only the matching active session.
- Return a generic response that does not disclose whether an arbitrary token existed.

### Session validation for later Stage B2

The grade-reading function must validate the bearer token server-side on every request, including expiry, revocation, and current `code_version`. It must not trust a client-side “logged in” flag or a token's mere presence.

## Initial operational limits

These are starting values for testing, not promises of final production capacity:

- Session TTL: 30 minutes.
- Failed attempts: start with no more than 5 attempts per source fingerprint in a 15-minute window, plus a conservative global limiter; use progressive cooldown and tune only after security tests.
- Use progressive cooldown / temporary block and HTTP 429 with `Retry-After`.
- The administrator can disable the gateway immediately by setting `enabled = false`.
- Code rotation increments `code_version`, updates the hash, and invalidates every earlier session without needing to enumerate tokens.

The per-source threshold is a starting safeguard, not a guarantee against distributed guessing. The global limiter, trusted client-IP extraction, and any challenge mechanism must be verified during implementation and security testing before real grades are loaded.

## Privilege model

- Keep gateway tables in `private`; revoke access from `PUBLIC`, `anon`, and `authenticated`.
- No browser role receives table privileges on gateway tables.
- Edge Function server credentials remain in Supabase-managed function secrets only.
- Prefer narrowly scoped server-side database entry points for gateway operations. If PostgREST RPC is used, expose only minimal wrapper functions and grant execution solely to the server role; internal logic stays in `private`.
- Do not add `anon` SELECT grants or policies to academic tables.
- Keep all academic table RLS policies from Stage 4A unchanged in B1.

## Browser handling

- Keep the session token in memory where practical; do not put it in local storage, URL parameters, analytics, or logs.
- Send it only over HTTPS in the Authorization header.
- Do not cache grade responses; use `Cache-Control: no-store`.
- Clear the in-memory token on explicit exit and when the server reports expiry/revocation.
- Do not modify the existing public navigation or page behavior as part of B1.

## Acceptance criteria

1. Existing public Provicom pages and their tests remain unchanged.
2. The shared code is exactly 10 numeric digits, accepted as a string including any leading zeroes.
3. No database change is applied as part of this specification PR.
4. A wrong, missing, disabled, expired, or revoked credential cannot produce a valid session.
5. Repeated invalid attempts are throttled atomically.
6. Raw shared code and raw session token never appear in database rows, logs, Git history, or frontend bundles.
7. Rotating the code invalidates prior sessions.
8. Browser roles cannot read gateway tables or academic grade tables directly.
9. The Edge Function can only issue a read-only session; grade reading is deferred to B2.
10. Security tests use synthetic data only; no real student grades are introduced.

## Explicitly out of scope

- Supabase Auth, lecturer/student accounts, and role provisioning.
- Grade portal UI and grade-query endpoint (Stage B2/B3).
- Spreadsheet import automation.
- Any change to the current public Provicom frontend.
- Production credential provisioning or deployment.

## References

- Supabase Edge Functions: https://supabase.com/docs/guides/functions
- Edge Function secrets: https://supabase.com/docs/guides/functions/secrets
- Securing Supabase Data API: https://supabase.com/docs/guides/api/securing-your-api
