import { describe, expect, it } from "vitest";
import { NOTICE_BASE_MS, NOTICE_MAX_MS, NOTICE_PER_CHAR_MS, noticeDurationMs } from "./toast-duration.ts";

describe("noticeDurationMs", () => {
  it("文字数に比例して延び、上限で止まる", () => {
    expect(noticeDurationMs("")).toBe(NOTICE_BASE_MS);
    expect(noticeDurationMs("作成")).toBe(NOTICE_BASE_MS + 2 * NOTICE_PER_CHAR_MS);
    expect(noticeDurationMs("あ".repeat(1000))).toBe(NOTICE_MAX_MS);
  });
});
