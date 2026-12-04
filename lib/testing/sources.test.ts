/**
 * 走査の土台（lib/testing/）が黙って壊れないことと、各テストが土台を通していることを固定する。
 */
import { describe, expect, it } from "vitest";
import { lineOf, readSource, REPO_ROOT, sourceFiles, sourceTexts, stripComments, trackedTextFiles } from "./sources.ts";
import { relFromRepo, repoSourceFiles } from "./ts-project.ts";

/** 禁止する形を検知の条件として書いているので、自分自身は対象外。 */
const SELF = "lib/testing/sources.test.ts";

/** ディレクトリを自前で歩いてよいファイル（リポジトリのソースを読むためではないもの）。理由を値に書く。 */
const ALLOWED_OWN_WALK: Record<string, string> = {
  "lib/testing/sources.ts": "走査そのものの実体",
  "scripts/delegate-target.ts": "Codex のセッションの記録（リポジトリの外）を探す",
  ".claude/hooks/lib/rules.ts": "フックの本体。テストの土台に依存させない",
  "scripts/lib/browser-cache.ts":
    "事前バンドルの置き場（node_modules の下）から、持ち主の居ない pid の置き場を探す。ソースは読まない",
};

describe("走査の土台", () => {
  it("ソースを拾えている（壊れて0件のまま緑にならない）", () => {
    const files = sourceFiles({ roots: ["lib"] });
    expect(files).toContain("lib/testing/sources.ts");
  });

  it("テストファイルは既定で対象外", () => {
    expect(sourceFiles({ roots: ["lib/testing"] })).not.toContain(SELF);
    expect(sourceFiles({ roots: ["lib/testing"], includeTests: true })).toContain(SELF);
  });

  it("拡張子と除外の指定が効く", () => {
    expect(sourceFiles({ roots: ["docs"], ext: "md" }).every((f) => f.endsWith(".md"))).toBe(true);
    expect(sourceFiles({ roots: ["lib/testing"], skipFiles: ["lib/testing/sources.ts"] })).not.toContain(
      "lib/testing/sources.ts",
    );
  });

  it("起点から1件も拾えなければ例外にする", () => {
    expect(() => sourceFiles({ roots: ["lib/testing"], ext: "yml" })).toThrow(/走査対象/);
    expect(() => sourceFiles({ roots: ["no-such-dir"] })).toThrow();
  });

  it("読み出しは頂点が基準（実行する場所に依存しない）", () => {
    expect(REPO_ROOT.endsWith("/")).toBe(true);
    expect(readSource("package.json")).toContain('"name":');
    expect(sourceTexts({ roots: ["lib/testing"] }).map((f) => f.rel)).toContain("lib/testing/sources.ts");
  });

  it("コミットされうるテキストを拾い、gitignore 済みと worktree の写しは拾わない", () => {
    const rels = trackedTextFiles().map((f) => f.rel);
    expect(rels).toContain("package.json");
    expect(rels.some((r) => r.startsWith("node_modules/") || r.startsWith(".claude/worktrees/"))).toBe(false);
  });

  it("stripComments はコメントだけを落とし、行番号と文字列を保つ", () => {
    const src = ['const url = "https://example.org"; // 説明', "/* 済み\n 済み */", "const a = 1;"].join("\n");
    const out = stripComments(src);
    expect(out).toContain('"https://example.org"');
    expect(out).not.toMatch(/説明|済み/);
    expect(out.length).toBe(src.length);
    expect(out.split("\n").length).toBe(src.split("\n").length);
  });

  it("stripComments は正規表現・テンプレート・JSX のテキストの中身に釣られない", () => {
    // 正規表現の中の引用符を文字列の始まりと読むと、後ろのコメントが丸ごと残る。
    const regex = ["const q = /\\?[^\\s\"'<>]+/g;", "/* 済み */", "const a = 1;"].join("\n");
    expect(stripComments(regex)).not.toContain("済み");
    // 除算と JSX の閉じタグは正規表現ではない。
    const jsx = ["const w = a / b;", "const e = <div>a // 本文</div>;", "/* 済み */"].join("\n");
    const out = stripComments(jsx);
    expect(out).not.toContain("済み");
    // JSX のテキストの `//` はコメントではない。
    expect(out).toContain("// 本文");
    expect(stripComments("const t = `a // b ${c} /* d */`;", "x.ts")).toContain("/* d */");
  });

  it("lineOf は1始まりの行番号を返す", () => {
    expect(lineOf("a\nb\nc", 4)).toBe(3);
  });
});

describe("走査テストの書き方", () => {
  const ALL = repoSourceFiles().map((file) => {
    const rel = relFromRepo(file);
    return { rel, text: readSource(rel) };
  });

  it("ディレクトリを自前で歩いていない（lib/testing の土台を使う）", () => {
    const offenders = ALL.filter(
      ({ rel, text }) => rel !== SELF && !(rel in ALLOWED_OWN_WALK) && /\breaddirSync\b/.test(stripComments(text, rel)),
    ).map((f) => f.rel);
    expect(
      offenders,
      "ファイルの集め方は lib/testing/sources.ts（sourceFiles / sourceTexts / trackedTextFiles）を使う。" +
        "ソースを読むためでないものは ALLOWED_OWN_WALK へ理由つきで足す",
    ).toEqual([]);
  });

  it("tsconfig の解決を自前で持ち直していない", () => {
    const offenders = ALL.filter(
      ({ rel, text }) =>
        rel !== "lib/testing/ts-project.ts" && rel !== SELF && text.includes("parseJsonConfigFileContent("),
    ).map((f) => f.rel);
    expect(offenders, "tsconfig の解決は lib/testing/ts-project.ts（parseTsconfig / repoSourceFiles）を使う").toEqual(
      [],
    );
  });

  it("ALLOWED_OWN_WALK に書いたファイルが在る（消えた例外を残さない）", () => {
    const known = new Set(ALL.map((f) => f.rel));
    expect(Object.keys(ALLOWED_OWN_WALK).filter((f) => !known.has(f))).toEqual([]);
  });
});
