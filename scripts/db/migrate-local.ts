/**
 * 手元の D1（作業場所の `.cloudflare/state/`）へ、まだ当てていないマイグレーションを全部当てる。`pnpm db:migrate:local`。
 * worktree を作るとき（scripts/worktree/setup.sh）にも流れる。
 *
 * 当てた後に「未適用が残っていない」ことまで確かめ、残っていれば非0で終える。宛先や置き場を取り違えて
 * 何も当たらないまま成功で終わると、dev サーバーが空の DB で立ち上がり、表が無いという例外まで気づけないため。
 */
import { execFileSync } from "node:child_process";
import { LOCAL_D1_ID } from "../../cloudflare.config.ts";
import { REPO_ROOT, sourceFiles } from "../../lib/testing/sources.ts";

const MIGRATIONS_DIR = "migrations";

interface Applied {
  readonly name: string;
  readonly status: string;
}

/** 当てた結果を確かめる。問題があれば理由、無ければ null。 */
export function judge(
  files: readonly string[],
  applied: readonly Applied[],
  pending: readonly unknown[],
): string | null {
  if (files.length === 0) return `${MIGRATIONS_DIR}/ に .sql が1つも無い（置き場を確かめる）`;
  const failed = applied.filter((a) => a.status !== "✅").map((a) => a.name);
  if (failed.length > 0) return `当てられなかった: ${failed.join(", ")}`;
  if (pending.length > 0)
    return `当てた後も未適用が ${pending.length} 件残っている（--dir・--pattern と ${MIGRATIONS_DIR}/ の形を確かめる）`;
  return null;
}

function cf(args: readonly string[]): unknown {
  const out = execFileSync("pnpm", ["-s", "exec", "cf", "d1", "migrations", ...args, LOCAL_D1_ID, "--local"], {
    cwd: REPO_ROOT,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "inherit"],
    timeout: 120_000,
  });
  return JSON.parse(out) as unknown;
}

function main(): void {
  const files = sourceFiles({ roots: [MIGRATIONS_DIR], ext: "sql" });
  const applied = cf(["apply"]) as Applied[];
  const pending = cf(["list"]) as unknown[];
  const problem = judge(files, applied, pending);
  if (problem !== null) {
    console.error(`db:migrate:local: ${problem}`);
    process.exit(1);
  }
  console.error(`db:migrate:local: 手元の D1 は最新（今回当てた ${applied.length} 件・全 ${files.length} 件）`);
}

if (import.meta.main) main();
