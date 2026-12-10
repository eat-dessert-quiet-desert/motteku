/**
 * ページの外枠（`<html>` から `<main>` まで）。ルートレイアウトが2つある（app/(site)・app/(sheets)）ので、中身をここで1つにする。
 *
 * ルートレイアウトを分けているのは、トップから表のページへの遷移を文書の読み込み直しにするため（#20）。
 * トップにだけ置くアクセス解析のビーコンは、送るときのアドレスバーのパスを読む。同じ文書のまま表のページへ移ると、
 * 共有リンクの値が集計に残る。ビーコンは `after` に渡す（app/(site)/layout.tsx だけ）。
 */
import type { ReactNode } from "react";
import { EnvBadge } from "./EnvBadge.tsx";
import { Toaster } from "./Toaster.tsx";

export function AppShell({
  envName,
  after,
  children,
  document = true,
}: {
  envName: string;
  after?: ReactNode;
  children: ReactNode;
  document?: boolean;
}) {
  const contents = (
    <>
      {envName !== "production" && <EnvBadge name={envName} />}
      <main className="min-h-dvh px-4 pb-24 pt-8">{children}</main>
      <Toaster />
      {after}
    </>
  );
  if (!document) return contents;
  return (
    <html lang="ja">
      <body>{contents}</body>
    </html>
  );
}
