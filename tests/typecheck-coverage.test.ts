/**
 * コミットされうる TypeScript が1つ残らず `pnpm typecheck` の対象に入っていることを固定する。
 *
 * tsc は include のワイルドカードで拾ったファイルを拡張子を除いた名前で束ね、1つだけを採る（`.ts` > `.tsx`）。
 * 同じ場所に拡張子違いの同名ファイルを置くと片方が型検査から静かに消え、中に型エラーがあっても緑になる。
 * `.` で始まるディレクトリ（`.claude/hooks`）は `**` に入らないので、include に足し忘れても同じく消える。
 */
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { trackedTextFiles } from "../lib/testing/sources.ts";
import { parseTsconfig, relFromRepo } from "../lib/testing/ts-project.ts";

const TS_FILE = /\.(ts|tsx|mts)$/;

const tracked = trackedTextFiles()
  .map((f) => f.rel)
  .filter((rel) => TS_FILE.test(rel));

describe("型検査の対象から静かに漏れるソースが無い", () => {
  it("走査が空振りしていない", () => {
    expect(tracked.length).toBeGreaterThan(20);
  });

  it("コミットされうる .ts / .tsx / .mts は全部 tsc の対象に入っている", () => {
    const parsed = parseTsconfig();
    expect(parsed.errors.filter((e) => e.category === ts.DiagnosticCategory.Error)).toEqual([]);
    const targets = new Set(parsed.fileNames.map(relFromRepo));
    expect(
      tracked.filter((rel) => !targets.has(rel)),
      "tsc がこのファイルを見ていない（型エラーがあっても pnpm typecheck は緑になる）。" +
        "`.` で始まるディレクトリなら tsconfig の include に足す。拡張子違いの同名ファイルなら名前を分ける",
    ).toEqual([]);
  });

  it("拡張子だけが違う同名のソースを置かない", () => {
    const byStem = new Map<string, string[]>();
    for (const rel of tracked) {
      const stem = rel.replace(TS_FILE, "");
      byStem.set(stem, [...(byStem.get(stem) ?? []), rel]);
    }
    expect(
      [...byStem.values()].filter((files) => files.length > 1),
      "拡張子違いの同名ファイル。tsc は片方（.ts）しか型検査しない",
    ).toEqual([]);
  });
});
