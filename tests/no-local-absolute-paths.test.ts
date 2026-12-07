/**
 * 手元のマシンの絶対パス（ユーザー名の入ったホームディレクトリ）をコミットしない。
 *
 * 書いた本人の PC でしか意味を持たず、public なリポジトリではユーザー名まで出る。
 * リポジトリの中は頂点からの相対パスで書く。ホームの下は道具の標準の置き場（`~/.claude` など）だけ書き、
 * 手元のフォルダ構成（`~/<フォルダ>/…`）は書かない。手元の置き場そのものはエージェントのメモリへ。
 * ユーザー名の位置を `...` にした説明文（`/Users/...`）は許す。
 */
import { describe, expect, it } from "vitest";
import { lineOf, trackedTextFiles } from "../lib/testing/sources.ts";

const LOCAL_ABS_PATH = /(?<![\w./~-])\/(?:Users|home)\/[A-Za-z0-9_-][A-Za-z0-9._-]*|(?<!\w)[A-Za-z]:\\Users\\/;

/**
 * ホームの下の手元のフォルダ構成（`~/work/app` の `~/work`）。フォルダ名やリポジトリの並びは手元にしか無い情報。
 * 道具の標準の置き場（`~/.claude`・`~/Library`）と省略（`~/…`）は、英数字で始まらないか除外の名前で許す。
 */
const HOME_FOLDER = /(?<![\w./~-])~\/(?!Library\/)[A-Za-z0-9][A-Za-z0-9._-]*/;

/** 見本を持つこのテスト自身だけを外す。ほかを足さない。 */
const SELF = "tests/no-local-absolute-paths.test.ts";

export function localPathOffenders(files: readonly { rel: string; text: string }[]): string[] {
  return files.flatMap(({ rel, text }) =>
    [LOCAL_ABS_PATH, HOME_FOLDER].flatMap((re) => {
      const found = re.exec(text);
      return found ? [`${rel}:${lineOf(text, found.index)}（${found[0]}）`] : [];
    }),
  );
}

describe("手元の絶対パスをコミットしない", () => {
  const files = trackedTextFiles({ exclude: [SELF] });

  it("走査が空振りしていない", () => {
    expect(files.length).toBeGreaterThan(50);
    expect(localPathOffenders([{ rel: "a.md", text: "x\n/Users/someone/dev/app" }])).toEqual([
      "a.md:2（/Users/someone）",
    ]);
    expect(LOCAL_ABS_PATH.test("/home/someone/work")).toBe(true);
    expect(LOCAL_ABS_PATH.test("C:\\Users\\someone")).toBe(true);
    // LOCAL_ABS_PATH が許すもの: 語中のパス・説明文・ホーム相対（ホーム相対は HOME_FOLDER が見る）。
    expect(LOCAL_ABS_PATH.test("Admin/Users/Edit")).toBe(false);
    expect(LOCAL_ABS_PATH.test("`/Users/...` のように書かない")).toBe(false);
    expect(LOCAL_ABS_PATH.test("~/work/app")).toBe(false);
    // ホームの下の手元のフォルダ構成も落とす。道具の標準の置き場（ドットで始まる・Library）と省略は許す。
    expect(localPathOffenders([{ rel: "b.md", text: "置き場は ~/work/app" }])).toEqual(["b.md:1（~/work）"]);
    for (const allowed of ["~/.claude/settings.json", "~/Library/Caches", "`~/…` で書く", "[\\w.@~/-]"]) {
      expect(localPathOffenders([{ rel: "c.md", text: allowed }]), allowed).toEqual([]);
    }
  });

  it("コード・コメント・ドキュメントに手元の絶対パスが無い", () => {
    expect(
      localPathOffenders(files),
      "手元のパスが入っている。リポジトリの中は頂点からの相対パスで書く。ホームの下は道具の標準の置き場（`~/.claude` など）だけ書き、手元のフォルダ構成は書かない",
    ).toEqual([]);
  });
});
