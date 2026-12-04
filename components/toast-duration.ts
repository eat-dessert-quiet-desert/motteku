/**
 * 自動で消えるトースト（成功）を出しておく時間（仕様 ui-parts の UI13）。失敗のトーストは閉じるまで残すので、ここを通らない。
 *
 * 固定の4秒だと「出ていたのに読む前に消えて見逃した」が起きる。気づくまでの時間に、読む量に比例した時間を足す。
 * 成功を「閉じるまで残す」にはしない。保存のたびに出て溜まり、必ず何かを覆う。
 * トーストはポインタが載っている間・中にフォーカスがある間は時計を止める（components/Toaster.tsx）。
 */

/** 気づくまで（押したボタンから視線を移すまで）。 */
export const NOTICE_BASE_MS = 4000;

/** 1文字あたり。日本語の平均の読む速さ（7〜10文字/秒）の半分以下で見る。長すぎる分は × で閉じられる。 */
export const NOTICE_PER_CHAR_MS = 250;

/** 上限。 */
export const NOTICE_MAX_MS = 20000;

export function noticeDurationMs(message: string): number {
  return Math.min(NOTICE_BASE_MS + message.length * NOTICE_PER_CHAR_MS, NOTICE_MAX_MS);
}
