/**
 * 見出しはここでしか書かない（仕様 ui-parts の UI19）。アイコンが必須なので、見出しを文字だけで足して説明を増やす形にならない。
 * 素の `<h1>`〜`<h3>` は lint が落とす。
 */
import type { ReactNode } from "react";
import { Icon } from "./Icon.tsx";
import type { IconName } from "./icons.ts";

const LEVELS = {
  1: "text-2xl font-bold",
  2: "text-lg font-bold",
} as const;

export function Heading({
  level,
  icon,
  children,
}: {
  level: keyof typeof LEVELS;
  icon: IconName;
  children: ReactNode;
}) {
  const Tag = level === 1 ? "h1" : "h2";
  return (
    <Tag className={`flex items-center gap-2 text-ink ${LEVELS[level]}`}>
      <Icon name={icon} className={level === 1 ? "size-7 shrink-0 text-brand" : "size-5 shrink-0 text-brand"} />
      <span className="min-w-0 break-words">{children}</span>
    </Tag>
  );
}
