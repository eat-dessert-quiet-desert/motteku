/**
 * スキーマとマイグレーションの書き方を固定する（仕様 db の DB2・DB14・DB16・DB17 を D1 に読み替えたもの。docs/db.md）。
 *
 * - 主キー・時刻・親への参照は lib/db/columns.ts のヘルパで書く（素で書くと `on delete` や時刻の型が表ごとにずれる）
 * - migrations/ の .sql と journal が1:1で、番号が重ならない（並行ブランチで同じ番号を生成すると、片方が黙って上書きされる）
 * - 最新のスナップショットと lib/db/schema.ts に差が無い（schema を変えて `pnpm db:generate` を忘れると、本番に列が無い）。
 *   宣言を先に消した回の DROP だけは `PENDING_DROPS` に書いて通す
 * - 旧いコードを壊す文を含む migration は、出し方を `BREAKING_MIGRATIONS` に書く。子を持つ表の作り直しは書いても通さない
 */
import { generateSQLiteDrizzleJson, generateSQLiteMigration } from "drizzle-kit/api";
import { describe, expect, it } from "vitest";
import { BREAKING_MIGRATIONS, breakingStatements, PENDING_DROPS, type Rollout } from "../lib/db/migration-ledger.ts";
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

function snapshotOf(idx: number): unknown {
  return JSON.parse(readSource(`migrations/meta/${String(idx).padStart(4, "0")}_snapshot.json`));
}

interface SnapshotTables {
  readonly tables: Record<string, { readonly foreignKeys: Record<string, { tableTo: string; onDelete?: string }> }>;
}

/** 親の行を消すと行が消える・書き換わる子の表（`on delete` が cascade・set null・set default）。 */
export function rewritingChildren(snapshot: unknown, parent: string): string[] {
  const { tables } = snapshot as SnapshotTables;
  return Object.entries(tables)
    .filter(([, t]) =>
      Object.values(t.foreignKeys).some(
        (fk) => fk.tableTo === parent && !["no action", "restrict"].includes(fk.onDelete ?? "no action"),
      ),
    )
    .map(([name]) => name)
    .sort();
}

interface MigrationFile {
  readonly tag: string;
  readonly sql: string;
  /** その migration を当てた後のスナップショット。 */
  readonly snapshot: unknown;
}

/** 旧いコードを壊す文と台帳の食い違い・子の行が消える作り直しを `migrations/<名前>.sql（理由）` で返す。 */
export function breakingOffenders(
  files: readonly MigrationFile[],
  ledger: Readonly<Record<string, { readonly rollout: Rollout; readonly why: string }>>,
): string[] {
  const out: string[] = [];
  const tags = new Set(files.map((f) => f.tag));
  for (const { tag, sql, snapshot } of files) {
    const found = breakingStatements(sql);
    const at = `migrations/${tag}.sql`;
    for (const s of found.filter((b) => b.kind === "recreate")) {
      const children = rewritingChildren(snapshot, s.table);
      if (children.length > 0)
        out.push(
          `${at}（${s.table} の作り直しで子の表 ${children.join("・")} の行が消える。D1 は作り直しの DROP TABLE で on delete を走らせる。表を作り直さない形に割る）`,
        );
    }
    const entry = ledger[tag];
    if (found.length > 0 && entry === undefined)
      out.push(
        `${at}（旧いコードを壊す文: ${[...new Set(found.map((b) => `${b.kind} ${b.table}`))].join("・")}。段に割り、出し方を BREAKING_MIGRATIONS に書く）`,
      );
    if (found.length === 0 && entry !== undefined)
      out.push(`${at}（旧いコードを壊す文が無い。BREAKING_MIGRATIONS から消す）`);
    if (entry !== undefined && entry.why.trim() === "") out.push(`${at}（BREAKING_MIGRATIONS の理由が空）`);
  }
  for (const tag of Object.keys(ledger))
    if (!tags.has(tag)) out.push(`migrations/${tag}.sql（BREAKING_MIGRATIONS にあるがファイルが無い）`);
  return out;
}

/** 生成を待つ DROP の台帳の行の問題を返す。 */
export function pendingDropOffenders(pending: Readonly<Record<string, string>>): string[] {
  return Object.entries(pending).flatMap(([statement, why]) => {
    const kinds = breakingStatements(statement).map((b) => b.kind);
    if (kinds.length !== 1 || !["drop-column", "drop-table"].includes(kinds[0] ?? ""))
      return [`PENDING_DROPS の「${statement}」（DROP COLUMN か DROP TABLE の1文だけを書く）`];
    if (why.trim() === "") return [`PENDING_DROPS の「${statement}」（理由が空）`];
    return [];
  });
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

  it("最新のスナップショットと lib/db/schema.ts の差は、生成を待つ DROP だけ", async () => {
    const last = journal().at(-1);
    if (last === undefined) throw new Error("journal が空");
    const current = await toSnapshot(schema);
    expect(
      await diffSnapshots(snapshotOf(last.idx), current),
      "lib/db/schema.ts を変えたら `pnpm db:generate` で migration を足し、生成された SQL を目視する（宣言を先に消す回だけ、DROP を PENDING_DROPS に書く。docs/db.md「段に割る」）",
    ).toEqual(Object.keys(PENDING_DROPS));
  });
});

