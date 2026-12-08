/**
 * 設計メモのフック（.claude/hooks/checks/design-memo.ts）の、git を起こさない部分。
 * 「重い判断 × リンクあり／なし」を一時リポジトリで回すのは design-memo.shell.test.ts。
 */
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { addedDependencies, addedLayers, addedTables } from "../../.claude/hooks/checks/design-memo.ts";
import { readPrCreate } from "../../.claude/hooks/lib/pr-create.ts";
import { commandsOf } from "../../.claude/hooks/lib/shell.ts";

const DIR = mkdtempSync(join(tmpdir(), "motteku-design-memo-"));
writeFileSync(join(DIR, "body.md"), "## 設計メモ\n\nhttps://github.com/o/r/issues/1#issuecomment-9\n");
afterAll(() => rmSync(DIR, { recursive: true, force: true }));

const read = (command: string, cwd = DIR) => readPrCreate(commandsOf(command, cwd) ?? []);

describe("PR を読む作業場所", () => {
  it.each([
    "(cd elsewhere && pwd)",
    "output=$(cd elsewhere && pwd)",
    "bash -c 'cd elsewhere && pwd'",
    "cd elsewhere | cat",
    "cd elsewhere &",
  ])("別のシェル内の cd を親に持ち越さない（%s）", (command) => {
    expect(read(command + "\ngh pr create --body x")?.dir).toBe(DIR);
  });

  it("展開で決まる場所を不明とし、その後の絶対パスから追跡を再開する", () => {
    const prefix = 'cd "$TARGET" && cd nested && ';
    expect(read(prefix + "gh pr create --body x")).toMatchObject({ dir: undefined, body: "x" });
    expect(read(prefix + "gh pr create --body-file body.md")?.body).toBeUndefined();
    expect(read(prefix + `cd "${DIR}" && gh pr create --body x`)?.dir).toBe(DIR);
  });

  it("同じシェル内の cd は後のコマンドに効く", () => {
    expect(read("{ cd nested && pwd; }; gh pr create --body x")?.dir).toBe(join(DIR, "nested"));
    expect(read("cd '$TARGET' && gh pr create --body x")?.dir).toBe(join(DIR, "$TARGET"));
  });
});

describe("本文の渡し方を全部読む", () => {
  it.each([
    ["直書き", 'gh pr create --title t --body "x #issuecomment-1"', "x #issuecomment-1"],
    ["直書き（=）", "gh pr create --body=y", "y"],
    ["短いフラグ", "gh pr create -b z", "z"],
    ["ファイル", "gh pr create --body-file body.md", "#issuecomment-9"],
    ["ファイル（cd の後）", `cd ${DIR} && gh pr create -F body.md`, "#issuecomment-9"],
    ["ヒアドキュメント", "gh pr create --body-file - <<'EOF'\nh #issuecomment-2\nEOF", "h #issuecomment-2"],
    ["コマンド置換", `gh pr create --body "$(cat <<'EOF'\nc #issuecomment-3\nEOF\n)"`, "c #issuecomment-3"],
  ])("%s", (_, command, expected) => {
    expect(read(command, _ === "ファイル（cd の後）" ? tmpdir() : DIR)?.body).toContain(expected);
  });

  it("読めない本文は undefined（素通りの合図）", () => {
    expect(read("gh pr create --body-file missing.md")?.body).toBeUndefined();
    expect(read("cat b.md | gh pr create --body-file -")?.body).toBeUndefined();
  });

  it("向け先と --fill を読む", () => {
    expect(read("gh pr create --base release --fill")).toMatchObject({ base: "release", fill: true });
    expect(read("gh pr create -B dev -H feat/1-x --body x")).toMatchObject({ base: "dev", head: "feat/1-x" });
  });

  it("gh pr create でなければ undefined", () => {
    expect(read("gh pr view 1")).toBeUndefined();
    expect(read('echo "gh pr create --body x"')).toBeUndefined();
  });
});

describe("重い判断の線", () => {
  const pkg = (deps: Record<string, string>, dev: Record<string, string> = {}) =>
    JSON.stringify({ dependencies: deps, devDependencies: dev });

  it("依存の名前が増えたときだけ数える（版の上げ下げは数えない）", () => {
    expect(addedDependencies(pkg({ a: "1" }), pkg({ a: "2" }))).toEqual([]);
    expect(addedDependencies(pkg({ a: "1" }), pkg({ a: "1" }, { b: "1" }))).toEqual(["b"]);
    expect(addedDependencies(pkg({ a: "1", b: "1" }), pkg({ a: "1" }))).toEqual([]);
  });

  it("package.json が壊れていれば undefined（素通り）", () => {
    expect(addedDependencies(pkg({}), "{")).toBeUndefined();
    expect(addedDependencies("{", pkg({}))).toBeUndefined();
  });

  it("足した CREATE TABLE だけを拾う", () => {
    const diff = [
      "+++ b/migrations/0002.sql",
      "+CREATE TABLE IF NOT EXISTS items (id TEXT);",
      "+create table `answers` (id text);",
      "-CREATE TABLE old (id TEXT);",
      "+ALTER TABLE items ADD COLUMN n INTEGER;",
      "+-- CREATE TABLE in a comment",
    ].join("\n");
    expect(addedTables(diff)).toEqual(["items", "answers"]);
  });

  it("lib/ 直下に増えたディレクトリを拾う", () => {
    expect(addedLayers(["lib/eslint", "lib/testing"], ["lib/db", "lib/eslint", "lib/testing"])).toEqual(["lib/db"]);
    expect(addedLayers(["lib/eslint"], ["lib/eslint"])).toEqual([]);
  });
});
