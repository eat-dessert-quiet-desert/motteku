/**
 * 楽観ロックの通し忘れを落とす（仕様 db の DB9 を D1 に読み替えたもの。docs/db.md）。
 *
 * - 版（`revision` 列）を持つ表への UPDATE・upsert（`onConflictDoUpdate`）は、lib/db/revision.ts の `saveIfUnchanged` だけが書く。
 *   1本でも素の `.update()` が残ると、そこだけ版が進まず、古い画面からの書き込みが通る
 * - 版を持たない表への UPDATE・upsert は、版が要らない理由を `UNVERSIONED` に書く。画面から直す表を足したときに、版を付け忘れない
 *
 * 表は schema の export 名と SQL の表名の両方で拾う。変数に入れ直した表（`const t = items; db.update(t)`）は拾えないので書かない。
 */
import { is } from "drizzle-orm";
import { getTableConfig, SQLiteTable } from "drizzle-orm/sqlite-core";
import { describe, expect, it } from "vitest";
import * as schema from "../lib/db/schema.ts";
import { lineOf, sourceTexts, stripComments } from "../lib/testing/sources.ts";

const REVISION_FILE = "lib/db/revision.ts";

/** 版を持たずに UPDATE・upsert してよい表（schema の export 名 → 理由）。 */
export const UNVERSIONED: ReadonlyMap<string, string> = new Map([
  [
    "cspReports",
    "画面から直す表ではない。ブラウザの違反の報告の回数を SQL 側で足すだけで、読んでから書き戻す値が無い（lib/csp/store.ts）",
  ],
  [
    "claims",
    "参加者が自分の行だけを直す（参加者の値はそのブラウザだけが持つ）。幹事が直した品目の版は setClaim が同じ文の WHERE で見る",
  ],
]);

export interface TableInfo {
  /** schema の export 名。 */
  readonly name: string;
  readonly revisioned: boolean;
}

/** schema の表を、export 名と SQL の表名の両方から引けるようにする。 */
export function schemaTables(mod: Record<string, unknown>): Map<string, TableInfo> {
  const out = new Map<string, TableInfo>();
  for (const [name, value] of Object.entries(mod)) {
    if (!is(value, SQLiteTable)) continue;
    const config = getTableConfig(value);
    const info = { name, revisioned: config.columns.some((c) => c.name === "revision") };
    out.set(name, info);
    out.set(config.name, info);
  }
  return out;
}

