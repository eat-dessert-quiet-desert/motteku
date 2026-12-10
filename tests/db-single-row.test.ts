/**
 * 単行の取得が「置き場」と「1行に決まる条件」を守っているかを落とす（仕様 db の DB4 を D1 に読み替えたもの。docs/db.md）。
 *
 * 1行に決まらない条件で先頭の1行を取ると、どの行が返るかは SQLite の実行計画しだいになる。
 * 手元の小さなデータでは毎回同じ行が返るので、テストでもレビューでも気付けない。
 *
 * - 置き場: `lib/` の下の `queries.ts` の、トップレベルの名前つきの関数（「何を1件返すか」を名前で読めるようにする）
 * - 条件: 等値の条件が `from` の表の一意キーを全部覆う（一意キーは lib/db/schema.ts から集める）か、`orderBy` と `limit(1)` で1件を決める
 * - 例外: `SINGLE_ROW_EXCEPTIONS` に、関数単位で「どの行でも結果が同じ理由」を書く
 *
 * 構文だけを見る（型は見ない）。見逃す形は docs/db.md の「単行の取得」に書いてある。
 */
import { getTableColumns, is } from "drizzle-orm";
import { getTableConfig, SQLiteColumn, SQLiteTable } from "drizzle-orm/sqlite-core";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import * as schema from "../lib/db/schema.ts";
import { sourceTexts } from "../lib/testing/sources.ts";

/** 1行に決まらない単行の取得を残してよい関数（`相対パス#関数名` → どの行が返っても結果が同じ理由）。 */
export const SINGLE_ROW_EXCEPTIONS: ReadonlyMap<string, string> = new Map([
  [
    "lib/access/queries.ts#participantSheetByToken",
    "参加用トークンと参加者の鍵ハッシュはそれぞれ一意。LEFT JOIN の結果は最大1行。",
  ],
  [
    "lib/sheets/queries.ts#organizerViewByHash",
    "全品目を表示する。全行が一意な幹事の鍵で絞った同じ表に属し、表題と参加用トークンはどの行でも同じ。",
  ],
]);

/** 単行の取得を置いてよいファイル。ドメインごとの `lib/<名前>/queries.ts`。 */
const QUERIES_FILE = /^lib\/(?:[^/]+\/)+queries\.ts$/;

/** groupBy が無ければ必ず1行を返す、drizzle の集約関数。 */
const AGGREGATES: ReadonlySet<string> = new Set([
  "count",
  "countDistinct",
  "sum",
  "sumDistinct",
  "avg",
  "avgDistinct",
  "max",
  "min",
]);

/** 表（schema の export 名）ごとの一意キー（列の JS 名の組）。 */
export type UniqueKeys = ReadonlyMap<string, readonly (readonly string[])[]>;

/**
 * schema から一意キーを集める（主キー・`unique()` の列・一意制約・一意索引）。
 * 部分一意索引（`where` つき）と式を含む索引は数えない（条件まで突き合わせないと1行とは言えないので、落ちる側に倒す）。
 */
export function uniqueKeysOf(mod: Record<string, unknown>): Map<string, string[][]> {
  const out = new Map<string, string[][]>();
  for (const [exportName, value] of Object.entries(mod)) {
    if (!is(value, SQLiteTable)) continue;
    const config = getTableConfig(value);
    const jsKeyOf = new Map(Object.entries(getTableColumns(value)).map(([jsKey, col]) => [col.name, jsKey]));
    const toJs = (names: readonly string[]) => names.map((n) => jsKeyOf.get(n) ?? n);
    const keys = new Map<string, string[]>();
    const add = (names: readonly string[]) => {
      const key = toJs(names).sort();
      if (key.length > 0) keys.set(key.join(","), key);
    };
    for (const col of config.columns) if (col.primary || col.isUnique) add([col.name]);
    for (const pk of config.primaryKeys) add(pk.columns.map((c) => c.name));
    for (const uc of config.uniqueConstraints) add(uc.columns.map((c) => c.name));
    for (const index of config.indexes) {
      if (!index.config.unique || index.config.where !== undefined) continue;
      const names = index.config.columns.flatMap((c) => (is(c, SQLiteColumn) ? [c.name] : []));
      if (names.length === index.config.columns.length) add(names);
    }
    out.set(exportName, [...keys.values()]);
  }
  return out;
}

