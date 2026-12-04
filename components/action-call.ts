/**
 * Server Action の呼び出しを受け、**届かなかった送信を結果に変える**（仕様 ui-parts の UI6）。
 *
 * React 19 のフォームアクションが reject すると、その例外は描画中に投げ直されてエラー境界へ抜ける。
 * 通信断・サーバー落ちで、書いた内容ごとフォームが消え、送信が失敗したとも読めなくなる。
 * ここを通すと `ok: false` の結果になり、トースト・入力の書き戻し・再送信がサーバーが断ったときと同じ経路に乗る。
 *
 * `redirect()` / `notFound()` は例外で伝える合図なので、判定を `unstable_rethrow` に任せて投げ直す
 * （丸めると保存後の遷移が黙って死ぬ）。
 *
 * 仕様の雛形にあるメンテナンス中の判定は持たない（メンテナンスの仕組みが無い）。
 * フォームの送信は `Form` が内側で通すので、呼び出し側で書くのは Server Action を直に呼ぶときだけ。
 */
import { unstable_isUnrecognizedActionError, unstable_rethrow } from "next/navigation";
import type { FailureState } from "../lib/access/action-state.ts";
import { RELOAD_REQUIRED, SUBMIT_FAILED } from "../lib/copy/errors.ts";

export async function callAction<T extends { ok: boolean }>(run: () => Promise<T>): Promise<T | FailureState> {
  try {
    return await run();
  } catch (e) {
    return { ok: false, message: submitFailureMessage(e) };
  }
}

/** 届かなかった送信を、画面に出す1文へ落とす。合図はここで投げ直す。 */
export function submitFailureMessage(e: unknown): string {
  unstable_rethrow(e);
  console.error("[action] 送信が届きませんでした:", e);
  return unstable_isUnrecognizedActionError(e) ? RELOAD_REQUIRED : SUBMIT_FAILED;
}
