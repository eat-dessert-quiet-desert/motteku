import { env } from "cloudflare:workers";
import type { Metadata, Viewport } from "next";
import { AppShell } from "../../components/AppShell.tsx";
import { requestOrigin } from "../../lib/access/request-origin.ts";
import { SITE_VIEWPORT, siteMetadata } from "../../lib/copy/site.ts";
import "../globals.css";

/** 表のページ（幹事用・参加用）のルート。アクセス解析のビーコンを載せない（components/AppShell.tsx）。 */
export async function generateMetadata(): Promise<Metadata> {
  return siteMetadata(await requestOrigin());
}

export const viewport: Viewport = SITE_VIEWPORT;

export default function SheetsLayout({ children }: LayoutProps<"/(sheets)">) {
  return <AppShell envName={env.APP_ENV}>{children}</AppShell>;
}
