/**
 * CSP の違反を csp_reports に残す。値は lib/csp/report.ts で絞ったものだけを受け取る。
 *
 * 受け口は誰でも撃てるので、新しい行は1日 `DAILY_ROW_CAP` 行まで。既にある行の回数を足すのは上限の後も続ける（行は増えない）。
 * 上限の判定は挿入と同じ1文の WHERE に入れる。「数えてから入れる」と2文にすると、同時に来た報告が同じ数を読んで上限を超える。
 * D1 は1文ずつ直列に流すので、1文なら割り込まれない（lib/db/claims.ts と同じ考え）。
 */
import { and, eq, sql } from "drizzle-orm";
import type { Db } from "../db/client.ts";
import { cspReports } from "../db/schema.ts";
import { jstDayKey } from "../time.ts";
import type { CspViolation } from "./report.ts";

/** 1日に足す新しい行の上限。 */
export const DAILY_ROW_CAP = 50;

const KEY = [cspReports.day, cspReports.directive, cspReports.blocked, cspReports.page, cspReports.source];

function upsert(db: Db, v: CspViolation, day: string, now: number) {
  const sameKey = and(
    eq(cspReports.day, day),
    eq(cspReports.directive, v.directive),
    eq(cspReports.blocked, v.blocked),
    eq(cspReports.page, v.page),
    eq(cspReports.source, v.source),
  );
  // 列の順は表の定義の順（id, day, directive, blocked, page, source, hits, created_at, updated_at）。
  // SQLite は INSERT … SELECT に ON CONFLICT を続けるとき、SELECT に WHERE が要る（構文の曖昧さを避けるため）。
  return db
    .insert(cspReports)
    .select(
      sql`select ${crypto.randomUUID()}, ${day}, ${v.directive}, ${v.blocked}, ${v.page}, ${v.source}, 1, ${now}, ${now}
        where not exists (select 1 from ${cspReports} where ${eq(cspReports.day, day)} limit 1 offset ${DAILY_ROW_CAP - 1})
           or exists (select 1 from ${cspReports} where ${sameKey})`,
    )
    .onConflictDoUpdate({ target: KEY, set: { hits: sql`${cspReports.hits} + 1`, updatedAt: new Date(now) } });
}

/** 違反を残す。`now` の JST の暦日で1日を区切る。 */
export async function recordCspViolations(
  db: Db,
  violations: readonly CspViolation[],
  now: Date = new Date(),
): Promise<void> {
  const [first, ...rest] = violations.map((v) => upsert(db, v, jstDayKey(now), now.getTime()));
  if (first === undefined) return;
  // 1回の batch で送る（文は順に流れるので、上限の判定も1件ずつ効く）。
  await db.batch([first, ...rest]);
}
