/**
 * スキーマとマイグレーションの書き方を固定する（仕様 db の DB2・DB14・DB17 を D1 に読み替えたもの。docs/db.md）。
 *
 * - 主キー・時刻・親への参照は lib/db/columns.ts のヘルパで書く（素で書くと `on delete` や時刻の型が表ごとにずれる）
 * - migrations/ の .sql と journal が1:1で、番号が重ならない（並行ブランチで同じ番号を生成すると、片方が黙って上書きされる）
 * - 最新のスナップショットと lib/db/schema.ts に差が無い（schema を変えて `pnpm db:generate` を忘れると、本番に列が無い）
 */
import { generateSQLiteDrizzleJson, generateSQLiteMigration } from "drizzle-kit/api";
import { describe, expect, it } from "vitest";
import * as schema from "../lib/db/schema.ts";
import { lineOf, readSource, sourceFiles, sourceTexts, stripComments } from "../lib/testing/sources.ts";

const COLUMNS_FILE = "lib/db/columns.ts";

// drizzle-kit の型は zod（入れていない）を引くので、使う形だけを書いて受ける。
const toSnapshot = generateSQLiteDrizzleJson as (imports: Record<string, unknown>) => Promise<unknown>;
const diffSnapshots = generateSQLiteMigration as (prev: unknown, cur: unknown) => Promise<string[]>;

const RAW_COLUMNS: readonly { re: RegExp; why: string }[] = [
  { re: /\.primaryKey\(/g, why: "主キーは primaryId()" },
  { re: /\.references\(/g, why: "親への参照は parentId()" },
  { re: /timestamp(_ms)?["']/g, why: "時刻は timestamps()" },
];

/** columns.ts 以外で共通の列を素で書いている箇所を `相対パス:行（理由）` で返す。 */
export function rawColumnOffenders(files: readonly { rel: string; text: string }[]): string[] {
  return files.flatMap(({ rel, text }) => {
    const code = stripComments(text, rel);
    return RAW_COLUMNS.flatMap(({ re, why }) =>
      [...code.matchAll(re)].map((m) => `${rel}:${lineOf(code, m.index)}（${why}）`),
    );
  });
}

interface JournalEntry {
  readonly idx: number;
  readonly tag: string;
}

/** migrations/ の .sql と journal の食い違いを返す。 */
export function migrationOffenders(sqlFiles: readonly string[], entries: readonly JournalEntry[]): string[] {
  const out: string[] = [];
  const tags = entries.map((e) => `${e.tag}.sql`);
  for (const f of sqlFiles) if (!tags.includes(f)) out.push(`migrations/${f}（journal に無い）`);
  for (const t of tags) if (!sqlFiles.includes(t)) out.push(`migrations/${t}（journal にあるがファイルが無い）`);
  entries.forEach((e, i) => {
    if (e.idx !== i) out.push(`migrations/${e.tag}.sql（journal の idx が ${e.idx}。${i} のはず）`);
    if (!e.tag.startsWith(`${String(i).padStart(4, "0")}_`))
      out.push(`migrations/${e.tag}.sql（番号が journal の並びと合わない。並行ブランチと番号が重なっていないか）`);
  });
  return out;
}

function journal(): JournalEntry[] {
  return (JSON.parse(readSource("migrations/meta/_journal.json")) as { entries: JournalEntry[] }).entries;
}

describe("共通の列", () => {
  const files = sourceTexts({ roots: ["lib/db"] }).filter((f) => f.rel !== COLUMNS_FILE);

  it("走査が空振りしていない", () => {
    expect(files.map((f) => f.rel)).toContain("lib/db/schema.ts");
    expect(
      rawColumnOffenders([
        { rel: "a.ts", text: `const t = { id: text("id").primaryKey(), at: integer("x", { mode: "timestamp_ms" }) };` },
        { rel: "b.ts", text: `text("p").references(() => p.id)` },
      ]),
    ).toEqual(["a.ts:1（主キーは primaryId()）", "a.ts:1（時刻は timestamps()）", "b.ts:1（親への参照は parentId()）"]);
    expect(rawColumnOffenders([{ rel: "c.ts", text: `const t = { id: primaryId(), ...timestamps() };` }])).toEqual([]);
  });

  it("主キー・時刻・親への参照を columns.ts の外で素に書かない", () => {
    expect(rawColumnOffenders(files), `${COLUMNS_FILE} のヘルパを使う`).toEqual([]);
  });
});

describe("マイグレーション", () => {
  const sqlFiles = sourceFiles({ roots: ["migrations"], ext: "sql" }).map((rel) => rel.replace(/^migrations\//, ""));

  it("走査が空振りしていない", () => {
    expect(sqlFiles.length).toBeGreaterThan(0);
    expect(
      migrationOffenders(
        ["0000_a.sql", "0001_b.sql", "0001_c.sql"],
        [
          { idx: 0, tag: "0000_a" },
          { idx: 1, tag: "0001_b" },
          { idx: 2, tag: "0003_d" },
        ],
      ),
    ).toEqual([
      "migrations/0001_c.sql（journal に無い）",
      "migrations/0003_d.sql（journal にあるがファイルが無い）",
      "migrations/0003_d.sql（番号が journal の並びと合わない。並行ブランチと番号が重なっていないか）",
    ]);
  });

  it(".sql と journal が1:1で、番号が並びと合う", () => {
    expect(
      migrationOffenders(sqlFiles, journal()),
      "並行ブランチと番号が重なったら、main を取り込んでから自分の migration を消して `pnpm db:generate` をやり直す",
    ).toEqual([]);
  });

  it("最新のスナップショットと lib/db/schema.ts に差が無い", async () => {
    const last = journal().at(-1);
    if (last === undefined) throw new Error("journal が空");
    const snapshot: unknown = JSON.parse(
      readSource(`migrations/meta/${String(last.idx).padStart(4, "0")}_snapshot.json`),
    );
    const current = await toSnapshot(schema);
    expect(
      await diffSnapshots(snapshot, current),
      "lib/db/schema.ts を変えたら `pnpm db:generate` で migration を足し、生成された SQL を目視する",
    ).toEqual([]);
  });
});
