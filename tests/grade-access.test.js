import { describe, it, expect } from "vitest";

const codePattern = /^[0-9]{10}$/;

describe("Stage 4B.1 shared access code contract", () => {
  it("accepts exactly ten ASCII digits", () => {
    expect(codePattern.test("0123456789")).toBe(true);
    expect(codePattern.test("9876543210")).toBe(true);
  });

  it("preserves leading zeroes by treating the code as a string", () => {
    const code = "0000000042";
    expect(code).toHaveLength(10);
    expect(codePattern.test(code)).toBe(true);
  });

  it("rejects short, long, non-digit, and non-ASCII numeric input", () => {
    for (const code of ["123456789", "12345678901", "12345a7890", "１２３４５６７８９０", ""]) {
      expect(codePattern.test(code)).toBe(false);
    }
  });
});
