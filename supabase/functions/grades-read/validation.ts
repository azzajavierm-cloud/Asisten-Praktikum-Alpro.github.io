const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export type GradesReadRequest = {
  classId: string;
  assessmentId?: string;
  page: number;
  pageSize: number;
  from: number;
  to: number;
};

export function parseGradesReadRequest(value: unknown): GradesReadRequest | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const input = value as Record<string, unknown>;
  if (typeof input.class_id !== "string" || !UUID_PATTERN.test(input.class_id)) return null;

  if (input.assessment_id !== undefined &&
      (typeof input.assessment_id !== "string" || !UUID_PATTERN.test(input.assessment_id))) {
    return null;
  }

  const page = input.page === undefined ? 1 : input.page;
  const pageSize = input.page_size === undefined ? 50 : input.page_size;
  if (!Number.isSafeInteger(page) || (page as number) < 1 || (page as number) > 10000) return null;
  if (!Number.isSafeInteger(pageSize) || (pageSize as number) < 1 || (pageSize as number) > 100) return null;

  const normalizedPage = page as number;
  const normalizedPageSize = pageSize as number;
  const from = (normalizedPage - 1) * normalizedPageSize;

  return {
    classId: input.class_id,
    ...(typeof input.assessment_id === "string" ? { assessmentId: input.assessment_id } : {}),
    page: normalizedPage,
    pageSize: normalizedPageSize,
    from,
    to: from + normalizedPageSize - 1,
  };
}
