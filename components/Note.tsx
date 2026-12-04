/**
 * 文字で残す説明はここに寄せる（仕様 ui-parts の UI19・CLAUDE.md「画面の作り方」）。
 * 残してよいのは誤操作防止・アクセシビリティ・セキュリティ・法的な説明だけで、`why` でどれかを型で言わせる。
 * それ以外の説明は、配置・大きさ・色・アイコンで伝える。
 */
import type { ReactNode } from "react";
import { Icon } from "./Icon.tsx";

export type NoteReason = "誤操作防止" | "アクセシビリティ" | "セキュリティ" | "法的";

export function Note({ why, children }: { why: NoteReason; children: ReactNode }) {
  return (
    <p data-why={why} className="flex items-start gap-1.5 text-sm text-muted">
      <Icon name="failed" className="mt-0.5 size-4 shrink-0" />
      <span>{children}</span>
    </p>
  );
}