export interface SingleRowFetch {
  readonly rel: string;
  readonly line: number;
  /** 取得を囲む、トップレベルの名前つきの関数。無ければ null。 */
  readonly fn: string | null;
  /** 1行に決まると言えない理由。決まるなら null。 */
  readonly why: string | null;
}

interface Link {
  readonly name: string;
  readonly args: readonly ts.Expression[];
}

/** メソッドの連鎖（`a.b(x).c(y)`）を、外側から順に並べる。 */
function linksOf(call: ts.CallExpression): Link[] {
  const links: Link[] = [];
  let node: ts.Expression = call;
  while (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)) {
    links.push({ name: node.expression.name.text, args: node.arguments });
    node = node.expression.expression;
  }
  return links;
}

/** 連鎖のいちばん外側の呼び出しか（`.where(…)` の後ろにまだ `.limit(…)` が続くなら、外側ではない）。 */
function isChainTop(call: ts.CallExpression): boolean {
  const parent = call.parent;
  return !(ts.isPropertyAccessExpression(parent) && ts.isCallExpression(parent.parent));
}

function unwrap(node: ts.Expression): ts.Expression {
  let out = node;
  while (ts.isParenthesizedExpression(out) || ts.isAsExpression(out) || ts.isNonNullExpression(out))
    out = out.expression;
  return out;
}

function isLiteral(node: ts.Node | undefined, text: string): boolean {
  return node !== undefined && ts.isNumericLiteral(node) && node.text === text;
}

/** `x[0]`・`x.at(0)`・`const [a] = x` の `x` の位置にあるか（先頭の行だけを使っているか）。 */
function takesFirst(node: ts.Node): boolean {
  const parent = node.parent;
  if (ts.isElementAccessExpression(parent))
    return parent.expression === node && isLiteral(parent.argumentExpression, "0");
  if (ts.isPropertyAccessExpression(parent) && parent.expression === node && parent.name.text === "at")
    return ts.isCallExpression(parent.parent) && isLiteral(parent.parent.arguments[0], "0");
  if (ts.isVariableDeclaration(parent) && parent.initializer === node && ts.isArrayBindingPattern(parent.name))
    return !parent.name.elements.some((e) => ts.isBindingElement(e) && e.dotDotDotToken !== undefined);
  return false;
}

/** 連鎖の結果から先頭の1行だけを使っているか。変数に受けたときは、同じ関数の中での使い方を見る。 */
function resultTakesFirst(call: ts.CallExpression): boolean {
  let node: ts.Node = call;
  while (
    ts.isParenthesizedExpression(node.parent) ||
    ts.isAwaitExpression(node.parent) ||
    ts.isAsExpression(node.parent) ||
    ts.isNonNullExpression(node.parent)
  )
    node = node.parent;
  if (takesFirst(node)) return true;
  const decl = node.parent;
  if (!ts.isVariableDeclaration(decl) || decl.initializer !== node || !ts.isIdentifier(decl.name)) return false;
  const name = decl.name.text;
  let scope: ts.Node = decl;
  while (!ts.isFunctionLike(scope) && !ts.isSourceFile(scope)) scope = scope.parent;
  let found = false;
  const visit = (n: ts.Node): void => {
    if (found) return;
    if (ts.isIdentifier(n) && n.text === name && n !== decl.name && takesFirst(n)) found = true;
    else ts.forEachChild(n, visit);
  };
  visit(scope);
  return found;
}

/** 取得を囲むトップレベルの名前つきの関数（`function f`・`const f = () =>`）の名前。 */
function topLevelFunctionName(node: ts.Node): string | null {
  let top: ts.Node = node;
  while (!ts.isSourceFile(top.parent)) top = top.parent;
  if (ts.isFunctionDeclaration(top)) return top.name?.text ?? null;
  if (!ts.isVariableStatement(top)) return null;
  const holder = top.declarationList.declarations.find(
    (d) => d.initializer !== undefined && d.initializer.pos <= node.pos && node.end <= d.initializer.end,
  );
  if (holder?.initializer === undefined || !ts.isIdentifier(holder.name)) return null;
  const init = unwrap(holder.initializer);
  return ts.isArrowFunction(init) || ts.isFunctionExpression(init) ? holder.name.text : null;
}

