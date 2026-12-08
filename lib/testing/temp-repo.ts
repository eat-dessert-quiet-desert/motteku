/**
 * テストが使う一時の git リポジトリ（フックや道具を、このリポジトリ自身の差分に当てずに確かめるため）。
 *
 * コミットの名義は引数で渡す（git の設定を書かない）。env と打ち切りは child-env.ts の決めごとに従う。
 *
 * テスト専用。アプリのコードから import しない。
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { CHILD_TIMEOUT_MS, childEnv } from "./child-env.ts";

export interface TempRepo {
  /** リポジトリの頂点（シンボリックリンクを解いた絶対パス）。 */
  readonly dir: string;
  /** このリポジトリで git を実行し、標準出力を返す。失敗したら例外。 */
  git(...args: string[]): string;
  /** 頂点からの相対パスにファイルを書く（親ディレクトリは作る）。 */
  put(rel: string, text: string): void;
  /** リポジトリごと消す（`afterAll` で呼ぶ）。 */
  remove(): void;
}

/** `main` ブランチだけの空のリポジトリを一時ディレクトリに作る。 */
export function tempRepo(prefix: string): TempRepo {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), prefix)));
  const run = (args: string[]) =>
    execFileSync("git", args, { env: childEnv(), encoding: "utf8", timeout: CHILD_TIMEOUT_MS }).trim();
  run(["init", "-q", "-b", "main", dir]);
  return {
    dir,
    git: (...args) => run(["-C", dir, "-c", "user.name=t", "-c", "user.email=t@example.com", ...args]),
    put(rel, text) {
      mkdirSync(dirname(join(dir, rel)), { recursive: true });
      writeFileSync(join(dir, rel), text);
    },
    remove: () => rmSync(dir, { recursive: true, force: true }),
  };
}
