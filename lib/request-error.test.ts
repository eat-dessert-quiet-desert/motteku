import { describe, expect, it } from "vitest";
import { requestErrorLine } from "./request-error.ts";

const context = { routePath: "/o/[token]", routeType: "action" };

function parsed(line: string): Record<string, unknown> {
  return JSON.parse(line) as Record<string, unknown>;
}

describe("requestErrorLine", () => {
  it("経路の形と例外を1行の JSON にする", () => {
    const line = requestErrorLine(new Error("boom"), "POST", context);
    expect(line).not.toContain("\n");
    expect(parsed(line)).toMatchObject({
      event: "request_error",
      method: "POST",
      routePath: "/o/[token]",
      routeType: "action",
      errors: [{ name: "Error", message: "boom" }],
    });
  });

  it("cause を辿り、digest を残す", () => {
    const inner = new Error("UNIQUE constraint failed: claims.item_id");
    const outer = Object.assign(new Error("Failed query", { cause: inner }), { digest: "123" });
    const errors = parsed(requestErrorLine(outer, "POST", context)).errors as {
      message: string;
      digest?: string;
      stack?: string;
    }[];
    expect(errors.map((e) => e.message)).toEqual(["Failed query", "UNIQUE constraint failed: claims.item_id"]);
    expect(errors[0]?.digest).toBe("123");
    expect(errors.map((e) => e.stack !== undefined)).toEqual([true, false]);
  });

  it("循環する cause でも止まる", () => {
    const e = new Error("loop");
    e.cause = e;
    expect((parsed(requestErrorLine(e, "GET", context)).errors as unknown[]).length).toBe(5);
  });

  it("Error でない値も書く", () => {
    expect(parsed(requestErrorLine("oops", "GET", context)).errors).toEqual([{ name: "string", message: "oops" }]);
  });
});
