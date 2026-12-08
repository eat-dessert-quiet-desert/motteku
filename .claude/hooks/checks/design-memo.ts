/**
 * 重い判断（新しい依存・新しいテーブル・新しい層）を含む PR を、設計メモへのリンク無しで作らせない（仕様 design-gate の D6）。
 *
 * なぜ要るか: 設計メモは人の承認を待たずに書いて実装へ進む（#41）ので、書いたかどうかを確かめる段が他に無い。
 * 書いた跡は issue のコメントにしか残らないので、PR 本文にそのリンク（`#issuecomment-`）があるかだけを見る。
 * 重い判断は AI のレビューだけで通してよいかの線（#22）にも使うので、少なくともこの区分では書き漏らさせない。
 * 画面・汎用処理など、機械で線を引けない対象は skill `start` の手順と PR テンプレートの節が持つ（ここでは見ない）。
 *
 * **重い判断の線はここの1箇所が持つ**（`heavyChanges`）。変えるときは docs/design-memo.md の表と tests/agent/design-memo.* を一緒に直す。
 *
 * 判定できないとき（git が無い・比べる先が無い・本文が読めない・package.json が壊れている）は素通りする。
 * `gh pr create` のときだけ git を起こす（他のコマンドでは何もしないので、Bash のたびに重くならない）。
 */
import { execFileSync } from "node:child_process";
import { parseJson, toJsonObject } from "../../../lib/json.ts";
import { type PrCreate, readPrCreate } from "../lib/pr-create.ts";
import type { Check } from "../lib/types.ts";

/** 設計メモ（issue のコメント）へのリンク。 */
const MEMO_LINK = /#issuecomment-\d+/;
/** 依存の名前を数える欄。 */
const DEP_FIELDS = ["dependencies", "devDependencies", "optionalDependencies", "peerDependencies"] as const;
/** 新しいディレクトリができたら「新しい層」とみなす場所。 */
const LAYER_ROOT = "lib";
/** git を待つ上限。超えたら判定できないとして素通り。 */
const GIT_TIMEOUT_MS = 3_000;

export interface HeavyChanges {
  readonly dependencies: readonly string[];
  readonly tables: readonly string[];
  readonly layers: readonly string[];
}

/** `head` にあって `base` に無い依存の名前。どちらかが読めなければ `undefined`。 */
export function addedDependencies(base: string | undefined, head: string | undefined): string[] | undefined {
  const before = depNames(base);
  const after = depNames(head);
  if (after === undefined) return undefined;
  if (before === undefined) return base === undefined ? [...after] : undefined;
  return [...after].filter((name) => !before.has(name)).sort();
}

function depNames(pkg: string | undefined): Set<string> | undefined {
  if (pkg === undefined) return undefined;
  const parsed = parseJson(pkg);
  if (parsed === undefined) return undefined;
  const fields = toJsonObject(parsed);
  return new Set(DEP_FIELDS.flatMap((field) => Object.keys(toJsonObject(fields[field]))));
}

/** `git diff --unified=0` の出力から、足した `CREATE TABLE` の行（テーブル名）。 */
export function addedTables(diff: string): string[] {
  const tables: string[] = [];
  for (const line of diff.split("\n")) {
    if (!line.startsWith("+") || line.startsWith("+++")) continue;
    const m = /^\s*create\s+(?:temp(?:orary)?\s+)?table\s+(?:if\s+not\s+exists\s+)?([`"[]?[\w.]+[`"\]]?)/i.exec(
      line.slice(1),
    );
    if (m?.[1]) tables.push(m[1].replace(/[`"[\]]/g, ""));
  }
  return tables;
}

/** `head` にあって `base` に無い `lib/` 直下のディレクトリ。 */
export function addedLayers(base: readonly string[], head: readonly string[]): string[] {
  const before = new Set(base);
  return head.filter((dir) => !before.has(dir)).sort();
}

export function isHeavy(changes: HeavyChanges): boolean {
  return changes.dependencies.length + changes.tables.length + changes.layers.length > 0;
}

function git(dir: string, ...args: string[]): string | undefined {
  try {
    return execFileSync("git", ["-C", dir, ...args], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
      timeout: GIT_TIMEOUT_MS,
    });
  } catch {
    return undefined;
  }
}

/** 比べる先（`origin/<base>`、無ければ `<base>`）との分岐点から head までの重い判断。読めなければ `undefined`。 */
export function heavyChanges(pr: PrCreate): { changes: HeavyChanges; range: [string, string] } | undefined {
  if (pr.dir === undefined) return undefined;
  const head = pr.head === undefined ? "HEAD" : resolveRef(pr.dir, pr.head);
  const baseRef = resolveRef(pr.dir, pr.base);
  if (head === undefined || baseRef === undefined) return undefined;
  const mergeBase = git(pr.dir, "merge-base", baseRef, head)?.trim();
  if (!mergeBase) return undefined;
  const dependencies = addedDependencies(
    git(pr.dir, "show", `${mergeBase}:package.json`),
    git(pr.dir, "show", `${head}:package.json`),
  );
  const diff = git(pr.dir, "diff", "--unified=0", "--no-color", mergeBase, head, "--", "*.sql");
  const layersBefore = git(pr.dir, "ls-tree", "-d", "--name-only", mergeBase, `${LAYER_ROOT}/`);
  const layersAfter = git(pr.dir, "ls-tree", "-d", "--name-only", head, `${LAYER_ROOT}/`);
  if (dependencies === undefined || diff === undefined || layersBefore === undefined || layersAfter === undefined)
    return undefined;
  const lines = (s: string) => s.split("\n").filter((l) => l !== "");
  return {
    changes: { dependencies, tables: addedTables(diff), layers: addedLayers(lines(layersBefore), lines(layersAfter)) },
    range: [mergeBase, head],
  };
}

function resolveRef(dir: string, name: string): string | undefined {
  for (const ref of [`origin/${name}`, name]) {
    const sha = git(dir, "rev-parse", "--verify", "--quiet", `${ref}^{commit}`)?.trim();
    if (sha) return sha;
  }
  return undefined;
}

function reason(changes: HeavyChanges): string {
  const found = [
    changes.dependencies.length > 0 ? `新しい依存（${changes.dependencies.join("・")}）` : "",
    changes.tables.length > 0 ? `新しいテーブル（${changes.tables.join("・")}）` : "",
    changes.layers.length > 0 ? `新しい層（${changes.layers.join("・")}）` : "",
  ].filter((s) => s !== "");
  return (
    `この PR は重い判断（${found.join("、")}）を含むのに、本文に設計メモへのリンク（issue コメントの URL。` +
    "`#issuecomment-` を含むもの）が無い。issue に `## 設計メモ` をコメントし、" +
    "PR 本文の「設計メモ」の節にそのリンクを書いて作り直す（書き方は docs/design-memo.md。承認は待たない）。"
  );
}

export const designMemoCheck: Check = ({ commands }) => {
  const pr = readPrCreate(commands ?? []);
  if (pr?.dir === undefined) return undefined;
  const found = heavyChanges(pr);
  if (found === undefined || !isHeavy(found.changes)) return undefined;
  const body =
    pr.body ?? (pr.fill ? git(pr.dir, "log", "--format=%B", `${found.range[0]}..${found.range[1]}`) : undefined);
  if (body === undefined || MEMO_LINK.test(body)) return undefined;
  return reason(found.changes);
};
