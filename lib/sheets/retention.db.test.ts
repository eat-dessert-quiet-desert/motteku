import { afterAll, beforeAll, expect, it } from "vitest";
import { startTestDb, type TestDb } from "../testing/d1.ts";
import { isCapacityViolation } from "../db/errors.ts";
import { insertSheet } from "./create.ts";
import { expireSheets } from "./retention.ts";
import { SHEET_RETENTION_DAYS } from "./limits.ts";

let t: TestDb;
beforeAll(async () => {
  t = await startTestDb();
});
afterAll(async () => {
  await t.dispose();
});

it("期限の内側と境界を残し、期限を過ぎた表とその子だけを消す", async () => {
  const input = { title: "持ち寄り", items: [{ name: "器", required: 1 }] };
  await insertSheet(t.db, input);
  const item = await t.d1
    .prepare(
      "SELECT items.id, sheet_id FROM items JOIN sheets ON sheets.id = items.sheet_id WHERE sheets.title = '持ち寄り'",
    )
    .first<{ id: string; sheet_id: string }>();
  if (!item) throw new Error("品目がない");
  const at = t.d1.prepare("UPDATE sheets SET updated_at = ? WHERE id = ?").bind(0, item.sheet_id);
  const last = () =>
    t.d1.prepare("SELECT updated_at FROM sheets WHERE id = ?").bind(item.sheet_id).first<number>("updated_at");
  const participant = t.d1
    .prepare("INSERT INTO participants VALUES ('p', ?, '参加者', 'p-key', 0, 0)")
    .bind(item.sheet_id);
  const claim = t.d1.prepare("INSERT INTO claims VALUES ('c', ?, 'p', 1, 0, 0)").bind(item.id);
  await t.d1.batch([participant, at, claim]);
  expect(await last()).toBeGreaterThan(0);
  await t.d1.batch([at, t.d1.prepare("DELETE FROM claims WHERE id = 'c'")]);
  expect(await last()).toBeGreaterThan(0);
  await t.d1.batch([claim, at]);
  const cutoff = SHEET_RETENTION_DAYS * 86_400_000;
  await expireSheets(t.db, cutoff);
  expect(await last()).toBe(0);
  await insertSheet(t.db, { ...input, title: "新しい表" });
  await expireSheets(t.db, cutoff + 1);
  expect(await last()).toBeNull();
  expect(await t.d1.prepare("SELECT id FROM participants WHERE id = 'p'").first()).toBeNull();
  expect(await t.d1.prepare("SELECT id FROM claims WHERE id = 'c'").first()).toBeNull();
  expect(await t.d1.prepare("SELECT id FROM items WHERE id = ?").bind(item.id).first()).toBeNull();
  expect(await t.d1.prepare("SELECT title FROM sheets WHERE title = '新しい表'").first("title")).toBe("新しい表");
});

it("参加者の上限は表ごとに適用する", async () => {
  await t.d1
    .prepare("INSERT INTO sheets VALUES ('one', '', 'first', 'first', 0, 0), ('two', '', 'second', 'second', 0, 0)")
    .run();
  await t.d1
    .prepare(
      `WITH RECURSIVE numbers(n) AS (VALUES(1) UNION ALL SELECT n+1 FROM numbers WHERE n < 200)
    INSERT INTO participants SELECT 'p'||n, 'one', '名'||n, 'key'||n, 0, 0 FROM numbers`,
    )
    .run();
  const insert = (id: string) =>
    t.d1.prepare("INSERT INTO participants VALUES ('extra', ?, '名', 'key-extra', 0, 0)").bind(id).run();
  await expect(insert("one")).rejects.toSatisfy(isCapacityViolation);
  await expect(insert("two")).resolves.toBeDefined();
});

it("表の上限では新規作成だけが止まり、作成済みの再送が通る", async () => {
  const input = { title: "上限", items: [{ name: "器", required: 1 }] };
  const intent = "C".repeat(22);
  const first = await insertSheet(t.db, input, intent);
  await t.d1
    .prepare(
      `WITH RECURSIVE numbers(n) AS (SELECT count(*)+1 FROM sheets UNION ALL SELECT n+1 FROM numbers WHERE n < 2000)
    INSERT INTO sheets SELECT 'sheet'||n, '', 'hash'||n, 'token'||n, 0, 0 FROM numbers`,
    )
    .run();
  await expect(insertSheet(t.db, input)).rejects.toSatisfy(isCapacityViolation);
  expect(await insertSheet(t.db, input, intent)).toEqual(first);
});
