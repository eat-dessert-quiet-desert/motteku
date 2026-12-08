/**
 * 設計メモのフック（.claude/hooks/checks/design-memo.ts）を、一時リポジトリで「重い判断 × リンクあり／なし」の行列で回す。
 * このリポジトリ自身の差分には当てない（ブランチの中身で結果が変わるため）。読み取りの細部は design-memo.test.ts。
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { designMemoCheck } from "../../.claude/hooks/checks/design-memo.ts";
import { commandsOf } from "../../.claude/hooks/lib/shell.ts";
import { tempRepo } from "../../lib/testing/temp-repo.ts";
import { hookOutput, runHook } from "./helpers.ts";

const fixture = tempRepo("motteku-design-memo-");
const REPO = fixture.dir;
afterAll(() => fixture.remove());

const pkg = (deps: Record<string, string>) => JSON.stringify({ name: "x", dependencies: deps }, null, 2) + "\n";

beforeAll(() => {
  fixture.put("package.json", pkg({ a: "1.0.0" }));
  fixture.put("migrations/0001.sql", "CREATE TABLE items (id TEXT);\n");
  fixture.put("lib/time.ts", "export const x = 1;\n");
  fixture.put("lib/eslint/rule.ts", "export const y = 1;\n");
  fixture.commitBaseline();
});

/** `main` から切ったブランチに1つ変更を積む。 */
function branch(name: string, change: () => void, message = name): void {
  fixture.git("switch", "-q", "-C", name, "main");
  change();
  fixture.git("add", ".");
  fixture.git("commit", "-q", "-m", message);
}

const LINK = "https://github.com/o/r/issues/1#issuecomment-123";

function denial(command: string): string | undefined {
  return designMemoCheck({ tool: "Bash", toolInput: { command }, cwd: REPO, commands: commandsOf(command, REPO) });
}

const HEAVY: readonly (readonly [string, () => void])[] = [
  ["新しい依存", () => fixture.put("package.json", pkg({ a: "1.0.0", b: "2.0.0" }))],
  ["新しいテーブル", () => fixture.put("migrations/0002.sql", "CREATE TABLE answers (id TEXT);\n")],
  ["新しい層", () => fixture.put("lib/db/index.ts", "export const z = 1;\n")],
];

const LIGHT: readonly (readonly [string, () => void])[] = [
  ["依存の版を上げただけ", () => fixture.put("package.json", pkg({ a: "1.1.0" }))],
  ["既存の層にファイルを足した", () => fixture.put("lib/eslint/other.ts", "export const w = 1;\n")],
  ["テーブルを変えただけ", () => fixture.put("migrations/0002.sql", "ALTER TABLE items ADD COLUMN n INTEGER;\n")],
];

describe("重い判断を含む PR", () => {
  it.each(HEAVY)("%s: リンクが無ければ止め、あれば通す", (name, change) => {
    branch(`heavy-${name}`, change);
    expect(denial('gh pr create --title t --body "Closes #1"')).toContain(name);
    expect(denial(`gh pr create --title t --body "設計メモ: ${LINK}"`)).toBeUndefined();
  });

  it("--fill はコミットのメッセージを本文として読む", () => {
    branch("fill-without", HEAVY[0]?.[1] ?? (() => undefined));
    expect(denial("gh pr create --fill")).toBeTypeOf("string");
    branch("fill-with", HEAVY[0]?.[1] ?? (() => undefined), `依存を足す\n\n${LINK}`);
    expect(denial("gh pr create --fill")).toBeUndefined();
  });
});

describe("黙って通すもの", () => {
  it.each(LIGHT)("%s", (name, change) => {
    branch(`light-${name}`, change);
    expect(denial('gh pr create --title t --body "Closes #1"')).toBeUndefined();
  });

  it("比べる先が無い・本文が読めないときは素通り", () => {
    branch("unknown", HEAVY[0]?.[1] ?? (() => undefined));
    expect(denial('gh pr create --base nothing --body "x"')).toBeUndefined();
    expect(denial("gh pr create --body-file missing.md")).toBeUndefined();
  });

  it("gh pr create でなければ git を見ない", () => {
    branch("other", HEAVY[0]?.[1] ?? (() => undefined));
    expect(denial("gh pr view 1")).toBeUndefined();
  });
});

describe("入口（run.sh → pre-tool-use.ts）", () => {
  it("一時リポジトリの cwd で止める", () => {
    branch("entry", HEAVY[2]?.[1] ?? (() => undefined));
    const { stdout, status } = runHook({
      tool_name: "Bash",
      tool_input: { command: 'gh pr create --title t --body "Closes #1"' },
      cwd: REPO,
    });
    expect(status).toBe(0);
    expect(hookOutput(stdout).hookSpecificOutput?.permissionDecisionReason).toContain("lib/db");
  });
});
