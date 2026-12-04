/**
 * 本文が長すぎる `gh pr create` を止める。
 *
 * なぜ要るか: squash のコミット本文は PR 本文なので（docs/github-settings.md）、本文はそのまま `main` の履歴になる。
 * 読むのは後で `git log` を引くエージェントで、マージする人は最後の報告で判断している。
 * テンプレートの節の外に、ファイルごとの変更・設計メモと同じ「決めたこと」・非公開の仕様の番号の表を書き足し、
 * 3,000〜5,000 字に膨らんでいた（#31・#37・#43）。直し方は削るだけなので、警告を挟まず最初から止める（#45）。
 *
 * 数えるのは HTML コメント（テンプレートの説明）を除いた文字（コードポイント）。本文が読めないとき・`--fill` は素通り。
 */
import { readPrCreate, writtenText } from "../lib/pr-create.ts";
import type { Check } from "../lib/types.ts";

export const PR_BODY_MAX_CHARS = 1500;

/** HTML コメントを除いた本文の字数。 */
export function prBodyChars(body: string): number {
  return [...writtenText(body)].length;
}

export const prBodyLengthCheck: Check = ({ commands, cwd }) => {
  const pr = readPrCreate(commands ?? [], cwd);
  if (pr === undefined || pr.body === undefined) return undefined;
  const chars = prBodyChars(pr.body);
  if (chars <= PR_BODY_MAX_CHARS) return undefined;
  return (
    `PR 本文が ${chars} 字ある（上限 ${PR_BODY_MAX_CHARS} 字）。本文は squash で main の履歴になる。` +
    "ファイルごとの変更（差分で分かる）・決めたことや外したこと（設計メモへ）・仕様の番号・確かめた経過を削り、" +
    "テンプレートの節だけを数行ずつで書き直す。"
  );
};
