/**
 * リポジトリ全体を見る `tsc` の直叩き（`pnpm exec tsc --noEmit` など）を見つける。
 *
 * なぜ要るか: `pnpm typecheck` は重い工程の順番待ち（`scripts/with-lock.sh`）を通るが、`tsc` を直に叩くと
 * 列に並ばず、ほかの worktree の品質ゲートと同時に走る（docs/worktree.md「重い工程の順番待ち」）。
 *
 * いまは警告の段（`checks/index.ts` の WARNINGS）。止めずに文を載せ、回数を残す（#29）。
 *
 * 対象にしないもの:
 *   - ファイルを指定した呼び出し（`tsc --noEmit a.ts`・`tsc @files.txt`）。プロジェクト全体は見ない。
 *   - 型検査しない呼び出し（`--version`・`--help`・`--init`・`--showConfig` など）。
 *   - `--watch`。ロックを持ったまま離さないので、列に並ばせない側（`pnpm dev` と同じ扱い）。
 *   - `scripts/with-lock.sh` を通した呼び出し。もう列に並んでいる。
 */
import { verbOf } from "../lib/shell.ts";
import type { SimpleCommand } from "../lib/shell.ts";
import type { Check } from "../lib/types.ts";

/** 型検査の実行ファイル。`tsc` は typescript-cli（TypeScript 7）、`tsc6` は ESLint 用の 6、`tsgo` は 7 の別名。 */
const COMPILERS = new Set(["tsc", "tsc6", "tsgo"]);
/** 後ろに実行ファイルの名前が続く起動役と、値を取るオプション。 */
const RUNNERS: Readonly<Record<string, readonly string[]>> = {
  pnpm: ["-C", "--dir", "-F", "--filter"],
  npx: ["-p", "--package"],
  pnpx: ["-p", "--package"],
  bunx: ["-p", "--package"],
};
/** 型検査をしない・列に並ばせない呼び出し（TypeScript はオプション名の大文字小文字を区別しない）。 */
const SKIP_FLAGS = new Set([
  "--version",
  "-v",
  "--help",
  "-h",
  "-?",
  "--all",
  "--init",
  "--showconfig",
  "--listfilesonly",
  "--clean",
  "--dry",
  "--watch",
  "-w",
]);
const SOURCE_EXTENSIONS = [".ts", ".tsx", ".mts", ".cts", ".js", ".jsx", ".mjs", ".cjs"];
const LOCK_SCRIPT = "with-lock.sh";

const baseName = (word: string) => word.split("/").pop() ?? word;

/** `tsc` に渡る引数。`tsc` の呼び出しでなければ `undefined`。 */
function compilerArgs(command: SimpleCommand): readonly string[] | undefined {
  const verb = verbOf(command);
  if (verb === undefined) return undefined;
  if (COMPILERS.has(verb)) return command.argv.slice(1);
  const valued = RUNNERS[verb];
  if (valued === undefined) return undefined;
  const argv = command.argv;
  let i = 1;
  let sawExec = false;
  while (i < argv.length) {
    const a = argv[i] ?? "";
    if (valued.includes(a)) i += 2;
    else if (a.startsWith("-")) i += 1;
    else if (verb === "pnpm" && a === "exec" && !sawExec) {
      sawExec = true;
      i += 1;
    } else break;
  }
  const bin = argv[i];
  return bin !== undefined && COMPILERS.has(baseName(bin)) ? argv.slice(i + 1) : undefined;
}

function checksWholeProject(args: readonly string[]): boolean {
  for (const arg of args) {
    if (SKIP_FLAGS.has(arg.toLowerCase())) return false;
    if (arg.startsWith("@")) return false;
    if (!arg.startsWith("-") && SOURCE_EXTENSIONS.some((ext) => arg.endsWith(ext))) return false;
  }
  return true;
}

/** `bash scripts/with-lock.sh …`・`scripts/with-lock.sh …`。中の `sh -c` の本文も同じ入力に並ぶので、入力ごと対象から外す。 */
function viaLock(command: SimpleCommand): boolean {
  return command.argv.slice(0, 2).some((a) => baseName(a) === LOCK_SCRIPT);
}

export const directTscCheck: Check = ({ commands }) => {
  const all = commands ?? [];
  if (all.some(viaLock)) return undefined;
  for (const command of all) {
    const args = compilerArgs(command);
    if (args !== undefined && checksWholeProject(args)) {
      return (
        "`tsc` の直叩きは重い工程の順番待ちを通らず、ほかの worktree の品質ゲートと同時に走る。" +
        "リポジトリ全体の型検査は `pnpm typecheck` を使う（列に並ぶ）。"
      );
    }
  }
  return undefined;
};
