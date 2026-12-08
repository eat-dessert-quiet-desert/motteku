/**
 * 操作ボタンの行（仕様 ui-parts の UI1）。主操作は縦に積み、品目に付く操作は右端にまとめる。
 * 手書きの `flex … justify-end gap-…` の行は lint が落とす。
 */
import type { ReactNode } from "react";

export function ActionRow({ children, inline = false }: { children: ReactNode; inline?: boolean }) {
  return (
    <div className={inline ? "flex flex-wrap items-end justify-end gap-2" : "flex flex-col gap-3"}>{children}</div>
  );
}
