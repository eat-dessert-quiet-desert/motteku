/**
 * seed が「制約が許す形の端」を持っているかを数える（仕様 db の DB20 を D1 に読み替えたもの。docs/db.md「seed」）。
 *
 * 本番にしか無い形（任意の欄が空の行・ある区分の値の行）で読み取りや更新が落ちても、綺麗な行しか無い手元では誰も踏まない。
 * そこで schema から形を列挙し、seed を流した D1 で1行ずつ確かめる。列・区分の値を足すと、seed か `SHAPES_NOT_SEEDED` を求めて
 * scripts/db/seed.db.test.ts が落ちる。
 *
 * 数える形: どの表にも行がある・NULL 可の列に NULL の行と値のある行がある・`checkOf`（lib/db/values.ts）の許可値がどれも1行以上ある。
 */
import { is } from "drizzle-orm";
import { getTableConfig, SQLiteSyncDialect, SQLiteTable } from "drizzle-orm/sqlite-core";

/** seed では作れない・作らないと決めた形（形 → 理由）。載せてよいのは、外部の実体が要る形と、書く口が無い列だけ。 */
export const SHAPES_NOT_SEEDED: Readonly<Record<string, string>> = {};

export interface Shape {
  /** 欠けたときに出す名前（`表 has rows`・`表.列 is null`・`表.列 is not null`・`表.列 = 値`）。 */
  readonly label: string;
  /** 形に当たる行が1行でもあれば1行返す SQL。 */
  readonly sql: string;
}

const dialect = new SQLiteSyncDialect();

/** `checkOf()` が作る CHECK（`"表"."列" in ('a', 'b')`）から列と許可値を読み戻す。それ以外の CHECK は null。 */
export function allowedValuesOf(checkSql: string): { column: string; values: string[] } | null {
  const m = /^"?\w+"?\."?(\w+)"?\s+in\s+\((.+)\)$/i.exec(checkSql.trim());
  if (m?.[1] === undefined || m[2] === undefined) return null;
  const values = m[2].split(",").map((v) => /^\s*'([^']*)'\s*$/.exec(v)?.[1]);
  if (values.some((v) => v === undefined)) return null;
  return { column: m[1], values: values.filter((v) => v !== undefined) };
}

/** schema（drizzle の表の export を持つモジュール）から数える形を列挙する。 */
export function shapesOf(mod: Record<string, unknown>): Shape[] {
  return Object.values(mod).flatMap((value) => {
    if (!is(value, SQLiteTable)) return [];
    const config = getTableConfig(value);
    const t = config.name;
    const shapes: Shape[] = [{ label: `${t} has rows`, sql: `select 1 from "${t}" limit 1` }];
    for (const c of config.columns.filter((c) => !c.notNull)) {
      shapes.push(
        { label: `${t}.${c.name} is null`, sql: `select 1 from "${t}" where "${c.name}" is null limit 1` },
        { label: `${t}.${c.name} is not null`, sql: `select 1 from "${t}" where "${c.name}" is not null limit 1` },
      );
    }
    for (const check of config.checks) {
      const allowed = allowedValuesOf(dialect.sqlToQuery(check.value).sql);
      if (allowed === null) continue;
      for (const v of allowed.values)
        shapes.push({
          label: `${t}.${allowed.column} = ${v}`,
          sql: `select 1 from "${t}" where "${allowed.column}" = '${v}' limit 1`,
        });
    }
    return shapes;
  });
}

/** D1 に1行も無い形の名前を、名前の順で返す。 */
export async function missingShapes(d1: D1Database, shapes: readonly Shape[]): Promise<string[]> {
  const found = await d1.batch(shapes.map((s) => d1.prepare(s.sql)));
  return shapes
    .filter((_, i) => (found[i]?.results.length ?? 0) === 0)
    .map((s) => s.label)
    .sort();
}
