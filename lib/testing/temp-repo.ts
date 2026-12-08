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
  /** 初期ファイルをコミットし、基準となる origin/main を同じコミットに置く。 */
  commitBaseline(): void;
  /** リポジトリごと消す（`afterAll` で呼ぶ）。 */
  remove(): void;
}

/** テスト専用の名義・環境・打ち切りで git を実行する。 */
export function gitIn(cwd: string, ...args: string[]): string {
  return execFileSync("git", ["-C", cwd, "-c", "user.name=t", "-c", "user.email=t@example.com", ...args], {
    env: childEnv(),
    encoding: "utf8",
    timeout: CHILD_TIMEOUT_MS,
  }).trim();
}

/** 一時ディレクトリの指定の場所に main を持つリポジトリを作る。 */
export function initRepo(dir: string, options: { bare?: boolean } = {}): void {
  mkdirSync(dir, { recursive: true });
  gitIn(dir, "init", "-q", "-b", "main", ...(options.bare ? ["--bare"] : []));
}

/** `main` ブランチだけの空のリポジトリを一時ディレクトリに作る。 */
export function tempRepo(prefix: string): TempRepo {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), prefix)));
  initRepo(dir);
  return {
    dir,
    git: (...args) => gitIn(dir, ...args),
    put(rel, text) {
      mkdirSync(dirname(join(dir, rel)), { recursive: true });
      writeFileSync(join(dir, rel), text);
    },
    commitBaseline() {
      gitIn(dir, "add", ".");
      gitIn(dir, "commit", "-q", "-m", "init");
      gitIn(dir, "update-ref", "refs/remotes/origin/main", "main");
    },
    remove: () => rmSync(dir, { recursive: true, force: true }),
  };
}