const WRITES: readonly { re: RegExp; upsertOnly?: true }[] = [
  { re: /\.update\(\s*(\w+)\s*\)/g },
  { re: /\.insert\(\s*(\w+)\s*\)/g, upsertOnly: true },
  { re: /\bupdate\s+[`"]?(\w+)[`"]?\s+set\b/gi },
];

/** UPDATE・upsert の書き方の違反を `相対パス:行（理由）` で返す。 */
export function writeOffenders(
  files: readonly { rel: string; text: string }[],
  tables: ReadonlyMap<string, TableInfo>,
  unversioned: ReadonlyMap<string, string>,
): string[] {
  return files.flatMap(({ rel, text }) => {
    if (rel === REVISION_FILE) return [];
    const code = stripComments(text, rel);
    return WRITES.flatMap(({ re, upsertOnly }) =>
      [...code.matchAll(re)].flatMap((m) => {
        const table = tables.get(m[1] ?? "");
        if (table === undefined) return [];
        if (upsertOnly) {
          const rest = code.slice(m.index);
          const statement = rest.slice(0, rest.indexOf(";") === -1 ? undefined : rest.indexOf(";"));
          if (!statement.includes(".onConflictDoUpdate(")) return [];
        }
        const at = `${rel}:${lineOf(code, m.index)}`;
        if (table.revisioned) return [`${at}（${table.name} は版を持つ。${REVISION_FILE} の saveIfUnchanged で書く）`];
        if (unversioned.has(table.name)) return [];
        return [`${at}（${table.name} は版を持たない。columns.ts の revision() を足すか、UNVERSIONED に理由を書く）`];
      }),
    );
  });
}

/** 台帳の行の問題（理由が空・表が無い・もう版を持つ）を返す。 */
export function unversionedOffenders(
  tables: ReadonlyMap<string, TableInfo>,
  unversioned: ReadonlyMap<string, string>,
): string[] {
  return [...unversioned].flatMap(([name, why]) => {
    const table = tables.get(name);
    if (why.trim() === "") return [`UNVERSIONED の ${name}（理由が空）`];
    if (table === undefined) return [`UNVERSIONED の ${name}（schema に無い表）`];
    if (table.revisioned) return [`UNVERSIONED の ${name}（版を持つ表。台帳から消す）`];
    return [];
  });
}

describe("版を持つ表の書き方", () => {
  const tables = schemaTables(schema);
  const files = sourceTexts({ roots: ["app", "lib", "scripts"] });

  it("走査が空振りしていない", () => {
    expect(new Set(tables.values()).size).toBeGreaterThanOrEqual(4);
    expect(tables.get("items")?.revisioned).toBe(true);
    expect(files.map((f) => f.rel)).toContain("lib/db/claims.ts");
    const sample = new Map<string, TableInfo>([
      ["items", { name: "items", revisioned: true }],
      ["notes", { name: "notes", revisioned: false }],
      ["claims", { name: "claims", revisioned: false }],
    ]);
    const allow = new Map([["claims", "自分の行だけ"]]);
    expect(
      writeOffenders(
        [
          { rel: "a.ts", text: `db.update(items).set({ name });` },
          { rel: "b.ts", text: `db.insert(items).values(v)\n  .onConflictDoUpdate({ target: items.id, set: v });` },
          { rel: "c.ts", text: "db.run(sql`UPDATE notes SET body = ${b}`);" },
          { rel: "d.ts", text: `db.update(notes).set({ body });` },
        ],
        sample,
        allow,
      ),
    ).toEqual([
      `a.ts:1（items は版を持つ。${REVISION_FILE} の saveIfUnchanged で書く）`,
      `b.ts:1（items は版を持つ。${REVISION_FILE} の saveIfUnchanged で書く）`,
      "c.ts:1（notes は版を持たない。columns.ts の revision() を足すか、UNVERSIONED に理由を書く）",
      "d.ts:1（notes は版を持たない。columns.ts の revision() を足すか、UNVERSIONED に理由を書く）",
    ]);
    expect(
      writeOffenders(
        [
          { rel: REVISION_FILE, text: `db.update(items).set(v);` },
          { rel: "e.ts", text: `db.insert(items).values(v); db.update(claims).set(v);` },
          { rel: "f.ts", text: `db.insert(claims).values(v).onConflictDoUpdate({ target, set });` },
          { rel: "g.ts", text: `hash.update(data); // db.update(items)` },
        ],
        sample,
        allow,
      ),
    ).toEqual([]);
    expect(
      unversionedOffenders(
        sample,
        new Map([
          ["items", "x"],
          ["ghosts", "x"],
          ["notes", " "],
        ]),
      ),
    ).toEqual([
      "UNVERSIONED の items（版を持つ表。台帳から消す）",
      "UNVERSIONED の ghosts（schema に無い表）",
      "UNVERSIONED の notes（理由が空）",
    ]);
  });

  it("版を持つ表は saveIfUnchanged だけが書き、版を持たない表は理由を台帳に持つ", () => {
    expect(
      writeOffenders(files, tables, UNVERSIONED),
      "版を進め忘れると古い画面からの書き込みが通る。docs/db.md の「書き方」",
    ).toEqual([]);
  });

  it("台帳の行に理由があり、いまの schema と合う", () => {
    expect(unversionedOffenders(tables, UNVERSIONED)).toEqual([]);
  });
});
