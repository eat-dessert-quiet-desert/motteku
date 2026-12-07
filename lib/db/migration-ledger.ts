/**
 * 旧いコードを壊すスキーマ変更を段に割るための台帳（仕様 db の DB16 を D1 に読み替えたもの。手順は docs/db.md「段に割る」）。
 *
 * マイグレーションはデプロイの前に当てる（docs/deploy.md）。当ててから新しい版に切り替わるまで、旧いコードが新しいスキーマの上で動く。
 * drizzle は select・insert・引数なしの returning で宣言にある全列を名前で書くので、列や表を消す・改名すると旧いコードの SQL が壊れる。
 * そうした文を含む migration は、出し方を `BREAKING_MIGRATIONS` に書かないと tests/db-schema.test.ts が落とす。
 *
 * D1 では、drizzle-kit が SQLite で出す表の作り直し（`__new_x` を作る → 写す → `DROP TABLE x` → 改名）が、
 * `PRAGMA foreign_keys=OFF` を付けても外部キーを切らない。`DROP TABLE` で子の行が `on delete cascade` で消える
 * （lib/db/migration-ledger.db.test.ts で固定）。子を持つ表の作り直しは、台帳に書いても通さない。
 */

export type BreakingKind =
  "drop-table" | "drop-column" | "rename-table" | "rename-column" | "recreate" | "unique-index";

export interface BreakingStatement {
  readonly kind: BreakingKind;
  readonly table: string;
  readonly statement: string;
}

/** 旧いコードを壊す文の出し方。 */
export type Rollout =
  /** 段に割った最後の回。消す列・表の宣言を消した版を先に本番へ出してあり、旧いコードはもうその名前を書かない。 */
  | "contract"
  /** 割れない変更。壊れる間（当ててからデプロイが終わるまで）を受け入れて出す。止める仕組みは無いので、運営者が人の少ない時間に当てて、すぐデプロイする。 */
  | "maintenance";

/** 旧いコードを壊す文を含む migration（`migrations/` のファイル名から `.sql` を除いたもの → 出し方と理由）。 */
export const BREAKING_MIGRATIONS: Readonly<Record<string, { readonly rollout: Rollout; readonly why: string }>> = {};

/**
 * 宣言を先に消した回の、まだ生成していない DROP（drizzle-kit が出す1文 → 理由）。
 * schema と最新のスナップショットの差がこれと一致すれば、tests/db-schema.test.ts の schema-drift が通る。
 * 宣言を消した版が本番に出たら、次の回で `pnpm db:generate` してここから消し、生成した migration を `contract` で台帳に載せる。
 */
export const PENDING_DROPS: Readonly<Record<string, string>> = {};

const NAME = String.raw`[\`"]?(\w+)[\`"]?`;
const PATTERNS: readonly { kind: BreakingKind; re: RegExp }[] = [
  { kind: "recreate", re: new RegExp(String.raw`^CREATE TABLE [\`"]?__new_(\w+)[\`"]?`, "i") },
  { kind: "drop-table", re: new RegExp(String.raw`^DROP TABLE (?:IF EXISTS )?${NAME}`, "i") },
  { kind: "drop-column", re: new RegExp(String.raw`^ALTER TABLE ${NAME} DROP COLUMN`, "i") },
  { kind: "rename-column", re: new RegExp(String.raw`^ALTER TABLE ${NAME} RENAME COLUMN`, "i") },
  { kind: "rename-table", re: new RegExp(String.raw`^ALTER TABLE ${NAME} RENAME TO ${NAME}`, "i") },
  { kind: "unique-index", re: new RegExp(String.raw`^CREATE UNIQUE INDEX (?:IF NOT EXISTS )?${NAME} ON ${NAME}`, "i") },
];

/**
 * migration の SQL（drizzle-kit の `--> statement-breakpoint` 区切り）から、旧いコードを壊す文を拾う。
 * 作り直しは `CREATE TABLE __new_x` の1件にまとめ、その中の `DROP TABLE x` と改名は数えない。
 * 一意索引は、同じ migration で作った表・作り直した表に張るものは数えない（旧いコードはその表を知らないか、作り直しで数えた）。
 */
export function breakingStatements(sqlText: string): BreakingStatement[] {
  const statements = sqlText
    .split("--> statement-breakpoint")
    .map((s) => s.trim().replace(/\s+/g, " "))
    .filter((s) => s !== "");
  const created = new Set(
    statements.flatMap((s) => {
      const m = new RegExp(String.raw`^CREATE TABLE (?:IF NOT EXISTS )?${NAME}`, "i").exec(s);
      return m?.[1] === undefined ? [] : [m[1]];
    }),
  );
  const out: BreakingStatement[] = [];
  for (const statement of statements) {
    for (const { kind, re } of PATTERNS) {
      const m = re.exec(statement);
      if (m === null) continue;
      const table = kind === "unique-index" ? m[2] : m[1];
      if (table === undefined) continue;
      if (kind === "drop-table" && created.has(`__new_${table}`)) break;
      if (kind === "rename-table" && table === `__new_${m[2] ?? ""}`) break;
      if (kind === "unique-index" && (created.has(table) || created.has(`__new_${table}`))) break;
      out.push({ kind, table, statement });
      break;
    }
  }
  return out;
}
