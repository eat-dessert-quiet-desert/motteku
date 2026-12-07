import type { MetadataRoute } from "next";
import { requestOrigin } from "../lib/access/request-origin.ts";

/** 検索に載せるページの一覧（#20）。表のページはリンクを持つ人だけのものなので載せない。 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const origin = await requestOrigin();
  return [{ url: new URL("/", origin).toString() }];
}
