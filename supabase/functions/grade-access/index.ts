import { createClient } from "npm:@supabase/supabase-js@2.57.4";
import { argon2idAsync } from "npm:@noble/hashes@2.2.0/argon2.js";

const encoder = new TextEncoder();
const jsonHeaders = { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" };
const codePattern = /^[0-9]{10}$/;

function response(status: number, body: Record<string, unknown>, extra: Record<string,string> = {}) {
  return new Response(JSON.stringify(body), { status, headers: { ...jsonHeaders, ...extra } });
}
function base64url(bytes: Uint8Array) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}
function fromHex(hex: string) {
  if (!/^[0-9a-f]+$/i.test(hex) || hex.length % 2) throw new Error("invalid hex");
  return Uint8Array.from(hex.match(/.{2}/g)!, (pair) => parseInt(pair, 16));
}
function toHex(bytes: Uint8Array) {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}
function constantTimeEqual(a: string, b: string) {
  const left = encoder.encode(a);
  const right = encoder.encode(b);
  let diff = left.length ^ right.length;
  const size = Math.max(left.length, right.length);
  for (let i = 0; i < size; i++) diff |= (left[i] ?? 0) ^ (right[i] ?? 0);
  return diff === 0;
}
async function sha256(value: string) {
  return toHex(new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(value))));
}
async function hmacHex(secret: string, value: string) {
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return toHex(new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(value))));
}
function getTrustedSource(req: Request) {
  // Only use a plausible address from the Cloudflare edge header.
  // If unavailable, skip source-specific throttling instead of grouping all users together.
  const source = req.headers.get("cf-connecting-ip")?.trim();
  return source && source.length <= 64 && /^[0-9a-fA-F:.]+$/.test(source) ? source : null;
}
function getCors(req: Request) {
  const allowed = Deno.env.get("GRADE_PORTAL_ORIGIN");
  const origin = req.headers.get("origin");
  if (!origin) return {};
  if (!allowed || origin !== allowed) return null;
  return {
    "access-control-allow-origin": allowed,
    "access-control-allow-methods": "POST, OPTIONS",
    "access-control-allow-headers": "authorization, content-type, x-grade-admin-key",
    "vary": "Origin",
  };
}

