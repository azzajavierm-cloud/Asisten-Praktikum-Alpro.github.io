# Stage 4B.2 — Private Grades Read API

## Scope

Adds a read-only Edge Function for retrieving grade records from the private academic schema. The public Provicom frontend is not changed. No migration is required and no real academic data is inserted.

## Endpoint

- Function: `grades-read`
- Method: `POST`
- Authentication: `Authorization: Bearer <session-token>`
- Request body:

```json
{
  "class_id": "UUID",
  "assessment_id": "UUID (optional)",
  "page": 1,
  "page_size": 50
}
```

- `class_id` is required.
- `assessment_id` is optional.
- Page defaults to 1; page size defaults to 50 and is capped at 100.
- The response includes class and semester metadata, assessment definitions, grade rows, and pagination totals.
- Responses use `Cache-Control: no-store`.

## Authorization and data protection

- The function hashes the bearer token with SHA-256 and looks up only its digest in `grade_access_sessions`.
- It rejects missing, expired, revoked, disabled, or old-code-version sessions.
- It uses the server-side Supabase service-role key only inside the Edge Function.
- It returns only the selected class and page of grade records.
- It exposes no insert, update, delete, export-all, or provisioning operation.
- Exact-origin CORS uses the existing `GRADE_PORTAL_ORIGIN` secret.
- The function has no dependence on campus IP or Wi-Fi.
- The function does not return the session token or any access-code material.

## Important access-model limitation

The current access code is shared by all lecturers and does not identify an individual lecturer. Therefore B2 cannot enforce `class_staff` assignments: every person holding a valid shared code can request any class UUID. This matches the current shared-code gateway model but is not per-lecturer authorization. Do not describe this as individual lecturer access control. If class-level separation is required, the project must add individual identity or a separate class-specific credential model before real grades are exposed.

## Tests

Run:

```sh
npm test -- --run
```

The B2 tests cover request shape, UUID validation, optional assessment filtering, and pagination bounds. Integration tests against a populated database are still required before loading real grades.

## Deployment order (after PR approval)

1. Deploy `grades-read` with platform JWT verification disabled because the function validates the existing opaque session itself.
2. Keep `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, and `GRADE_PORTAL_ORIGIN` in Supabase Edge Function Secrets only.
3. Test CORS, missing/invalid/revoked/expired sessions, code rotation invalidation, unknown class, valid class, assessment filter, pagination, and direct browser-role denial.
4. Use synthetic test records only. Do not load real grades until the integration and security tests pass.
5. Do not merge this PR or deploy to production until the user explicitly approves after review.
