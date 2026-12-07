import { createClient } from "npm:@supabase/supabase-js@2.57.4";
import { parseGradesReadRequest } from "./validation.ts";

const encoder = new TextEncoder();
const jsonHeaders = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store, max-age=0",
  "pragma": "no-cache",
};

function response(status: number, body: Record<string, unknown>, extra: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...jsonHeaders, ...extra },
  });
}

function getCors(req: Request) {
  const allowed = Deno.env.get("GRADE_PORTAL_ORIGIN");
  const origin = req.headers.get("origin");
  if (!origin) return {};
  if (!allowed || origin !== allowed) return null;
  return {
    "access-control-allow-origin": allowed,
    "access-control-allow-methods": "POST, OPTIONS",
    "access-control-allow-headers": "authorization, content-type",
    "vary": "Origin",
  };
}

async function readJson(req: Request): Promise<unknown | null> {
  const reader = req.body?.getReader();
  if (!reader) return null;
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > 2048) {
      await reader.cancel();
      throw new Error("REQUEST_TOO_LARGE");
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  try {
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return null;
  }
}

async function sha256(value: string) {
  return Array.from(
    new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(value))),
    (byte) => byte.toString(16).padStart(2, "0"),
  ).join("");
}

Deno.serve(async (req: Request) => {
  const cors = getCors(req);
  if (cors === null) return response(403, { error: "Origin not allowed" });
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (req.method !== "POST") return response(405, { error: "Method not allowed" }, cors);
  if (!req.headers.get("content-type")?.toLowerCase().startsWith("application/json")) {
    return response(415, { error: "Unsupported media type" }, cors);
  }
  const contentLength = Number(req.headers.get("content-length") || "0");
  if (contentLength > 2048) return response(413, { error: "Request too large" }, cors);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceKey) {
    return response(503, { error: "Grades API is not configured" }, cors);
  }

  const bearer = req.headers.get("authorization")?.match(/^Bearer ([A-Za-z0-9_-]{40,60})$/)?.[1];
  if (!bearer) return response(401, { error: "Invalid or expired session" }, cors);

  let body: unknown;
  try {
    body = await readJson(req);
  } catch (error) {
    if (error instanceof Error && error.message === "REQUEST_TOO_LARGE") {
      return response(413, { error: "Request too large" }, cors);
    }
    return response(400, { error: "Invalid request" }, cors);
  }
  const input = parseGradesReadRequest(body);
  if (!input) return response(400, { error: "Invalid request parameters" }, cors);

  const db = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const tokenHash = await sha256(bearer);
  const { data: session, error: sessionError } = await db
    .from("grade_access_sessions")
    .select("id, code_version, expires_at, revoked_at")
    .eq("token_hash", tokenHash)
    .maybeSingle();

  if (sessionError || !session || session.revoked_at || new Date(session.expires_at) <= new Date()) {
    return response(401, { error: "Invalid or expired session" }, cors);
  }

  const { data: config, error: configError } = await db
    .from("grade_access_config")
    .select("code_version, enabled")
    .eq("id", 1)
    .maybeSingle();

  if (configError || !config || !config.enabled ||
      Number(session.code_version) !== Number(config.code_version)) {
    return response(401, { error: "Invalid or expired session" }, cors);
  }

  const { data: classInfo, error: classError } = await db
    .from("classes")
    .select("id, code, name, semester_id")
    .eq("id", input.classId)
    .maybeSingle();

  if (classError) return response(500, { error: "Could not read class data" }, cors);
  if (!classInfo) return response(404, { error: "Class not found" }, cors);

  const { data: semester, error: semesterError } = await db
    .from("semesters")
    .select("id, code, name")
    .eq("id", classInfo.semester_id)
    .maybeSingle();

  if (semesterError) return response(500, { error: "Could not read semester data" }, cors);

  let assessmentsQuery = db
    .from("assessments")
    .select("id, code, name, max_score, weight")
    .eq("class_id", input.classId)
    .order("created_at", { ascending: true });
  if (input.assessmentId) assessmentsQuery = assessmentsQuery.eq("id", input.assessmentId);
  const { data: assessments, error: assessmentsError } = await assessmentsQuery;
  if (assessmentsError) return response(500, { error: "Could not read assessment data" }, cors);

  let gradesQuery = db
    .from("grades")
    .select("id, student_id, assessment_id, score, updated_at", { count: "exact" })
    .eq("class_id", input.classId)
    .order("student_id", { ascending: true })
    .order("assessment_id", { ascending: true })
    .range(input.from, input.to);
  if (input.assessmentId) gradesQuery = gradesQuery.eq("assessment_id", input.assessmentId);

  const { data: grades, count, error: gradesError } = await gradesQuery;
  if (gradesError) return response(500, { error: "Could not read grades" }, cors);

  const studentIds = [...new Set((grades ?? []).map((row) => row.student_id))];
  const { data: students, error: studentsError } = studentIds.length
    ? await db.from("students").select("id, student_number, full_name").in("id", studentIds)
    : { data: [], error: null };
  if (studentsError) return response(500, { error: "Could not read student data" }, cors);

  const studentById = new Map((students ?? []).map((student) => [student.id, student]));
  const assessmentById = new Map((assessments ?? []).map((assessment) => [assessment.id, assessment]));
  const rows = (grades ?? []).map((grade) => ({
    id: grade.id,
    student: studentById.get(grade.student_id) ?? null,
    assessment: assessmentById.get(grade.assessment_id) ?? null,
    score: grade.score,
    updated_at: grade.updated_at,
  }));

  await db.from("grade_access_sessions")
    .update({ last_used_at: new Date().toISOString() })
    .eq("id", session.id);

  return response(200, {
    class: classInfo,
    semester: semester ?? null,
    assessments: assessments ?? [],
    grades: rows,
    pagination: {
      page: input.page,
      page_size: input.pageSize,
      total: count ?? 0,
      total_pages: Math.ceil((count ?? 0) / input.pageSize),
    },
  }, cors);
});
