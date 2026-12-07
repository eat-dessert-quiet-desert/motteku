/**
 * 「子を持つ表の作り直しは台帳に書いても通さない」（lib/db/migration-ledger.ts）の前提を、本番と同じ workerd の D1 で固定する。
 * D1 が作り直しで子の行を消さなくなったら、このテストが落ちる。そのときは禁止を緩めてよい。
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startTestDb, type TestDb } from "../testing/d1.ts";

let t: TestDb;
beforeAll(async () => {
  t = await startTestDb();
});
afterAll(async () => {
  await t.dispose();
});

/** drizzle-kit が SQLite で出す表の作り直し（CHECK や NOT NULL を足したときの形）。 */
const RECREATE_PARENT = [
  "PRAGMA foreign_keys=OFF",
  "CREATE TABLE `__new_rp` (`id` text PRIMARY KEY NOT NULL, `name` text NOT NULL, CONSTRAINT `rp_name` CHECK(length(`name`) > 0))",
  'INSERT INTO `__new_rp`("id", "name") SELECT "id", "name" FROM `rp`',
  "DROP TABLE `rp`",
  "ALTER TABLE `__new_rp` RENAME TO `rp`",
  "PRAGMA foreign_keys=ON",
];

describe("D1 での表の作り直し", () => {
  it("PRAGMA foreign_keys=OFF を付けても、親を作り直すと on delete cascade で子の行が消える", async () => {
    const { d1 } = t;
    await d1.batch(
      [
        "CREATE TABLE `rp` (`id` text PRIMARY KEY NOT NULL, `name` text NOT NULL)",
        "CREATE TABLE `rc` (`id` text PRIMARY KEY NOT NULL, `rp_id` text NOT NULL REFERENCES `rp`(`id`) ON DELETE cascade)",
        "INSERT INTO `rp` VALUES ('a', 'x'), ('b', 'y')",
        "INSERT INTO `rc` VALUES ('1', 'a'), ('2', 'b')",
      ].map((s) => d1.prepare(s)),
    );
    await d1.batch(RECREATE_PARENT.map((s) => d1.prepare(s)));
    const count = async (table: string) =>
      (await d1.prepare(`select count(*) as n from \`${table}\``).first<{ n: number }>())?.n;
    expect(await count("rp")).toBe(2);
    expect(await count("rc")).toBe(0);
  });
});
