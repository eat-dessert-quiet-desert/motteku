/**
 * 品目1つの埋まり具合。数字（引き受けた数 / 必要数）と横棒で見せ、埋まったら色とアイコンで分かるようにする。
 * 参加者のページでは、自分の数量操作を下段に置き、未送信の間だけ合計を縞模様で描く。
 */
import type { ReactNode } from "react";
import { ActionRow } from "../ActionRow.tsx";
import { Icon } from "../Icon.tsx";

export function ItemProgress({
  name,
  required,
  claimed,
  preview = claimed,
  action,
}: {
  name: string;
  required: number;
  claimed: number;
  preview?: number;
  action?: ReactNode;
}) {
  const editing = preview !== claimed;
  const full = !editing && claimed >= required;
  const ratio = Math.min(preview / required, 1);
  return (
    <div className="flex flex-col gap-2 rounded-xl bg-surface px-4 py-3">
      <div className="flex items-center gap-2">
        <span className="min-w-0 flex-1 break-words text-base font-bold">{name}</span>
        {editing && <Icon name="editing" className="size-5 shrink-0 text-brand" />}
        {full && <Icon name="done" className="size-5 shrink-0 text-ok" />}
        <span className={`shrink-0 text-base font-bold tabular-nums ${full ? "text-ok" : "text-ink"}`}>
          {preview}
          <span className="text-muted"> / {required}</span>
        </span>
      </div>
      <div
        role="progressbar"
        aria-label={name}
        aria-valuemin={0}
        aria-valuemax={required}
        aria-valuenow={preview}
        aria-valuetext={
          editing
            ? `必要数${required}のうち${preview}、未送信（保存済み${claimed}）`
            : `必要数${required}のうち${claimed}`
        }
        className="h-2 overflow-hidden rounded-full bg-canvas"
      >
        <div
          className={`h-full rounded-full ${editing ? "progress-preview" : full ? "bg-ok" : "bg-brand"}`}
          style={{ width: `${ratio * 100}%` }}
        />
      </div>
      {action && (
        <div className="border-t border-line pt-2">
          <ActionRow inline>
            <Icon name="participant" className="size-5 shrink-0 text-muted" />
            {action}
          </ActionRow>
        </div>
      )}
    </div>
  );
}
