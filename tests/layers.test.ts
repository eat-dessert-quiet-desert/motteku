/**
 * 層の地図（docs/architecture.md）を固定する。下の層から上の層への import と、地図に無い置き場のファイルを落とす。
 *
 * 上の層は下の層を読んでよい。同じ層どうしは読んでよい（循環は tests/import-cycles.test.ts が見る）。
 * 地図の正はこのファイルの LAYERS と CROSS_CUTTING で、docs の地図はその写し。
 */
import { describe, expect, it } from "vitest";
import { lineOf } from "../lib/testing/sources.ts";
import { relFromRepo, repoImports } from "../lib/testing/ts-project.ts";

/** 上から順に並べた層。添字が大きいほど下の層。 */
export const LAYERS = ["道具", "入口", "部品", "ドメイン", "横断の仕組み", "土台"] as const;
export type Layer = (typeof LAYERS)[number];

/** `lib/` の下で、ドメインを持たず各ドメインから使われる仕組み。ここに無い `lib/<名前>/` はドメインとみなす。 */
export const CROSS_CUTTING: ReadonlySet<string> = new Set(["db", "access", "copy"]);

/** 置き場から層を決める。地図に無い置き場は null。 */
export function layerOf(rel: string): Layer | null {
  const parts = rel.split("/");
  const [top, second] = parts;
  if (/\.test\.tsx?$/.test(rel)) return "道具";
  if (top === "scripts" || top === "tests" || rel.startsWith(".claude/hooks/")) return "道具";
  if (parts.length === 1) {
    if (/\.config\.ts$/.test(rel)) return "道具";
    if (rel === "proxy.ts" || rel === "instrumentation.ts") return "入口";
    return null;
  }
  if (top === "app" || rel === "worker/index.ts") return "入口";
  if (top === "components") return "部品";
  if (top === "lib" && second !== undefined) {
    if (parts.length === 2) return "土台";
    if (second === "testing" || second === "eslint") return "道具";
    return CROSS_CUTTING.has(second) ? "横断の仕組み" : "ドメイン";
  }
  return null;
}

export interface SourceImports {
  readonly rel: string;
  readonly text: string;
  readonly imports: readonly { readonly to: string; readonly pos: number }[];
}

/** 地図に無い置き場のファイルと、下の層から上の層への import を `相対パス:行（理由）` で返す。 */
export function layerOffenders(files: readonly SourceImports[]): string[] {
  return files.flatMap(({ rel, text, imports }) => {
    const from = layerOf(rel);
    if (from === null) return [`${rel}:1（層の地図に無い置き場）`];
    return imports.flatMap(({ to, pos }) => {
      const target = layerOf(to);
      if (target === null || LAYERS.indexOf(from) <= LAYERS.indexOf(target)) return [];
      return [`${rel}:${lineOf(text, pos)}（${from} → ${target} の ${to}）`];
    });
  });
}

describe("層の地図", () => {
  const files = repoImports().map(({ file, text, imports }) => ({
    rel: relFromRepo(file),
    text,
    imports: imports.map(({ to, pos }) => ({ to: relFromRepo(to), pos })),
  }));

  it("走査が空振りしていない", () => {
    expect(files.length).toBeGreaterThan(20);
    expect(files.flatMap((f) => f.imports).length).toBeGreaterThan(20);
    const sample = (rel: string, to: string): SourceImports => ({
      rel,
      text: `import "./x";`,
      imports: [{ to, pos: 0 }],
    });
    expect(
      layerOffenders([
        sample("lib/time.ts", "lib/db/index.ts"),
        sample("lib/lists/queries.ts", "components/Button.tsx"),
        sample("app/page.tsx", "lib/testing/sources.ts"),
        sample("server.ts", "lib/time.ts"),
      ]),
    ).toEqual([
      "lib/time.ts:1（土台 → 横断の仕組み の lib/db/index.ts）",
      "lib/lists/queries.ts:1（ドメイン → 部品 の components/Button.tsx）",
      "app/page.tsx:1（入口 → 道具 の lib/testing/sources.ts）",
      "server.ts:1（層の地図に無い置き場）",
    ]);
    expect(
      layerOffenders([
        sample("app/page.tsx", "components/Button.tsx"),
        sample("components/lists/Row.tsx", "lib/lists/queries.ts"),
        sample("lib/lists/queries.ts", "lib/db/index.ts"),
        sample("lib/db/index.ts", "lib/time.ts"),
        sample("lib/lists/a.test.ts", "lib/testing/sources.ts"),
        sample("vite.config.ts", "lib/time.ts"),
      ]),
    ).toEqual([]);
  });

  it("下の層から上の層への import と、地図に無い置き場のファイルが無い", () => {
    expect(
      layerOffenders(files),
      "上の層へ向かう import は、共通の部分を下の層へ移して向きをそろえる。新しい置き場は tests/layers.test.ts の地図と docs/architecture.md に足す",
    ).toEqual([]);
  });
});
