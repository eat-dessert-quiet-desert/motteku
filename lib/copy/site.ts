/**
 * 検索と共有のプレビュー（OGP）に出す、サイトの名前と説明（#20）。トップにも表のページにも同じものを出す。
 *
 * 表のページのプレビューに表題や品目を出さない。LINE などのプレビューとトークの履歴に、個人の集まりの中身が残るため。
 * 表のページが `metadata`・`generateMetadata` を書かないことは tests/share-preview.test.ts が止める。
 */
import type { Metadata, Viewport } from "next";

export const SITE_NAME = "motteku";

export const CREATE_LABEL = "持ち寄り表を作る";

const SCREEN_TITLES = { create: CREATE_LABEL, organize: "幹事用の表", participate: "引き受ける品目" } as const;

export function screenMetadata(screen: keyof typeof SCREEN_TITLES) {
  return { title: SCREEN_TITLES[screen] + " | " + SITE_NAME } satisfies Pick<Metadata, "title">;
}

export const SITE_DESCRIPTION =
  "持ち寄りの集まりで、誰が何をいくつ持っていくかを分け合う表。登録なしで作れて、リンクを配るだけで集まる";

/** 全ページ共通のメタデータ。og:image はメタデータのファイル（app/opengraph-image.png）から vinext が足す。 */
export function siteMetadata(origin: URL): Metadata {
  return {
    metadataBase: origin,
    title: SITE_NAME,
    description: SITE_DESCRIPTION,
    applicationName: SITE_NAME,
    openGraph: {
      type: "website",
      siteName: SITE_NAME,
      title: SITE_NAME,
      description: SITE_DESCRIPTION,
      locale: "ja_JP",
    },
    twitter: { card: "summary_large_image", title: SITE_NAME, description: SITE_DESCRIPTION },
  };
}

/** 全ページ共通の viewport。テーマ色は地の色（app/globals.css の `--color-canvas`）。 */
export const SITE_VIEWPORT = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#f5f5f4",
} satisfies Viewport;
