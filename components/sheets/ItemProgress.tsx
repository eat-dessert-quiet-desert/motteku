/**
 * 品目1つの埋まり具合。数字（引き受けた数 / 必要数）と横棒で見せ、埋まったら色とアイコンで分かるようにする。
 * 幹事のページと参加者のページで同じ行を使う。参加者のページは、行の右に自分の数を決める操作（`action`）を載せる。
 */
import type { ReactNode } from "react";
import { Icon } from "../Icon.tsx";

export function ItemProgress({
  name,
  required,
  claimed,
  action,
}: {
  name: string;
  required: number;
  claimed: number;
  action?: ReactNode;
}) {
  const full = claimed >= required;
  const ratio = Math.min(claimed / required, 1);
  return (
    <div className="flex flex-col gap-2 rounded-xl bg-surface px-4 py-3">
      <div className="flex items-center gap-2">
        <span className="min-w-0 flex-1 break-words text-base font-bold">{name}</span>
        {full && <Icon name="done" className="size-5 shrink-0 text-ok" />}
        <span className={`shrink-0 text-base font-bold tabular-nums ${full ? "text-ok" : "text-ink"}`}>
          {claimed}
          <span className="text-muted"> / {required}</span>
        </span>
        {action}
      </div>
      <div
        role="progressbar"
        aria-label={name}
        aria-valuemin={0}
        aria-valuemax={required}
        aria-valuenow={claimed}
        className="h-2 overflow-hidden rounded-full bg-canvas"
      >
        <div className={`h-full rounded-full ${full ? "bg-ok" : "bg-brand"}`} style={{ width: `${ratio * 100}%` }} />
      </div>
    </div>
  );
}