/** `where` の式が等値で縛っている、表 `table` の列（JS 名）。三項演算子は両方の枝で縛っている列だけ。`or` は数えない。 */
function equalityColumns(expr: ts.Expression | undefined, table: string): Set<string> {
  const node = expr === undefined ? undefined : unwrap(expr);
  if (node === undefined) return new Set();
  if (ts.isConditionalExpression(node)) {
    const other = equalityColumns(node.whenFalse, table);
    return new Set([...equalityColumns(node.whenTrue, table)].filter((c) => other.has(c)));
  }
  if (!ts.isCallExpression(node) || !ts.isIdentifier(node.expression)) return new Set();
  if (node.expression.text === "and") return new Set(node.arguments.flatMap((a) => [...equalityColumns(a, table)]));
  if (node.expression.text !== "eq") return new Set();
  return new Set(
    node.arguments.flatMap((a) =>
      ts.isPropertyAccessExpression(a) && ts.isIdentifier(a.expression) && a.expression.text === table
        ? [a.name.text]
        : [],
    ),
  );
}

/** drizzle の集約関数だけを選んでいるか（`{ n: count() }`・`{ total: sum(t.x).mapWith(Number) }`）。 */
function selectsOnlyAggregates(selection: ts.Expression | undefined): boolean {
  if (selection === undefined || !ts.isObjectLiteralExpression(selection) || selection.properties.length === 0)
    return false;
  return selection.properties.every((p) => {
    if (!ts.isPropertyAssignment(p)) return false;
    let value = unwrap(p.initializer);
    while (ts.isCallExpression(value) && ts.isPropertyAccessExpression(value.expression))
      value = unwrap(value.expression.expression);
    return ts.isCallExpression(value) && ts.isIdentifier(value.expression) && AGGREGATES.has(value.expression.text);
  });
}

/** select の連鎖が1行に決まると言えない理由。決まるなら null。 */
function whyNotSingle(links: readonly Link[], limitOne: boolean, keys: UniqueKeys): string | null {
  const link = (name: string) => links.find((l) => l.name === name);
  const select = links.find((l) => l.name === "select" || l.name === "selectDistinct");
  if (link("groupBy") === undefined && selectsOnlyAggregates(select?.args[0])) return null;
  const ordered = (link("orderBy")?.args.length ?? 0) > 0;
  if (ordered && limitOne) return null;
  const orElse = ordered
    ? "limit(1) を付ける（orderBy だけでは全行を読む）"
    : "orderBy と limit(1) で1件を決めるか、SINGLE_ROW_EXCEPTIONS に理由を書く";
  const from = link("from")?.args[0];
  const table = from !== undefined && ts.isIdentifier(from) ? from.text : null;
  const tableKeys = table === null ? undefined : keys.get(table);
  if (table === null || tableKeys === undefined) return `from の表を schema から引けない。${orElse}`;
  if (links.some((l) => /Join$/.test(l.name))) return `join で行が増えうる。${orElse}`;
  const columns = equalityColumns(link("where")?.args[0], table);
  if (tableKeys.some((key) => key.every((c) => columns.has(c)))) return null;
  const listed = tableKeys.map((key) => key.join("+")).join("・");
  return `等値の条件が ${table} の一意キー（${listed}）を覆っていない。${orElse}`;
}

