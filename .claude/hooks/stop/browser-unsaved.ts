/**
 * 手元の画面を Playwright で触ったのに、送る・保存に当たる操作を一度も押し切っていないターンを、1回押し直させる（Stop）。
 *
 * なぜ要るか: 「送るところまで押す」は skill `verify-ui` と PR テンプレートに書いてあるが、文章の規約は
 * 「データを変えたくない」を理由に省かれる。PR を作る瞬間の警告（checks/verify-before-pr.ts）は、PR を作らない
 * 確認（「デバッグして」「撮って見せて」）では何も言わない。
 *
 * 見るのは transcript だけ（画面にもサーバーにも問い合わせない）:
 *   ① このターン（最後の人の発言より後）に Playwright の道具を使った
 *   ② このセッションで手元（localhost）の画面を開いた。本番・プレビューだけなら対象外
 *   ③ このセッションで、保存に当たる語の `browser_click` か Enter を、直後が「キャンセル」でなく押した
 * ①②が真で③が 0 件なら理由を返す。確認の画面を開いて閉じただけの押下を保存に数えないのが要。
 *
 * 見た目だけの確認でも1回は言う。押せない理由を報告に書けば、次のターンは①が偽になって黙る。
 */
import { readFileSync } from "node:fs";
import { parseJson, toJsonArray, toJsonObject } from "../../../lib/json.ts";
import { transcriptTail } from "./browser-left-open.ts";

/**
 * 保存に当たる操作の語（ボタンの文言）。**画面の文言に合わせる。** `SubmitButton` の文言がどれにも当たらなければ
 * tests/agent/browser-unsaved.test.ts が落ちるので、画面を足したらここへ足す。
 * 「配る」「写す」（リンクを渡すだけ）は書き込まないので入れない。
 */
export const SAVE_WORDS = ["作る", "送る", "引き受け", "直す", "追加", "変更", "削除", "保存", "確定"] as const;

/** 直後にこれを押していたら、前の押下は「開いて閉じただけ」。 */
export const CANCEL_WORDS = ["キャンセル", "やめる"] as const;

/** 試したデータを戻す1コマンド（作業場所の手元の D1 だけが戻る。scripts/db/reset.ts）。 */
export const RESET_COMMAND = "pnpm db:reset";

const PLAYWRIGHT = "mcp__playwright__";
const LOCAL_URL = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:|\/|$)/;

type Entry = Record<string, unknown>;

interface ToolUse {
  readonly name: string;
  readonly input: Record<string, unknown>;
}

/** 人の発言（＝ターンの始まり）。道具の結果だけの行・ハーネスが足した行は数えない。 */
export function isPrompt(entry: Entry): boolean {
  if (entry["type"] !== "user" || entry["isMeta"] === true) return false;
  const content = toJsonObject(entry["message"])["content"];
  if (typeof content === "string") return true;
  const parts = toJsonArray(content).map(toJsonObject);
  return parts.some((p) => p["type"] === "text") && parts.every((p) => p["type"] !== "tool_result");
}

/** その行で呼んだ Playwright の道具。道具名で見る（本文に名前を書いただけの行を数えない）。 */
function playwrightUses(entry: Entry): ToolUse[] {
  if (entry["type"] !== "assistant") return [];
  return toJsonArray(toJsonObject(entry["message"])["content"])
    .map(toJsonObject)
    .flatMap((c) => {
      const name = c["name"];
      return c["type"] === "tool_use" && typeof name === "string" && name.startsWith(PLAYWRIGHT)
        ? [{ name: name.slice(PLAYWRIGHT.length), input: toJsonObject(c["input"]) }]
        : [];
    });
}

const parse = (lines: readonly string[]): Entry[] =>
  lines.filter((l) => l.includes(PLAYWRIGHT) || l.includes('"user"')).map((l) => toJsonObject(parseJson(l)));

/** ①: 最後の人の発言より後に Playwright を使ったか。人の発言が1つも無ければ、渡された範囲の全部をこのターンとみなす。 */
export function usedThisTurn(lines: readonly string[]): boolean {
  const entries = parse(lines);
  const last = entries.findLastIndex(isPrompt);
  return entries.slice(last + 1).some((e) => playwrightUses(e).length > 0);
}

/** 押した操作の名前（要素の説明・キー）。 */
function pressName(use: ToolUse): string {
  const text = (key: string) => (typeof use.input[key] === "string" ? use.input[key] : "");
  const enter = use.name === "browser_type" && use.input["submit"] === true ? "Enter" : "";
  return [text("element"), text("target"), text("key"), enter].join(" ");
}

const PRESSES = new Set(["browser_click", "browser_press_key", "browser_type"]);
const isSave = (name: string) => name.includes("Enter") || SAVE_WORDS.some((w) => name.includes(w));
const isCancel = (name: string) => CANCEL_WORDS.some((w) => name.includes(w));

export interface Pressed {
  /** ②: 手元の画面を開いたか。 */
  readonly local: boolean;
  /** ③: 押し切った保存の回数。 */
  readonly saves: number;
  /** 「キャンセル」で閉じた回数。 */
  readonly cancels: number;
}

/** セッション全体の押下を数える。 */
export function pressed(lines: readonly string[]): Pressed {
  const uses = parse(lines).flatMap(playwrightUses);
  const local = uses.some((u) => {
    const url = u.input["url"];
    return u.name === "browser_navigate" && typeof url === "string" && LOCAL_URL.test(url);
  });
  // 文字を打つだけの browser_type は押下でない（間に挟まっても「直後」を崩さない）。
  const names = uses
    .filter((u) => PRESSES.has(u.name) && (u.name !== "browser_type" || u.input["submit"] === true))
    .map(pressName);
  const saves = names.filter((n, i) => isSave(n) && !isCancel(n) && !isCancel(names[i + 1] ?? "")).length;
  return { local, saves, cancels: names.filter(isCancel).length };
}

/** 止める理由。黙るなら undefined。 */
export function unsavedReason({ local, saves, cancels }: Pressed): string | undefined {
  if (!local || saves > 0) return undefined;
  const closed =
    cancels > 0
      ? `確認を「キャンセル」で閉じたのが ${cancels} 回ある。開いて閉じただけでは、書き込みの経路（サーバーの処理・残りの数・別の人からの見え方）は1本も通っていない。`
      : "";
  return (
    `手元の画面を Playwright で触ったが、このセッションでは送る・保存に当たる操作を一度も押し切っていない。${closed}\n\n` +
    "送るところまで押し、開き直しても値が残ることまで見る（項目は PR テンプレートの「画面を変えたとき」、手順は skill `verify-ui`）。" +
    `「データを変えたくない」は省く理由にならない。試したデータは \`${RESET_COMMAND}\` で戻せる（この作業場所の手元の D1 だけが見本に戻る）。\n\n` +
    "押せない事情（書き込む操作が無い画面・データを作れない）があるなら、押さずに、その理由を報告に書けばよい（このメッセージは1回しか出ない）。"
  );
}

/**
 * transcript を読んで判定する。応答のたびに走るので、①は末尾だけで先に見る（使っていないターンでは全体を読まない）。
 * 末尾に人の発言が無い（ターンが末尾より長い）ときは全体で見直す。
 */
export function browserUnsaved(transcriptPath: string): string | undefined {
  const tail = transcriptTail(transcriptPath);
  if (!usedThisTurn(tail)) return undefined;
  const lines = readFileSync(transcriptPath, "utf8").split("\n");
  return usedThisTurn(lines) ? unsavedReason(pressed(lines)) : undefined;
}
