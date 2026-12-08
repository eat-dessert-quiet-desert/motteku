import type { ReactNode } from "react";

/** 作成と参加は入力しやすい幅、幹事は広い画面でリンクと品目を並べる。 */
export function SheetLayout({ children, overview = false }: { children: ReactNode; overview?: boolean }) {
  return <div className={`sheet-layout${overview ? " sheet-overview" : ""}`}>{children}</div>;
}