/** 1ファイルの単行の取得を集める。 */
export function singleRowFetches(file: { rel: string; text: string }, keys: UniqueKeys): SingleRowFetch[] {
  const kind = file.rel.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const sf = ts.createSourceFile(file.rel, file.text, ts.ScriptTarget.Latest, true, kind);
  const out: SingleRowFetch[] = [];
  const push = (call: ts.CallExpression, why: string | null) => {
    const line = sf.getLineAndCharacterOfPosition(call.getStart(sf)).line + 1;
    out.push({ rel: file.rel, line, fn: topLevelFunctionName(call), why });
  };
  const visit = (node: ts.Node): void => {
    ts.forEachChild(node, visit);
    if (!ts.isCallExpression(node) || !isChainTop(node)) return;
    const links = linksOf(node);
    const has = (name: string) => links.some((l) => l.name === name);
    if (has("findFirst")) {
      push(node, "findFirst は条件を走査で読めない。select で書くか、SINGLE_ROW_EXCEPTIONS に理由を書く");
      return;
    }
    if (!(has("select") || has("selectDistinct")) || !has("from")) return;
    if (has("insert") || has("update") || has("delete")) return;
    const limitOne = links.some((l) => l.name === "limit" && isLiteral(l.args[0], "1"));
    if (!limitOne && !has("get") && !resultTakesFirst(node)) return;
    push(node, whyNotSingle(links, limitOne, keys));
  };
  visit(sf);
  return out.sort((a, b) => a.line - b.line);
}

/** 置き場と条件の違反を `相対パス:行（理由）` で返す。 */
export function singleRowOffenders(
  fetches: readonly SingleRowFetch[],
  exceptions: ReadonlyMap<string, string>,
): string[] {
  return fetches.flatMap(({ rel, line, fn, why }) => {
    const at = `${rel}:${line}`;
    const out: string[] = [];
    if (!QUERIES_FILE.test(rel)) out.push(`${at}（単行の取得は lib/<ドメイン>/queries.ts の名前つきの関数に置く）`);
    else if (fn === null) out.push(`${at}（単行の取得はトップレベルの名前つきの関数の中に置く）`);
    if (why !== null && (fn === null || !exceptions.has(`${rel}#${fn}`))) out.push(`${at}（${why}）`);
    return out;
  });
}

/** 台帳の行の問題（理由が空・当たる取得がもう無い）を返す。 */
export function exceptionOffenders(
  fetches: readonly SingleRowFetch[],
  exceptions: ReadonlyMap<string, string>,
): string[] {
  const needed = new Set(fetches.flatMap((f) => (f.why !== null && f.fn !== null ? [`${f.rel}#${f.fn}`] : [])));
  return [...exceptions].flatMap(([key, why]) => {
    if (why.trim() === "") return [`SINGLE_ROW_EXCEPTIONS の ${key}（理由が空）`];
    if (!needed.has(key)) return [`SINGLE_ROW_EXCEPTIONS の ${key}（当たる単行の取得がもう無い。台帳から消す）`];
    return [];
  });
}

