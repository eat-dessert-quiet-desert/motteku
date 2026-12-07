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

export function AppShell({ envName, after, children }: { envName: string; after?: ReactNode; children: ReactNode }) {
  return (
    <html lang="ja">
      <body>
        {envName !== "production" && <EnvBadge name={envName} />}
        <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col gap-8 px-4 pb-24 pt-8">{children}</main>
        <Toaster />
        {after}
      </body>
    </html>
  );
}
