import { DrizzleQueryError } from "drizzle-orm/errors";
import { describe, expect, it } from "vitest";
import { requestErrorLine } from "./request-error.ts";

const secret = "private-fixture";
const dbError = new DrizzleQueryError(
  "insert into example values (?)",
  [secret],
  new Error("UNIQUE constraint failed: " + secret),
);

describe("requestErrorLine", () => {
  it.each([secret, new Error(secret), new Error("outer", { cause: new Error(secret) }), dbError])(
    "可変の経路・例外・フレームワークの自由文を記録しない",
    (error) => {
      const line = requestErrorLine(error, secret, {
        routePath: "/unknown/" + secret,
        routeType: secret,
        renderSource: secret,
      });
      expect(line).not.toContain(secret);
      expect(JSON.parse(line)).toMatchObject({
        event: "request_error",
        routePath: "other",
        routeType: "other",
        method: "other",
      });
    },
  );

  it("既知の経路と例外の分類を集計できる", () => {
    expect(JSON.parse(requestErrorLine(dbError, "POST", { routePath: "/s/[token]", routeType: "action" }))).toEqual({
      event: "request_error",
      routePath: "/s/[token]",
      routeType: "action",
      method: "POST",
      category: "db_conflict",
    });
  });
});