describe("単行の取得", () => {
  const keys = uniqueKeysOf(schema);
  const fetches = sourceTexts({ roots: ["app", "components", "lib", "scripts"] }).flatMap((f) =>
    singleRowFetches(f, keys),
  );

  const sampleKeys: UniqueKeys = new Map([
    ["sheets", [["id"], ["tokenHash"]]],
    ["participants", [["id"], ["displayName", "sheetId"]]],
    ["items", [["id"]]],
  ]);
  const scan = (rel: string, body: string) =>
    singleRowOffenders(
      singleRowFetches({ rel, text: `export async function f(db, v, w) {\n${body}\n}` }, sampleKeys),
      new Map(),
    );
  const NO_KEY = (table: string, listed: string) =>
    `等値の条件が ${table} の一意キー（${listed}）を覆っていない。orderBy と limit(1) で1件を決めるか、SINGLE_ROW_EXCEPTIONS に理由を書く`;

  it("走査が空振りしていない: schema の一意キーと、いまある単行の取得を拾う", () => {
    expect(keys.get("sheets")).toEqual(expect.arrayContaining([["id"], ["organizerTokenHash"], ["participantToken"]]));
    expect(keys.get("participants")).toEqual(expect.arrayContaining([["displayName", "sheetId"], ["keyHash"]]));
    expect(keys.get("claims")).toEqual(expect.arrayContaining([["itemId", "participantId"]]));
    expect(keys.get("items")).toEqual([["id"]]);
    const found = fetches.map((f) => `${f.rel}#${f.fn}`);
    expect(found).toContain("lib/access/queries.ts#participantSheetByToken");
    expect(found).toContain("lib/access/queries.ts#organizerSheetByHash");
  });

  it("走査が空振りしていない: 1行に決まらない取得を、取り方の形ごとに落とす", () => {
    const where = `.from(items).where(eq(items.sheetId, v))`;
    const why = NO_KEY("items", "id");
    expect(scan("lib/a/queries.ts", `const [row] = await db.select().${where.slice(1)};`)).toEqual([
      `lib/a/queries.ts:2（${why}）`,
    ]);
    for (const body of [
      `return db.select()${where}.limit(1);`,
      `return db.select()${where}.get();`,
      `return (await db.select()${where})[0];`,
      `return (await db.select()${where}).at(0);`,
      `const rows = await db.select()${where};\nreturn rows[0];`,
      `const rows = await db.select()${where};\nreturn rows.at(0);`,
      `const rows = await db.select()${where};\nconst [row] = rows;`,
      `return db.select().from(items).limit(1);`,
      `return db.select().from(items).where(or(eq(items.id, v), eq(items.id, w))).limit(1);`,
      `const cond = eq(items.id, v); return db.select().from(items).where(cond).limit(1);`,
      `return db.select().from(items).where(v ? eq(items.id, v) : eq(items.sheetId, w)).limit(1);`,
      `return db.select({ n: count() }).from(items).groupBy(items.sheetId).limit(1);`,
    ])
      expect(scan("lib/a/queries.ts", body), body).toEqual([`lib/a/queries.ts:2（${why}）`]);
    expect(
      scan("lib/a/queries.ts", `const [p] = await db.select().from(participants).where(eq(participants.sheetId, v));`),
    ).toEqual([`lib/a/queries.ts:2（${NO_KEY("participants", "id・displayName+sheetId")}）`]);
    expect(
      scan(
        "lib/a/queries.ts",
        `const [row] = await db.select().from(items).innerJoin(claims, eq(claims.itemId, items.id)).where(eq(items.id, v));`,
      ),
    ).toEqual([
      "lib/a/queries.ts:2（join で行が増えうる。orderBy と limit(1) で1件を決めるか、SINGLE_ROW_EXCEPTIONS に理由を書く）",
    ]);
    expect(scan("lib/a/queries.ts", `const [row] = await db.select()${where}.orderBy(asc(items.position));`)).toEqual([
      "lib/a/queries.ts:2（等値の条件が items の一意キー（id）を覆っていない。limit(1) を付ける（orderBy だけでは全行を読む））",
    ]);
    expect(scan("lib/a/queries.ts", `const [row] = await db.select().from(sub).where(eq(sub.id, v));`)).toEqual([
      "lib/a/queries.ts:2（from の表を schema から引けない。orderBy と limit(1) で1件を決めるか、SINGLE_ROW_EXCEPTIONS に理由を書く）",
    ]);
    expect(scan("lib/a/queries.ts", `return db.query.items.findFirst({ where: eq(items.id, v) });`)).toEqual([
      "lib/a/queries.ts:2（findFirst は条件を走査で読めない。select で書くか、SINGLE_ROW_EXCEPTIONS に理由を書く）",
    ]);
  });

  it("走査が空振りしていない: queries.ts の名前つきの関数の外にある単行の取得を落とす", () => {
    const ok = `const [row] = await db.select().from(items).where(eq(items.id, v));`;
    const place = "単行の取得は lib/<ドメイン>/queries.ts の名前つきの関数に置く";
    expect(scan("lib/a/lookup.ts", ok)).toEqual([`lib/a/lookup.ts:2（${place}）`]);
    expect(scan("lib/queries.ts", ok)).toEqual([`lib/queries.ts:2（${place}）`]);
    expect(scan("app/a/page.tsx", ok)).toEqual([`app/a/page.tsx:2（${place}）`]);
    expect(scan("scripts/db/queries.ts", ok)).toEqual([`scripts/db/queries.ts:2（${place}）`]);
    expect(
      singleRowOffenders(
        singleRowFetches(
          {
            rel: "lib/a/queries.ts",
            text: `export const row = await db.select().from(items).where(eq(items.id, v)).limit(1);`,
          },
          sampleKeys,
        ),
        new Map(),
      ),
    ).toEqual(["lib/a/queries.ts:1（単行の取得はトップレベルの名前つきの関数の中に置く）"]);
    expect(
      singleRowFetches({ rel: "lib/a/queries.ts", text: `export const g = async (db, v) => {\n${ok}\n};` }, sampleKeys),
    ).toEqual([{ rel: "lib/a/queries.ts", line: 2, fn: "g", why: null }]);
  });

  it("走査が空振りしていない: 1行に決まる取得と、単行でない取得は通す", () => {
    for (const body of [
      `const [row] = await db.select().from(items).where(eq(items.id, v));`,
      `const [row] = await db.select().from(sheets).where(and(eq(sheets.tokenHash, v), gt(sheets.createdAt, w)));`,
      `const [row] = await db.select().from(participants).where(and(eq(participants.sheetId, v), eq(participants.displayName, w)));`,
      `return db.select().from(items).where(v ? eq(items.id, v) : and(eq(items.id, w), eq(items.sheetId, v))).limit(1);`,
      `return db.select().from(items).where(eq(items.sheetId, v)).orderBy(desc(items.createdAt), asc(items.id)).limit(1);`,
      `const [row] = await db.select({ n: count(), total: sum(items.required).mapWith(Number) }).from(items).where(eq(items.sheetId, v));`,
      `return db.select().from(items).where(eq(items.sheetId, v));`,
      `const rows = await db.select().from(items).where(eq(items.sheetId, v));\nreturn rows.map((r) => r.id);`,
      `const [first, ...rest] = await db.select().from(items).where(eq(items.sheetId, v));`,
      `return db.select().from(items).where(eq(items.sheetId, v)).limit(20);`,
      `const [row] = await db.insert(items).values(v).returning();`,
      `const [row] = await db.update(items).set(v).where(eq(items.sheetId, w)).returning();`,
      `await db.insert(claims).select(db.select().from(items).where(eq(items.sheetId, v))).run();`,
      `const [a] = v.split(" ");\nreturn w[0];`,
    ])
      expect(scan("lib/a/queries.ts", body), body).toEqual([]);
  });

  it("走査が空振りしていない: 台帳に載せた関数は条件を問わず、要らなくなった行は落とす", () => {
    const text = `export async function anyItem(db, v) {\nconst [row] = await db.select().from(items).where(eq(items.sheetId, v));\n}\nexport async function item(db, v) {\nconst [row] = await db.select().from(items).where(eq(items.id, v));\n}`;
    const sample = [
      ...singleRowFetches({ rel: "lib/a/queries.ts", text }, sampleKeys),
      ...singleRowFetches({ rel: "lib/a/lookup.ts", text }, sampleKeys),
    ];
    const ledger = new Map([
      ["lib/a/queries.ts#anyItem", "有るかだけを見る"],
      ["lib/a/lookup.ts#anyItem", "有るかだけを見る"],
      ["lib/a/queries.ts#item", "x"],
      ["lib/a/queries.ts#gone", "x"],
      ["lib/a/queries.ts#blank", " "],
    ]);
    expect(singleRowOffenders(sample, ledger)).toEqual([
      "lib/a/lookup.ts:2（単行の取得は lib/<ドメイン>/queries.ts の名前つきの関数に置く）",
      "lib/a/lookup.ts:5（単行の取得は lib/<ドメイン>/queries.ts の名前つきの関数に置く）",
    ]);
    expect(exceptionOffenders(sample, ledger)).toEqual([
      "SINGLE_ROW_EXCEPTIONS の lib/a/queries.ts#item（当たる単行の取得がもう無い。台帳から消す）",
      "SINGLE_ROW_EXCEPTIONS の lib/a/queries.ts#gone（当たる単行の取得がもう無い。台帳から消す）",
      "SINGLE_ROW_EXCEPTIONS の lib/a/queries.ts#blank（理由が空）",
    ]);
  });

  it("単行の取得は queries.ts の名前つきの関数にあり、1行に決まる条件で引いている", () => {
    expect(
      singleRowOffenders(fetches, SINGLE_ROW_EXCEPTIONS),
      "1行に決まらない条件で先頭を取ると、返る行が実行計画しだいになる。docs/db.md の「単行の取得」",
    ).toEqual([]);
  });

  it("台帳の行に理由があり、いまのコードに当たる", () => {
    expect(exceptionOffenders(fetches, SINGLE_ROW_EXCEPTIONS)).toEqual([]);
  });
});
