/**
 * `gh pr create` の直前に、画面を触った PR で押しておく項目を見せる（PreToolUse。止めない）。
 *
 * なぜ要るか: 押す項目は PR テンプレートの「画面を変えたとき」にあるが、エージェントは `--body` で本文を渡すので、
 * テンプレートを開かずに PR を作れる。パスで載る規約は「PR を出す前に」という時点を指せない。
 *
 * 止めずに見せるだけにする（まず警告で回して回数を見る。.claude/rules/agent-tooling.md）。`checks/` は止める判定の
 * 置き場なので、ここは別に置く。項目は持たず、テンプレートの節を読んで見せる（書き写すと片方が古くなる）。
 *
 * 黙るとき: `gh pr create` でない・画面（`app/`・`components/`。テストだけの変更は除く）を触っていない・
 * 本文に押した操作が書いてある・同じセッションで2回目・テンプレートが読めない。
 * 比べる先は `origin/<base>`（同名のローカルブランチは fetch で進まず、他人のマージぶんが差分に混ざる）。
 * 比べる先が分からないときは見せる側に倒す。
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { readPrCreate, writtenText } from "../lib/pr-create.ts";
import { workTreeOf } from "../lib/repo.ts";
import { firstTimeInSession } from "../lib/rules.ts";
import type { SimpleCommand } from "../lib/shell.ts";

export const TEMPLATE = ".github/pull_request_template.md";
export const SECTION = "## 画面を変えたとき";
/** 本文の印。後ろに何か書いてあるときだけ「押した」と読む（テンプレートの空欄を写しただけでは黙らない）。 */
const PRESSED = /押した操作[:：][^\S\n]*\S/;
const SCREEN = /^(app|components)\//;
const TEST_FILE = /\.test\.tsx?$/;
const GIT_TIMEOUT_MS = 3_000;

/** 本文に押した操作が書いてあるか。HTML コメント（テンプレートの説明）は数えない。 */
export function hasPressed(body: string): boolean {
  return PRESSED.test(writtenText(body));
}

/** 画面のファイル（テストを除く）。 */
export function screenFiles(changed: readonly string[]): string[] {
  return changed.filter((f) => SCREEN.test(f) && !TEST_FILE.test(f));
}

/** テンプレートの節（見出しから、次の見出しの手前まで）。無ければ空。 */
export function sectionOf(template: string, heading: string): string {
  const lines = template.split("\n");
  const start = lines.findIndex((l) => l.startsWith(heading));
  if (start < 0) return "";
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((l) => l.startsWith("## "));
  return [heading, ...(end < 0 ? rest : rest.slice(0, end))].join("\n").trim();
}

/** `origin/<base>` との分岐点から head までに変わったファイル。比べられなければ `undefined`。 */
function changedFiles(dir: string, base: string, head: string): string[] | undefined {
  try {
    const out = execFileSync("git", ["-C", dir, "diff", "--name-only", `origin/${base}...${head}`, "--"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
      timeout: GIT_TIMEOUT_MS,
    });
    return out.split("\n").filter((l) => l !== "");
  } catch {
    return undefined;
  }
}

export interface NoticeInput {
  readonly commands: readonly SimpleCommand[];
  readonly cwd: string;
  readonly sessionId: string | undefined;
}

/** 見せる文。黙るなら undefined。 */
export function verifyBeforePr({ commands, cwd, sessionId }: NoticeInput): string | undefined {
  const pr = readPrCreate(commands, cwd);
  if (pr === undefined) return undefined;
  if (pr.body !== undefined && hasPressed(pr.body)) return undefined;
  const root = workTreeOf(pr.dir)?.root;
  if (root === undefined) return undefined;
  const changed = changedFiles(pr.dir, pr.base, pr.head ?? "HEAD");
  const screens = changed === undefined ? undefined : screenFiles(changed);
  if (screens?.length === 0) return undefined;

  let section: string;
  try {
    section = sectionOf(readFileSync(join(root, TEMPLATE), "utf8"), SECTION);
  } catch {
    return undefined;
  }
  if (section === "") return undefined;
  // セッションで1回の印は、規約を載せるときと同じ置き方（lib/rules.ts）を使う。
  if (firstTimeInSession([{ name: "verify-before-pr", paths: [], body: "" }], sessionId).length === 0) return undefined;

  const touched =
    screens === undefined
      ? `比べる先（origin/${pr.base}）が読めなかったので、画面を触ったものとして見せる。`
      : `触った画面: ${screens.slice(0, 5).join("・")}${screens.length > 5 ? ` ほか ${screens.length - 5} 件` : ""}`;
  return (
    `画面を触った PR なのに、本文に押した操作が書かれていない。${touched}\n\n` +
    `${TEMPLATE} の節:\n\n${section}\n\n` +
    "押していない項目が残っているなら、いま押す（skill `verify-ui`）。押したら `gh pr edit --body-file` で、" +
    "本文の「押した操作:」にどの画面で何を押してどう変わったかを1行書く。押せなかったものは「確かめていないこと」に理由を書く。"
  );
}
