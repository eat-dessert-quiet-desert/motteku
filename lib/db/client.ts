/**
 * D1 の束縛を drizzle で包む。Workers の外（テストの Miniflare）からも同じ形で使えるよう、`cloudflare:workers` を読まない。
 * 画面と書き込みの入口からは `db()`（lib/db/index.ts）を呼ぶ。
 */
import { drizzle, type DrizzleD1Database } from "drizzle-orm/d1";
import * as schema from "./schema.ts";

export type Db = DrizzleD1Database<typeof schema>;

export function connect(d1: D1Database): Db {
  return drizzle(d1, { schema });
}
