/**
 * Worker の中で使う DB。モジュールの評価時には束縛に触らず、呼ばれたときに読む（仕様 db の DB6）。
 */
import { env } from "cloudflare:workers";
import { connect, type Db } from "./client.ts";

export type { Db } from "./client.ts";

export function db(): Db {
  return connect(env.DB);
}
