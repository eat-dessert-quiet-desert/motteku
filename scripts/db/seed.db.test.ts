/**
 * seed を流した使い捨ての D1 で、制約が許す形の端が揃っているかを数える（仕様 db の DB20。scripts/db/seed-shapes.ts）。
 * 列や区分の値を足して seed に無ければ落ちる。seed に足すか、作れない理由を `SHAPES_NOT_SEEDED` に書く。
 */
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { claims, items, participants } from "../../lib/db/schema.ts";
import * as schema from "../../lib/db/schema.ts";
import { startTestDb, type TestDb } from "../../lib/testing/d1.ts";
import { missingShapes, shapesOf, SHAPES_NOT_SEEDED } from "./seed-shapes.ts";
import { runSeed } from "./seed.ts";

let t: TestDb;
beforeAll(async () => {
  t = await startTestDb();
  await runSeed(t.db);
});
afterAll(async () => {
  await t.dispose();
});

describe("seed の形", () => {
  it("走査が空振りしていない", async () => {
    const shapes = shapesOf(schema);
    expect(shapes.filter((s) => s.label.endsWith(" has rows")).length).toBeGreaterThanOrEqual(4);
    await t.d1.batch(
      [
        "CREATE TABLE `shape_sample` (`memo` text, `kind` text NOT NULL)",
        "INSERT INTO `shape_sample` VALUES ('a', 'plain')",
      ].map((s) => t.d1.prepare(s)),
    );
    const sample = [
      { label: "empty_sample has rows", sql: "select 1 from sqlite_master where name = 'empty_sample' limit 1" },
      { label: "shape_sample has rows", sql: 'select 1 from "shape_sample" limit 1' },
      { label: "shape_sample.memo is null", sql: 'select 1 from "shape_sample" where "memo" is null limit 1' },
      { label: "shape_sample.kind = pinned", sql: `select 1 from "shape_sample" where "kind" = 'pinned' limit 1` },
    ];
    expect(await missingShapes(t.d1, sample)).toEqual([
      "empty_sample has rows",
      "shape_sample.kind = pinned",
      "shape_sample.memo is null",
    ]);
  });

  it("欠けている形は、作れない理由を書いたものだけ", async () => {
    expect(
      await missingShapes(t.d1, shapesOf(schema)),
      "seed（scripts/db/seed.ts）にその形の行を足すか、作れない理由を SHAPES_NOT_SEEDED に書く。もう欠けていない形は台帳から消す",
    ).toEqual(Object.keys(SHAPES_NOT_SEEDED).sort());
  });

  it("作れない形の台帳に理由がある", () => {
    expect(Object.entries(SHAPES_NOT_SEEDED).filter(([, why]) => why.trim() === "")).toEqual([]);
  });
});

describe("見本の中身", () => {
  it("埋まった品目・途中の品目・引き受けの無い品目・幹事が直した品目・何も引き受けていない参加者がある", async () => {
    const rows = await t.db
      .select({ id: items.id, required: items.required, revision: items.revision, claimed: claims.quantity })
      .from(items)
      .leftJoin(claims, eq(claims.itemId, items.id));
    const totals = new Map<string, { required: number; revision: number; claimed: number }>();
    for (const r of rows) {
      const prev = totals.get(r.id) ?? { required: r.required, revision: r.revision, claimed: 0 };
      totals.set(r.id, { ...prev, claimed: prev.claimed + (r.claimed ?? 0) });
    }
    const all = [...totals.values()];
    expect(all.some((i) => i.claimed === i.required)).toBe(true);
    expect(all.some((i) => i.claimed > 0 && i.claimed < i.required)).toBe(true);
    expect(all.some((i) => i.claimed === 0)).toBe(true);
    expect(all.some((i) => i.revision > 1)).toBe(true);

    const claimers = new Set((await t.db.select({ p: claims.participantId }).from(claims)).map((r) => r.p));
    const people = await t.db.select({ id: participants.id }).from(participants);
    expect(people.some((p) => !claimers.has(p.id))).toBe(true);
  });

  it("流し直しても落ちず、表が足される", async () => {
    const again = await runSeed(t.db);
    expect(again.map((s) => s.title)).toEqual(["BBQ", "花見"]);
    expect(new Set(again.map((s) => s.organizerPath)).size).toBe(2);
  });
});
