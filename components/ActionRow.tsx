/**
 * 操作ボタンの行（仕様 ui-parts の UI1）。スマホが主なので、ボタンは縦に積んで幅いっぱいにする（親指で押しやすい）。
 * 手書きの `flex … justify-end gap-…` の行は lint が落とす。
 */
import type { ReactNode } from "react";

export function ActionRow({ children }: { children: ReactNode }) {
  return <div className="flex flex-col gap-3">{children}</div>;
}
