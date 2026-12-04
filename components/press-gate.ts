/**
 * 送信系のボタンを押せない理由を1箇所に集める（仕様 ui-parts の UI7）。いまの理由は「読み込み（hydration）前」だけ。
 *
 * サーバー描画の HTML では、React が関数のアクションの代わりに `action="javascript:throw …"` を置く。
 * hydration 前に押すと何も起きず、エラーも出ない。押せるのに反応しないより、押せないと見せる。
 * 判定は `useSyncExternalStore` のサーバー用スナップショットで書く（effect の setState にしない）。
 * 読み込み前はスピナーを出さない（速い回線で毎回ちらつく）。入力欄は止めない。
 */
"use client";
import { useSyncExternalStore } from "react";

const NO_SUBSCRIBE = () => () => {};

/** サーバー描画では false、ブラウザ側の描画では true。値は変わらないので再描画は起きない。 */
export function useOnClient(): boolean {
  return useSyncExternalStore(
    NO_SUBSCRIBE,
    () => true,
    () => false,
  );
}

export function usePressGate(): { blocked: boolean } {
  return { blocked: !useOnClient() };
}
