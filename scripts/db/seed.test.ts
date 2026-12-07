import { sql } from "drizzle-orm";
import { check, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { describe, expect, it } from "vitest";
import { checkOf } from "../../lib/db/values.ts";
import { allowedValuesOf, shapesOf } from "./seed-shapes.ts";
import { judgeLocal } from "./seed.ts";

const notes = sqliteTable(
  "notes",
  { id: text("id").notNull(), memo: text("memo"), kind: text("kind").notNull(), size: integer("size").notNull() },
  (t) => [checkOf("notes_kind", t.kind, ["plain", "pinned"]), check("notes_size", sql`${t.size} > 0`)],
);

describe("seed の形の列挙", () => {
  it("行・NULL 可の列の両側・checkOf の許可値を拾い、ほかの CHECK は拾わない", () => {
    expect(shapesOf({ notes, other: 1 }).map((s) => s.label)).toEqual([
      "notes has rows",
      "notes.memo is null",
      "notes.memo is not null",
      "notes.kind = plain",
      "notes.kind = pinned",
    ]);
  });

  it("checkOf が作る CHECK だけを読み戻す", () => {
    expect(allowedValuesOf(`"notes"."kind" in ('plain', 'pinned')`)).toEqual({
      column: "kind",
      values: ["plain", "pinned"],
    });
    expect(allowedValuesOf(`"notes"."size" > 0`)).toBeNull();
    expect(allowedValuesOf(`"notes"."kind" in (1, 2)`)).toBeNull();
  });
});

describe("手元の D1 の判定", () => {
  const files = ["migrations/0000_init.sql", "migrations/0001_item_revision.sql"];

  it("全部当ててあれば通す", () => {
    expect(judgeLocal(["0000_init.sql", "0001_item_revision.sql"], files)).toBeNull();
  });

  it("記録が無い（置き場の取り違え）・当てていないものがあれば止める", () => {
    expect(judgeLocal([], files)).toContain("記録が無い");
    expect(judgeLocal(["0000_init.sql"], files)).toContain("0001_item_revision.sql");
  });
});
