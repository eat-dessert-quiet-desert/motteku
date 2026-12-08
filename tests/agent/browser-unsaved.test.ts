/**
 * 保存まで押させる Stop フック（.claude/hooks/stop/browser-unsaved.ts）の判定。transcript の行を渡して同じプロセスで確かめる。
 * 入口（run.sh → stop.ts）は browser-unsaved.shell.test.ts。
 */
import { describe, expect, it } from "vitest";
import {
  CANCEL_WORDS,
  isPrompt,
  pressed,
  RESET_COMMAND,
  SAVE_WORDS,
  unsavedReason,
  usedThisTurn,
} from "../../.claude/hooks/stop/browser-unsaved.ts";
import { sourceTexts, stripComments } from "../../lib/testing/sources.ts";
import { read } from "./helpers.ts";

const prompt = (text: string) => JSON.stringify({ type: "user", message: { content: text } });
const tool = (name: string, input: Record<string, unknown>) =>
  JSON.stringify({
    type: "assistant",
    message: { content: [{ type: "tool_use", name: `mcp__playwright__${name}`, input }] },
  });
const result = () =>
  JSON.stringify({ type: "user", message: { content: [{ type: "tool_result", tool_use_id: "x", content: "ok" }] } });
const say = (text: string) => JSON.stringify({ type: "assistant", message: { content: [{ type: "text", text }] } });
const click = (element: string) => tool("browser_click", { element, ref: "e1" });
const LOCAL = tool("browser_navigate", { url: "http://localhost:5173/" });

const reason = (lines: readonly string[]) => (usedThisTurn(lines) ? unsavedReason(pressed(lines)) : undefined);

const MUST_BLOCK: readonly (readonly [string, readonly string[]])[] = [
  ["開いて見ただけ", [prompt("デバッグして"), LOCAL, result()]],
  ["確認を開いてキャンセルで閉じた", [prompt("デバッグして"), LOCAL, click("削除"), click("キャンセル")]],
  ["書き込まない操作だけ押した", [prompt("見て"), LOCAL, click("配る"), click("参加用リンクを写す")]],
  ["文字を打っただけ", [prompt("見て"), LOCAL, tool("browser_type", { element: "表題", text: "花見" })]],
  ["127.0.0.1 で開いた", [prompt("見て"), tool("browser_navigate", { url: "http://127.0.0.1:5173/o/abc" })]],
  ["本文に保存の語を書いただけ", [prompt("作る を押して"), LOCAL, say("作る を押しました")]],
];

const MUST_PASS: readonly (readonly [string, readonly string[]])[] = [
  ["送信のボタンを押した", [prompt("デバッグして"), LOCAL, click("作る")]],
  ["確認の確定まで押し切った", [prompt("デバッグして"), LOCAL, click("削除"), click("削除する")]],
  ["Enter で送った", [prompt("見て"), LOCAL, tool("browser_press_key", { key: "Enter" })]],
  [
    "入力の submit で送った",
    [prompt("見て"), LOCAL, tool("browser_type", { element: "表題", text: "x", submit: true })],
  ],
  ["前のターンで保存している", [prompt("押して"), LOCAL, click("作る"), prompt("もう一度見て"), LOCAL]],
  ["このターンでは使っていない", [prompt("見て"), LOCAL, prompt("押せない理由はこう"), say("了解")]],
  ["Playwright を使っていない", [prompt("直して"), say("直した")]],
  [
    "本番・プレビューだけを開いた",
    [prompt("見て"), tool("browser_navigate", { url: "https://pr-1-motteku.example.workers.dev/" }), click("見出し")],
  ],
  [
    "URL の途中に localhost が出るだけ",
    [prompt("見て"), tool("browser_navigate", { url: "https://example.com/?next=http://localhost:1/" })],
  ],
];

