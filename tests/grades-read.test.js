import { describe, it, expect } from "vitest";
import { parseGradesReadRequest } from "../supabase/functions/grades-read/validation.ts";

const classId = "123e4567-e89b-42d3-a456-426614174000";
const assessmentId = "123e4567-e89b-42d3-a456-426614174001";

describe("Stage 4B.2 private grades read request contract", () => {
  it("requires a valid class UUID and applies safe defaults", () => {
    expect(parseGradesReadRequest({ class_id: classId })).toMatchObject({
      classId,
      page: 1,
      pageSize: 50,
      from: 0,
      to: 49,
    });
  });

  it("accepts optional assessment filter and bounded pagination", () => {
    expect(parseGradesReadRequest({
      class_id: classId,
      assessment_id: assessmentId,
      page: 3,
      page_size: 25,
    })).toMatchObject({
      classId,
      assessmentId,
      page: 3,
      pageSize: 25,
      from: 50,
      to: 74,
    });
  });

  it("rejects malformed identifiers and invalid pagination", () => {
    for (const input of [
      {},
      { class_id: "not-a-uuid" },
      { class_id: classId, assessment_id: "bad-id" },
      { class_id: classId, page: 0 },
      { class_id: classId, page: 10001 },
      { class_id: classId, page_size: 101 },
      { class_id: classId, page_size: 1.5 },
      null,
    ]) {
      expect(parseGradesReadRequest(input)).toBeNull();
    }
  });

  it("does not coerce numeric strings", () => {
    expect(parseGradesReadRequest({ class_id: classId, page: "2" })).toBeNull();
  });
});
