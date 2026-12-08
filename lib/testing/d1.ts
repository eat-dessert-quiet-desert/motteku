/**
 * 実 DB の層（`*.db.test.ts`）の土台。本番と同じ workerd の D1 を Miniflare で起こし、migrations/ を空から全部当てて渡す。
 *
 * - テストファイルごとに1つ起こす（メモリ上。ファイルどうしは干渉しない）。同じファイルの中では行を共有するので、
 *   テストごとに新しい表を作って、その表の中だけを見る
 * - 当て方は migrations/ の .sql を名前順に、drizzle-kit の区切り（`--> statement-breakpoint`）で割って流す
 * - 公式の `@cloudflare/vitest-pool-workers` は vitest 4 系だけに対応のため使わない（docs/testing.md）
 *
 * テスト専用。アプリのコードから import しない。
 */
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import { connect, type Db } from "../db/client.ts";
import { readSource, sourceFiles } from "./sources.ts";

export interface TestDb {
  readonly db: Db;
  readonly d1: D1Database;
  dispose(): Promise<void>;
}

/** migrations/ の文を当てる順に返す。 */
export function migrationStatements(): string[] {
  return sourceFiles({ roots: ["migrations"], ext: "sql" }).flatMap((rel) =>
    readSource(rel)
      .split("--> statement-breakpoint")
      .map((s) => s.trim())
      .filter((s) => s !== ""),
  );
}

export async function startTestDb(persist?: { id: string; path: string }): Promise<TestDb> {
  const mf = new Miniflare({
    ...convertV4MiniflareOptions({
      modules: true,
      script: "export default {}",
      d1Databases: persist ? { DB: persist.id } : ["DB"],
    }),
    resourcePersistencePath: persist?.path,
  });
  try {
    const d1 = (await mf.getD1Database("DB")) as unknown as D1Database;
    await d1.batch(migrationStatements().map((s) => d1.prepare(s)));
    return { db: connect(d1), d1, dispose: () => mf.dispose() };
  } catch (error) {
    await mf.dispose();
    throw error;
  }
}