describe("保存まで押したかの判定", () => {
  it.each(MUST_BLOCK)("止める: %s", (_, lines) => expect(reason(lines)).toBeTypeOf("string"));
  it.each(MUST_PASS)("黙る: %s", (_, lines) => expect(reason(lines)).toBeUndefined());

  it("キャンセルで閉じた回数を名指しし、戻すコマンドと「理由を書けばよい」を入れる", () => {
    const text = reason([
      prompt("デバッグして"),
      LOCAL,
      click("削除"),
      click("キャンセル"),
      click("削除"),
      click("やめる"),
    ]);
    expect(text).toContain("2 回");
    expect(text).toContain(RESET_COMMAND);
    expect(text).toContain("理由を報告に書けばよい");
  });

  it("キャンセルの後にもう一度押し切れば数える", () => {
    expect(
      pressed([LOCAL, click("削除"), click("キャンセル"), click("削除"), click("削除する")]).saves,
    ).toBeGreaterThan(0);
  });

  it("人の発言は、道具の結果だけの行・ハーネスが足した行と見分ける", () => {
    const entry = (line: string) => JSON.parse(line) as Record<string, unknown>;
    expect(isPrompt(entry(prompt("見て")))).toBe(true);
    expect(isPrompt(entry(result()))).toBe(false);
    expect(isPrompt({ type: "user", isMeta: true, message: { content: "x" } })).toBe(false);
    expect(isPrompt({ type: "user", message: { content: [{ type: "text", text: "見て" }] } })).toBe(true);
  });

  it("壊れた行・人の発言が無い範囲（ターンが末尾より長い）でも読める", () => {
    expect(usedThisTurn(["{broken mcp__playwright__", LOCAL])).toBe(true);
    expect(usedThisTurn(["", say("まだ")])).toBe(false);
  });
});

const HINT = ".claude/hooks/stop/browser-unsaved.ts の SAVE_WORDS に足す";
const isSaveLabel = (label: string) => SAVE_WORDS.some((w) => label.includes(w));

/**
 * `<SubmitButton>` の中の文言。地の文はそのまま1つ、`{…}` の式は中の文字列リテラルを1つずつ
 * （`{joined ? "直す" : "引き受ける"}` は2つ）。文字列を持たない式は式ごと返す。
 */
function submitLabels(source: string): string[] {
  return [...source.matchAll(/<SubmitButton\b[^>]*>([^<]*)<\/SubmitButton>/g)].flatMap((m) => {
    const inner = m[1] ?? "";
    const plain = inner.replace(/\{[^}]*\}/g, "").trim();
    const fromExpressions = [...inner.matchAll(/\{([^}]*)\}/g)].flatMap((e) => {
      const literals = [...(e[1] ?? "").matchAll(/"([^"]*)"|'([^']*)'|`([^`]*)`/g)].map(
        (l) => l[1] ?? l[2] ?? l[3] ?? "",
      );
      return literals.length > 0 ? literals : [e[0]];
    });
    return [...(plain === "" ? [] : [plain]), ...fromExpressions];
  });
}

describe("語と画面・コマンドの対応", () => {
  it("SubmitButton の文言は、出し分けの1つずつが保存に当たる語に当たる（画面を足したら SAVE_WORDS に足す）", () => {
    const labels = sourceTexts({ roots: ["app", "components"] }).flatMap(({ rel, text }) =>
      submitLabels(stripComments(text, rel)).map((label) => ({ rel, label })),
    );
    expect(labels.length).toBeGreaterThan(0);
    expect(
      labels.filter(({ label }) => !isSaveLabel(label)),
      HINT,
    ).toEqual([]);
  });

  it("文言の取り出しは、式の中の文字列を1つずつ見る（片方が当たるだけでは通さない）", () => {
    const both = '<SubmitButton icon="submit">{joined ? "直す" : "引き受ける"}</SubmitButton>';
    expect(submitLabels(both)).toEqual(["直す", "引き受ける"]);
    expect(submitLabels(both).every(isSaveLabel)).toBe(true);
    const half = "<SubmitButton icon=\"submit\">{done ? '閉じる' : `引き受ける`}</SubmitButton>";
    expect(submitLabels(half).filter((l) => !isSaveLabel(l))).toEqual(["閉じる"]);
    expect(submitLabels('<SubmitButton icon="submit" variant="quiet">\n  作る\n</SubmitButton>')).toEqual(["作る"]);
    // 文字列を持たない式は読めないので、式ごと返して落とす（語を確かめられないまま通さない）。
    expect(submitLabels('<SubmitButton icon="submit">{label}</SubmitButton>').every(isSaveLabel)).toBe(false);
  });

  it("保存の語と、閉じる語は重ならない", () => {
    for (const cancel of CANCEL_WORDS)
      expect(SAVE_WORDS.some((w) => cancel.includes(w) || w.includes(cancel))).toBe(false);
  });

  it("戻すコマンドは package.json にあり、手順書にも書いてある", () => {
    const script = RESET_COMMAND.replace(/^pnpm /, "");
    expect(read("package.json")).toContain(`"${script}": "node scripts/db/reset.ts"`);
    expect(read(".claude/skills/verify-ui/SKILL.md")).toContain(RESET_COMMAND);
  });
});
