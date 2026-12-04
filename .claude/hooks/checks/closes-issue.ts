/**
 * issue を閉じるキーワード（`Closes #<番号>` など）が本文に無い `gh pr create` を止める。
 *
 * なぜ要るか: 本文にキーワードが無いと、マージしても issue が閉じない。PR テンプレートに `Closes #` の行はあるが、
 * エージェントは本文を書き直すときに落とす（#37 で落とし、#15 が開いたまま残った）。
 * 直し方が1行で済み、書き漏れの害がはっきりしているので、警告で回数を数えずに最初から止める（#38 で人が了承）。
 *
 * 閉じない PR（調べ物の途中経過など）は `Refs #<番号>` で通す。HTML コメント（テンプレートの説明）の中は数えない。
 * 判定できないとき（本文が読めない・`--fill` で本文をコミットから作る）は素通り。
 */
import { readPrCreate } from "../lib/pr-create.ts";
import type { Check } from "../lib/types.ts";

/** `#12`・`owner/repo#12`・issue の URL。 */
const ISSUE = String.raw`(?:[\w.-]+\/[\w.-]+)?#\d+|https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/issues\/\d+`;

/** GitHub が issue を閉じるキーワード（活用形も）と、閉じずに参照する `Refs`。 */
const LINKED = new RegExp(
  String.raw`\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?|refs?)\b:?\s+(?:${ISSUE})(?![\w/])`,
  "i",
);

/** 本文が issue を閉じるか参照しているか。 */
export function linksIssue(body: string): boolean {
  return LINKED.test(body.replace(/<!--[\s\S]*?-->/g, ""));
}

export const closesIssueCheck: Check = ({ commands, cwd }) => {
  const pr = readPrCreate(commands ?? [], cwd);
  if (pr === undefined || pr.body === undefined || linksIssue(pr.body)) return undefined;
  return (
    "PR 本文に issue を閉じるキーワードが無い。無いとマージしても issue が閉じない。" +
    "本文の「何を直したか」に `Closes #<番号>` を書いて作り直す。issue を閉じない PR なら `Refs #<番号>` を書く。"
  );
};
