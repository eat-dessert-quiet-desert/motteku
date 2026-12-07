import type { MetadataRoute } from "next";
import { requestOrigin } from "../lib/access/request-origin.ts";

/**
 * 検索の取得役への案内（#20）。検索に載せるのはトップだけ。
 *
 * 表のページ（`/o/`・`/s/`）は Disallow にしない。robots.txt に従う OGP の取得役（X など）が、配った参加用リンクの
 * プレビューを作れなくなる。表のページは `X-Robots-Tag: noindex`（next.config.ts）で検索から外す。
 */
export default async function robots(): Promise<MetadataRoute.Robots> {
  const origin = await requestOrigin();
  return {
    rules: { userAgent: "*", allow: "/", disallow: "/api/" },
    sitemap: new URL("/sitemap.xml", origin).toString(),
  };
}
