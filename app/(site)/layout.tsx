import { env } from "cloudflare:workers";
import type { Metadata, Viewport } from "next";
import { AnalyticsBeacon } from "../../components/AnalyticsBeacon.tsx";
import { AppShell } from "../../components/AppShell.tsx";
import { requestOrigin } from "../../lib/access/request-origin.ts";
import { requestNonce } from "../../lib/csp/request-nonce.ts";
import { SITE_VIEWPORT, screenMetadata, siteMetadata } from "../../lib/copy/site.ts";
import "../globals.css";

/**
 * トップ（検索に載せるページ）のルート。アクセス解析のビーコンを置くのはここだけ。
 * 下に表のページ（パスに共有リンクの値が入るもの）を置かない（tests/share-preview.test.ts）。
 */
export async function generateMetadata(): Promise<Metadata> {
  const origin = await requestOrigin();
  return { ...siteMetadata(origin), ...screenMetadata("create"), alternates: { canonical: origin } };
}

export const viewport: Viewport = SITE_VIEWPORT;

export default async function SiteLayout({ children }: LayoutProps<"/(site)">) {
  const nonce = await requestNonce();
  return (
    <AppShell envName={env.APP_ENV} after={<AnalyticsBeacon token={env.WEB_ANALYTICS_TOKEN} nonce={nonce} />}>
      {children}
    </AppShell>
  );
}