describe("旧いコードを壊す変更", () => {
  const files = journal().map((e) => ({
    tag: e.tag,
    sql: readSource(`migrations/${e.tag}.sql`),
    snapshot: snapshotOf(e.idx),
  }));

  it("走査が空振りしていない", () => {
    const recreate = [
      "PRAGMA foreign_keys=OFF;",
      "CREATE TABLE `__new_p` (\n\t`id` text PRIMARY KEY NOT NULL\n);",
      'INSERT INTO `__new_p`("id") SELECT "id" FROM `p`;',
      "DROP TABLE `p`;",
      "ALTER TABLE `__new_p` RENAME TO `p`;",
      "CREATE UNIQUE INDEX `p_u` ON `p` (`id`);",
      "PRAGMA foreign_keys=ON;",
    ].join("--> statement-breakpoint\n");
    expect(breakingStatements(recreate).map((b) => `${b.kind} ${b.table}`)).toEqual(["recreate p"]);
    expect(
      breakingStatements(
        [
          "ALTER TABLE `items` DROP COLUMN `old`;",
          "ALTER TABLE `items` RENAME COLUMN `a` TO `b`;",
          "ALTER TABLE `notes` RENAME TO `memos`;",
          "DROP TABLE `claims`;",
          "CREATE UNIQUE INDEX `items_name` ON `items` (`name`);",
          "CREATE TABLE `tags` (`id` text);",
          "CREATE UNIQUE INDEX `tags_id` ON `tags` (`id`);",
          "ALTER TABLE `items` ADD `revision` integer DEFAULT 1 NOT NULL;",
        ].join("--> statement-breakpoint\n"),
      ).map((b) => `${b.kind} ${b.table}`),
    ).toEqual([
      "drop-column items",
      "rename-column items",
      "rename-table notes",
      "drop-table claims",
      "unique-index items",
    ]);

    const snapshot = {
      tables: {
        p: { foreignKeys: {} },
        c: { foreignKeys: { fk: { tableTo: "p", onDelete: "cascade" } } },
        r: { foreignKeys: { fk: { tableTo: "p", onDelete: "restrict" } } },
      },
    };
    expect(rewritingChildren(snapshot, "p")).toEqual(["c"]);
    expect(
      breakingOffenders(
        [
          { tag: "0001_a", sql: recreate, snapshot },
          { tag: "0002_b", sql: "ALTER TABLE `c` DROP COLUMN `x`;", snapshot },
          { tag: "0003_c", sql: "ALTER TABLE `c` ADD `y` text;", snapshot },
        ],
        {
          "0001_a": { rollout: "maintenance", why: "止めてよい" },
          "0003_c": { rollout: "contract", why: "" },
          "0009_z": { rollout: "contract", why: "x" },
        },
      ),
    ).toEqual([
      "migrations/0001_a.sql（p の作り直しで子の表 c の行が消える。D1 は作り直しの DROP TABLE で on delete を走らせる。表を作り直さない形に割る）",
      "migrations/0002_b.sql（旧いコードを壊す文: drop-column c。段に割り、出し方を BREAKING_MIGRATIONS に書く）",
      "migrations/0003_c.sql（旧いコードを壊す文が無い。BREAKING_MIGRATIONS から消す）",
      "migrations/0003_c.sql（BREAKING_MIGRATIONS の理由が空）",
      "migrations/0009_z.sql（BREAKING_MIGRATIONS にあるがファイルが無い）",
    ]);
    expect(
      pendingDropOffenders({
        "ALTER TABLE `items` DROP COLUMN `old`;": "宣言を消した版を出した",
        "ALTER TABLE `items` ADD `x` text;": "x",
        "DROP TABLE `notes`;": "",
      }),
    ).toEqual([
      "PENDING_DROPS の「ALTER TABLE `items` ADD `x` text;」（DROP COLUMN か DROP TABLE の1文だけを書く）",
      "PENDING_DROPS の「DROP TABLE `notes`;」（理由が空）",
    ]);
  });

  it("旧いコードを壊す文を含む migration は出し方が台帳にあり、子の行が消える作り直しが無い", () => {
    expect(files.length).toBeGreaterThan(0);
    expect(
      breakingOffenders(files, BREAKING_MIGRATIONS),
      "当ててからデプロイが終わるまで旧いコードが新しいスキーマで動く。docs/db.md「段に割る」で割り方と出し方を決める",
    ).toEqual([]);
  });

  it("生成を待つ DROP の台帳は DROP の1文と理由だけ", () => {
    expect(pendingDropOffenders(PENDING_DROPS)).toEqual([]);
  });
});
