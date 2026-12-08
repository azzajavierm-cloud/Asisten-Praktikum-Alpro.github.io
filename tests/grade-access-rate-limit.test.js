import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const edgeFunction = readFileSync(
  resolve(process.cwd(), "supabase/functions/grade-access/index.ts"),
  "utf8",
);
const migration = readFileSync(
  resolve(process.cwd(), "supabase/migrations/20261208090000_fix_grade_access_failed_attempt_rate_limit.sql"),
  "utf8",
);

describe("Stage 4B.1 failed-verification rate limiting", () => {
  it("checks rate limits before verifying a submitted code", () => {
    const verifyStart = edgeFunction.indexOf('if (action === "verify")');
    const rateCheck = edgeFunction.indexOf('db.rpc("check_grade_access_rate_limit"', verifyStart);
    const hashCheck = edgeFunction.indexOf("argon2idAsync(encoder.encode(`grade-access-code:v1:${code}", verifyStart);
    expect(verifyStart).toBeGreaterThanOrEqual(0);
    expect(rateCheck).toBeGreaterThan(verifyStart);
    expect(rateCheck).toBeLessThan(hashCheck);
  });

  it("records failures for malformed and incorrect codes", () => {
    expect(edgeFunction.match(/db\.rpc\("record_grade_access_failure"/g)).toHaveLength(2);
  });

  it("does not consume a failure attempt for a successful verification", () => {
    expect(edgeFunction).toContain("if (sourceFingerprint) {");
    expect(edgeFunction).not.toContain('db.rpc("consume_grade_access_attempt"');
  });

  it("does not create a shared unknown-source bucket when the edge IP header is absent", () => {
    expect(edgeFunction).toContain('req.headers.get("cf-connecting-ip")?.trim()');
    expect(edgeFunction).toContain("return source && source.length <= 64");
    expect(edgeFunction).toContain("sourceFingerprint = trustedSource ? await hmacHex(pepper, trustedSource) : null");
    expect(edgeFunction).not.toContain('"unknown-source"');
  });

  it("defines read-only checks and failure-only counter updates with separate thresholds", () => {
    expect(migration).toContain("create or replace function public.check_grade_access_rate_limit");
    expect(migration).toContain("create or replace function public.record_grade_access_failure");
    expect(migration).toContain("v_count > 200");
    expect(migration).toContain("v_key <> 'global' and a.failed_attempts + 1 > 5");
    expect(migration).toContain("grant execute on function public.check_grade_access_rate_limit(text, timestamptz)");
    expect(migration).toContain("grant execute on function public.record_grade_access_failure(text, timestamptz)");
  });
});
