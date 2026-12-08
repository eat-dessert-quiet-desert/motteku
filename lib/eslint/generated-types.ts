/**
 * 型情報つきの lint が読む、gitignore 済みの生成物（`pnpm typegen` が作る）。
 *
 * 無いまま eslint を流すと、Workers の束縛（`env.DB` など）と `PageProps` が解決できず、使っている箇所が
 * no-unsafe-* で数十件落ちる。落ちた文からは「型が未生成」と読み取れないので、eslint.config.mjs が
 * 設定を読む時点で何が足りないかを stderr に出す（#83）。
 *
 * 例外にはしない: `pnpm lint`・`pnpm typecheck`・worktree の用意は先に生成するので、ここへ来るのは
 * eslint を直に呼んだときだけ。設定だけを読むテスト（tests/quality-gate-ignores.test.ts）まで止めない。
 */
import { existsSync } from "node:fs";
import { join } from "node:path";

/** リポジトリの頂点からの相対パス。`vinext typegen` が前の2つ、`cf workers types` が最後の1つを作る。 */
export const GENERATED_TYPES = ["next-env.d.ts", ".next/types/routes.d.ts", ".cloudflare/types/index.d.ts"] as const;

export function missingGeneratedTypes(root: string): string[] {
  return GENERATED_TYPES.filter((file) => !existsSync(join(root, file)));
}

/** 足りないときに出す文。揃っていれば空文字。 */
export function missingGeneratedTypesNotice(root: string): string {
  const missing = missingGeneratedTypes(root);
  if (missing.length === 0) return "";
  return [
    `eslint: 型の生成物が無い（${missing.join("・")}）。`,
    "  このまま流すと、Workers の束縛やルートの型を読む箇所が no-unsafe-* で落ちる。",
    "  先に `pnpm typegen` を流す（`pnpm lint`・`pnpm typecheck` は自分で流す）。",
  ].join("\n");
}