Deno.serve(async (req) => {
  const cors = getCors(req);
  if (cors === null) return response(403, { error: "Origin not allowed" });
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (req.method !== "POST") return response(405, { error: "Method not allowed" }, cors);
  if (!req.headers.get("content-type")?.toLowerCase().startsWith("application/json")) {
    return response(415, { error: "Unsupported media type" }, cors);
  }
  const contentLength = Number(req.headers.get("content-length") || "0");
  if (contentLength > 2048) return response(413, { error: "Request too large" }, cors);
  const reader = req.body?.getReader();
  if (!reader) return response(400, { error: "Invalid request" }, cors);
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    totalBytes += value.byteLength;
    if (totalBytes > 2048) {
      await reader.cancel();
      return response(413, { error: "Request too large" }, cors);
    }
    chunks.push(value);
  }
  const bodyBytes = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    bodyBytes.set(chunk, offset);
    offset += chunk.byteLength;
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const pepper = Deno.env.get("GRADE_ACCESS_PEPPER");
  const adminKey = Deno.env.get("GRADE_ACCESS_ADMIN_KEY");
  if (!supabaseUrl || !serviceKey || !pepper || pepper.length < 32 || !adminKey || adminKey.length < 32) {
    return response(503, { error: "Access gateway is not configured" }, cors);
  }
  const db = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

  let body: Record<string, unknown>;
  try {
    body = JSON.parse(new TextDecoder().decode(bodyBytes));
    if (!body || typeof body !== "object" || Array.isArray(body)) throw new Error("invalid body");
  } catch {
    return response(400, { error: "Invalid request" }, cors);
  }

  const action = body.action;
  const trustedSource = getTrustedSource(req);
  const sourceFingerprint = trustedSource ? await hmacHex(pepper, trustedSource) : null;
  const now = new Date();

  if (action === "rotate") {
    const suppliedAdmin = req.headers.get("x-grade-admin-key") ?? "";
    if (!constantTimeEqual(suppliedAdmin, adminKey)) return response(401, { error: "Unauthorized" }, cors);
    const code = body.code;
    if (typeof code !== "string" || !codePattern.test(code)) {
      return response(400, { error: "Code must contain exactly 10 digits" }, cors);
    }
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const hash = await argon2idAsync(encoder.encode(`grade-access-code:v1:${code}:${pepper}`), salt, { t: 2, m: 32768, p: 1, dkLen: 32 });
    const { data: current, error: readError } = await db.from("grade_access_config").select("code_version").eq("id", 1).maybeSingle();
    if (readError) return response(500, { error: "Could not update access configuration" }, cors);
    const version = Number(current?.code_version ?? 0) + 1;
    const { error: configError } = await db.from("grade_access_config").upsert({
      id: 1, code_hash: toHex(hash), code_salt: toHex(salt), code_version: version,
      enabled: true, session_ttl_seconds: 1800, updated_at: now.toISOString(),
    });
    if (configError) return response(500, { error: "Could not update access configuration" }, cors);
    const { error: revokeError } = await db.from("grade_access_sessions").update({ revoked_at: now.toISOString() }).is("revoked_at", null);
    if (revokeError) return response(500, { error: "Code updated, but session revocation requires attention" }, cors);
    await db.from("grade_access_audit").insert({ event_type: "code_rotated", code_version: version, source_fingerprint: sourceFingerprint });
    return response(200, { ok: true, code_version: version, sessions_revoked: true }, cors);
  }

  if (action === "verify") {
    const { data: limit, error: limitError } = await db.rpc("check_grade_access_rate_limit", {
      p_source_fingerprint: sourceFingerprint,
      p_now: now.toISOString(),
    }).maybeSingle();
    if (limitError) return response(503, { error: "Access gateway is unavailable" }, cors);
    if (!limit?.allowed) {
      await db.from("grade_access_audit").insert({ event_type: "rate_limited", source_fingerprint: sourceFingerprint });
      return response(429, { error: "Too many failed attempts. Try again later." }, { ...cors, "retry-after": "900" });
    }
    const code = body.code;
    const { data: config, error: configError } = await db.from("grade_access_config")
      .select("code_hash, code_salt, code_version, enabled, session_ttl_seconds").eq("id", 1).maybeSingle();
    if (configError || !config || !config.enabled) return response(503, { error: "Access gateway is unavailable" }, cors);
    if (typeof code !== "string" || !codePattern.test(code)) {
      const { error: rateRecordError } = await db.rpc("record_grade_access_failure", {
        p_source_fingerprint: sourceFingerprint,
        p_now: now.toISOString(),
      });
      if (rateRecordError) return response(503, { error: "Access gateway is unavailable" }, cors);
      await db.from("grade_access_audit").insert({ event_type: "verify_failed", code_version: config.code_version, source_fingerprint: sourceFingerprint });
      return response(401, { error: "Invalid access code" }, cors);
    }
    const calculated = await argon2idAsync(encoder.encode(`grade-access-code:v1:${code}:${pepper}`), fromHex(config.code_salt), { t: 2, m: 32768, p: 1, dkLen: 32 });
    if (!constantTimeEqual(toHex(calculated), config.code_hash)) {
      const { error: rateRecordError } = await db.rpc("record_grade_access_failure", {
        p_source_fingerprint: sourceFingerprint,
        p_now: now.toISOString(),
      });
      if (rateRecordError) return response(503, { error: "Access gateway is unavailable" }, cors);
      await db.from("grade_access_audit").insert({ event_type: "verify_failed", code_version: config.code_version, source_fingerprint: sourceFingerprint });
      return response(401, { error: "Invalid access code" }, cors);
    }
    if (sourceFingerprint) {
      await db.rpc("clear_grade_access_source_attempts", { p_source_fingerprint: sourceFingerprint });
    }
    const tokenBytes = crypto.getRandomValues(new Uint8Array(32));
    const token = base64url(tokenBytes);
    const tokenHash = await sha256(token);
    const expiresAt = new Date(now.getTime() + Number(config.session_ttl_seconds) * 1000);
    const { data: session, error: sessionError } = await db.from("grade_access_sessions").insert({
      token_hash: tokenHash, code_version: config.code_version, expires_at: expiresAt.toISOString(),
    }).select("id").single();
    if (sessionError) return response(500, { error: "Could not create access session" }, cors);
    await db.from("grade_access_audit").insert([
      { event_type: "verify_success", session_id: session.id, code_version: config.code_version, source_fingerprint: sourceFingerprint },
      { event_type: "session_created", session_id: session.id, code_version: config.code_version, source_fingerprint: sourceFingerprint },
    ]);
    return response(200, { token, expires_at: expiresAt.toISOString() }, cors);
  }

  if (action === "revoke" || action === "check") {
    const bearer = req.headers.get("authorization")?.match(/^Bearer ([A-Za-z0-9_-]{40,60})$/)?.[1];
    if (!bearer) return response(401, { error: "Invalid or expired session" }, cors);
    const tokenHash = await sha256(bearer);
    const { data: session, error: sessionError } = await db.from("grade_access_sessions")
      .select("id, code_version, expires_at, revoked_at").eq("token_hash", tokenHash).maybeSingle();
    const { data: config } = await db.from("grade_access_config").select("code_version, enabled").eq("id", 1).maybeSingle();
    const valid = !sessionError && session && !session.revoked_at && new Date(session.expires_at) > now &&
      config?.enabled && Number(session.code_version) === Number(config.code_version);
    if (!valid) {
      await db.from("grade_access_audit").insert({ event_type: "session_invalid", source_fingerprint: sourceFingerprint });
      return response(401, { error: "Invalid or expired session" }, cors);
    }
    if (action === "revoke") {
      const { error } = await db.from("grade_access_sessions").update({ revoked_at: now.toISOString() }).eq("id", session.id);
      if (error) return response(500, { error: "Could not revoke session" }, cors);
      await db.from("grade_access_audit").insert({ event_type: "session_revoked", session_id: session.id, code_version: session.code_version, source_fingerprint: sourceFingerprint });
      return response(200, { ok: true }, cors);
    }
    await db.from("grade_access_sessions").update({ last_used_at: now.toISOString() }).eq("id", session.id);
    return response(200, { ok: true, expires_at: session.expires_at }, cors);
  }

  return response(400, { error: "Unknown action" }, cors);
});
