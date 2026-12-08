/**
 * 本番以外で、いまの環境の名前を画面の上端に出す（#19）。手元の画面を本番と取り違えて書き込まないため。
 * 本番かどうかの判定は呼ぶ側（components/AppShell.tsx）が `APP_ENV` で行い、ここは見せ方だけを持つ。押す操作を塞がない。
 */
export function EnvBadge({ name }: { name: string }) {
  return (
    <div
      data-env={name}
      className="pointer-events-none fixed inset-x-0 top-0 z-50 mx-auto w-fit rounded-b-md bg-danger px-3 py-0.5 text-xs font-bold text-on-brand"
    >
      {name}
    </div>
  );
}
