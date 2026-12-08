import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { cspReports } from "../db/schema.ts";
import { startTestDb, type TestDb } from "../testing/d1.ts";
import { jstMidnightUtc } from "../time.ts";
import type { CspViolation } from "./report.ts";
import { DAILY_ROW_CAP, recordCspViolations } from "./store.ts";

let t: TestDb;
beforeAll(async () => {
  t = await startTestDb();
});
afterAll(async () => {
  await t.dispose();
});

function violation(i: number): CspViolation {
  return { directive: "script-src-elem", blocked: `https://x${i}.example`, page: "/", source: "" };
}

/** テストごとに別の日を使う（同じファイルの中では行を共有する）。 */
async function rowsOn(day: string) {
  return t.db.select().from(cspReports).where(eq(cspReports.day, day));
}

describe("CSP の違反の記録", () => {
  it("同じ日・同じ違反は1行にまとめて回数を足す", async () => {
    const now = jstMidnightUtc(2026, 1, 1);
    await recordCspViolations(t.db, [violation(1), violation(1)], now);
    await recordCspViolations(t.db, [violation(1)], now);
    const rows = await rowsOn("2026-01-01");
    expect(rows.map((r) => r.hits)).toEqual([3]);
  });

  it("日（JST）が変われば別の行", async () => {
    await recordCspViolations(t.db, [violation(1)], jstMidnightUtc(2026, 2, 1));
    await recordCspViolations(t.db, [violation(1)], jstMidnightUtc(2026, 2, 2));
    expect(await rowsOn("2026-02-01")).toHaveLength(1);
    expect(await rowsOn("2026-02-02")).toHaveLength(1);
  });

  it(`新しい行は1日 ${DAILY_ROW_CAP} 行まで。既にある行の回数は上限の後も足す`, async () => {
    const now = jstMidnightUtc(2026, 3, 1);
    const many = Array.from({ length: DAILY_ROW_CAP + 10 }, (_, i) => violation(i));
    await recordCspViolations(t.db, many, now);
    await recordCspViolations(t.db, [violation(0), violation(DAILY_ROW_CAP + 20)], now);
    const rows = await rowsOn("2026-03-01");
    expect(rows).toHaveLength(DAILY_ROW_CAP);
    expect(rows.find((r) => r.blocked === "https://x0.example")?.hits).toBe(2);
    // 上限は日ごと。次の日はまた入る。
    await recordCspViolations(t.db, [violation(0)], jstMidnightUtc(2026, 3, 2));
    expect(await rowsOn("2026-03-02")).toHaveLength(1);
  });

  it("違反が0件なら何もしない", async () => {
    await expect(recordCspViolations(t.db, [], jstMidnightUtc(2026, 4, 1))).resolves.toBeUndefined();
    expect(await rowsOn("2026-04-01")).toEqual([]);
  });
});
