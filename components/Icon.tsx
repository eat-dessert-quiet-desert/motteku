import { ICONS, type IconName } from "./icons.ts";

/** 意味の名前でアイコンを描く。飾りなので読み上げない（意味は隣の文字か、包む部品の `label` が持つ）。 */
export function Icon({ name, className }: { name: IconName; className?: string }) {
  const Svg = ICONS[name];
  return <Svg aria-hidden="true" focusable="false" className={className ?? "size-5 shrink-0"} />;
}
