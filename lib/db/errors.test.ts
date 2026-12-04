import { describe, expect, it } from "vitest";
import { isUniqueViolation } from "./errors.ts";

const d1Error = new Error("D1_ERROR: UNIQUE constraint failed: participants.sheet_id, participants.display_name");

describe("isUniqueViolation", () => {
  it("包まれた例外の cause まで辿る", () => {
    expect(isUniqueViolation(d1Error)).toBe(true);
    expect(isUniqueViolation(new Error("Failed query", { cause: d1Error }))).toBe(true);
  });

  it("ほかの制約違反・例外でないものは false", () => {
    expect(isUniqueViolation(new Error("CHECK constraint failed: items_required_positive"))).toBe(false);
    expect(isUniqueViolation("UNIQUE constraint failed")).toBe(false);
    expect(isUniqueViolation(undefined)).toBe(false);
  });
});
