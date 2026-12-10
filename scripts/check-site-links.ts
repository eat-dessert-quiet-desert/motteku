/** ローカルビルドの HTML が指す画像を、ブラウザで実際に読み込んで確かめる。 */
import assert from "node:assert/strict";
import type { Page } from "playwright";

export async function checkSiteLinks(page: Page, home: boolean) {
  const canonical = await page
    .locator('head link[rel="canonical"]')
    .evaluateAll((links) => links.map((link) => new URL(link.getAttribute("href") ?? "").href));
  assert.deepEqual(canonical, home ? [new URL("/", page.url()).href] : []);
  const icons: string[] = [];
  for (const rel of ["icon", "apple-touch-icon"]) {
    const link = page.locator('head link[rel~="' + rel + '"]').first();
    assert.ok(await link.count(), rel + " が HTML に無い");
    const href = await link.getAttribute("href");
    assert.ok(href);
    const url = new URL(href, page.url());
    assert.equal(url.origin, new URL(page.url()).origin);
    assert.ok(url.search, rel + " は古い取得失敗が残らないよう、画像の版を URL に含める");
    icons.push(url.href);
    const res = await page.request.get(url.href);
    assert.equal(res.status(), 200, rel + " を取得できない");
    assert.match(res.headers()["content-type"] ?? "", /^image\//);
    assert.equal(res.headers()["x-robots-tag"], undefined);
    const size = await page.evaluate(async (src) => {
      const image = new Image();
      image.src = src;
      await image.decode();
      return { width: image.naturalWidth, height: image.naturalHeight };
    }, url.href);
    assert.ok(size.width === size.height && size.width >= 16, rel + " が正方形の画像になっていない");
  }
  return icons;
}
