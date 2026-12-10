/** ビルドした Worker に独立したブラウザで参加する。D1 はこの実行専用。 */
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { cloudflare } from "@cloudflare/vite-plugin";
import { chromium, type BrowserContext, type Page } from "playwright";
import { preview } from "vite";
import { NAME_TAKEN } from "../lib/copy/errors.ts";
import { LOCAL_D1_ID } from "../cloudflare.config.ts";
import { startTestDb } from "../lib/testing/d1.ts";
import { checkSiteLinks } from "./check-site-links.ts";
import { cliArgs } from "./lib/args.ts";
import { LOCALE_CONTEXT, LOCALE_LAUNCH } from "./lib/browser-locale.ts";

async function checkScreenMetadata(page: Page, title: string) {
  const response = await page.request.get(page.url());
  assert.match(response.headers()["cache-control"] ?? "", /no-store/);
  const html = await response.text();
  assert.ok(html.includes('id="screen-data"'), "通常の画面は Worker が返したデータで表示する");
  const nonce = /'nonce-([^']+)'/.exec(
    response.headers()["content-security-policy-report-only"] ?? response.headers()["content-security-policy"] ?? "",
  )?.[1];
  assert.ok(nonce && html.includes('nonce="' + nonce + '"'));
  assert.ok(!html.includes("<見本>"), "入力した表題は HTML として展開しない");
  if (title !== "持ち寄り表を作る") {
    assert.equal(response.headers()["x-robots-tag"], "noindex, nofollow");
    assert.ok(!html.includes("cloudflareinsights.com/beacon"));
  }
  const meta = await page.evaluate(
    ({ html, nonce }) => {
      const doc = new DOMParser().parseFromString(html, "text/html");
      return [
        [...doc.querySelectorAll<HTMLScriptElement | HTMLLinkElement>('script, link[rel="modulepreload"]')].every(
          (el) => el.nonce === nonce,
        ),
        doc.title,
        doc.querySelector('meta[property="og:title"]')?.getAttribute("content"),
        doc.querySelector('meta[name="twitter:title"]')?.getAttribute("content"),
      ];
    },
    { html, nonce },
  );
  assert.deepEqual(meta, [true, title + " | motteku", "motteku", "motteku"]);
  return checkSiteLinks(page, title === "持ち寄り表を作る");
}

async function checkMissing(page: Page, origin: string) {
  const missing = "missing-sheet-for-test";
  for (const prefix of ["/o/", "/s/", "/"]) {
    const response = await page.goto(origin + prefix + missing);
    assert.equal(response?.status(), 404);
    await checkSiteLinks(page, false);
    assert.ok(response && !(await response.text()).includes(missing), "404 の HTML に入力したパスが残った");
    assert.equal(await page.locator("html").getAttribute("lang"), "ja");
    assert.equal(await page.title(), await page.getByRole("heading", { level: 1 }).innerText());
    assert.equal(await page.getByRole("link", { name: "持ち寄り表を作る" }).getAttribute("href"), "/");
  }
}

async function checkFlow(origin: string, organizer: BrowserContext, participant: BrowserContext) {
  const o = await organizer.newPage();
  await checkMissing(o, origin);
  await o.getByRole("link", { name: "持ち寄り表を作る" }).click();
  const icons = await checkScreenMetadata(o, "持ち寄り表を作る");
  await o.getByLabel("表題（必須）").fill("検証用の表 <見本>");
  await o.getByRole("textbox", { name: "品目1", exact: true }).fill("紙皿");
  await o.evaluate(() => {
    window.addEventListener(
      "pagehide",
      () => {
        sessionStorage.setItem(
          "before-navigation",
          JSON.stringify({
            notice: document.querySelector('[role="status"]')?.textContent ?? null,
            title: document.querySelector<HTMLInputElement>("#sheet-title")?.value,
          }),
        );
      },
      { once: true },
    );
  });
  await o.getByRole("button", { name: "作る", exact: true }).click();
  await o.getByRole("heading", { name: "検証用の表 <見本>" }).waitFor();
  assert.equal(
    await o.evaluate(() => sessionStorage.getItem("before-navigation")),
    JSON.stringify({ notice: null, title: "検証用の表 <見本>" }),
  );
  await o.getByRole("status").getByText("保存済み", { exact: true }).waitFor();
  await o.getByRole("button", { name: "参加用リンクをコピー" }).click();
  await o.getByText("参加用リンクをコピー済み", { exact: true }).waitFor();
  const link = await o.evaluate(() => navigator.clipboard.readText());
  assert.equal(new URL(link).origin, origin);
  assert.deepEqual(await checkScreenMetadata(o, "幹事用の表"), icons);
  await o.getByRole("heading", { name: "検証用の表 <見本>" }).waitFor();
  const p = await participant.newPage();
  await p.goto(link);
  assert.deepEqual(await checkScreenMetadata(p, "引き受ける品目"), icons);
  const source = await p.request.get(link);
  const organizerToken = new URL(o.url()).pathname.split("/").at(-1);
  assert.ok(organizerToken && !(await source.text()).includes(organizerToken));
  const otherOrigin = await p.request.post(link, {
    headers: { origin: "https://example.com", "x-sheet-form": "1" },
    form: {},
  });
  assert.equal(otherOrigin.status(), 403);
  await p.getByLabel("表示名（必須）").fill("参加の見本");
  await p.getByRole("button", { name: /引き受ける数を増やす/ }).click();
  const [firstAnswer] = await Promise.all([
    p.waitForRequest((request) => request.method() === "POST" && request.url() === link),
    p.getByRole("button", { name: "引き受ける", exact: true }).click(),
  ]);
  await p.getByRole("button", { name: "直す", exact: true }).waitFor();
  await p.getByRole("status").getByText("保存済み", { exact: true }).waitFor();
  await p.reload();
  assert.equal(await p.getByRole("spinbutton").inputValue(), "1");
  assert.equal(await p.getByText("保存済み", { exact: true }).count(), 0);
  const data = firstAnswer.postData();
  assert.ok(data);
  const retry = { data, headers: { origin, "x-sheet-form": "1", "content-type": "application/x-www-form-urlencoded" } };
  // 初回の応答が届かなくても、同じ Cookie の再送だけが前の回答を回復できる。
  assert.deepEqual(await (await p.request.post(link, retry)).json(), { location: new URL(link).pathname });
  const visitor = await organizer.newPage();
  await visitor.goto(link);
  await visitor.getByRole("heading", { name: "すべて引き受け済み" }).waitFor();
  assert.deepEqual(await (await visitor.request.post(link, retry)).json(), {
    state: { ok: false, message: NAME_TAKEN },
  });
  assert.equal(await visitor.getByRole("form").count(), 0);
  await p.getByRole("button", { name: /引き受ける数を減らす/ }).click();
  await Promise.all([
    p.waitForResponse((res) => res.request().method() === "POST"),
    p.getByRole("button", { name: "直す", exact: true }).click(),
  ]);
  await o.reload();
  assert.equal(await o.getByRole("progressbar", { name: "紙皿" }).getAttribute("aria-valuenow"), "0");
  await visitor.reload();
  await visitor.getByLabel("表示名（必須）").waitFor();
  const edit = o.getByRole("button", { name: "品目を編集" });
  await edit.click();
  await o.getByLabel("品目1", { exact: true }).fill("氷");
  await o.getByRole("button", { name: "品目を足す" }).click();
  await o.getByLabel("品目2", { exact: true }).fill("飲み物");
  await o.getByRole("button", { name: "変更を保存" }).click();
  await o.getByRole("progressbar", { name: "氷" }).waitFor();
  await edit.click();
  await o.getByRole("button", { name: "品目2を取り除く" }).click();
  await o.getByRole("button", { name: "品目2の削除を確定" }).click();
  await o.getByRole("button", { name: "変更を保存" }).click();
  await edit.waitFor();
  await visitor.reload();
  assert.equal(await visitor.getByRole("progressbar").count(), 1);
  await visitor.getByRole("progressbar", { name: "氷" }).waitFor();
  return { organizer: o.url(), participant: link, icons };
}

async function run(state: string, vitals: boolean, cpu: boolean) {
  const db = await startTestDb({ id: LOCAL_D1_ID, path: join(state, "v3") });
  await db.dispose();
  const server = await preview({
    mode: "local-build",
    configFile: false,
    envDir: false,
    logLevel: "error",
    plugins: [cloudflare({ persistState: { path: state }, inspectorPort: false })],
    preview: { host: "localhost", port: 0 },
  });
  try {
    const url = server.resolvedUrls?.local[0];
    assert.ok(url, "手元のビルドを起動できない");
    const browser = await chromium.launch(LOCALE_LAUNCH);
    try {
      const viewport = { width: 390, height: 844 };
      const organizer = await browser.newContext({
        ...LOCALE_CONTEXT,
        viewport,
        permissions: ["clipboard-read", "clipboard-write"],
      });
      const participant = await browser.newContext({ ...LOCALE_CONTEXT, viewport });
      if (cpu) {
        const { observeWrites } = await import("./sheet-cpu.ts");
        await observeWrites(organizer);
        await observeWrites(participant);
      }
      const links = await checkFlow(new URL(url).origin, organizer, participant);
      const noScript = await browser.newContext({ ...LOCALE_CONTEXT, javaScriptEnabled: false });
      try {
        const page = await noScript.newPage();
        await page.goto(new URL("/?html=1", url).href);
        assert.deepEqual(await checkSiteLinks(page, true), links.icons);
        await page.goto(links.organizer);
        await page.getByRole("heading", { name: "検証用の表 <見本>" }).waitFor();
        assert.equal(new URL(page.url()).searchParams.get("html"), "1");
        assert.deepEqual(await checkSiteLinks(page, false), links.icons);
      } finally {
        await noScript.close();
      }
      if (cpu) {
        const { measureCpu } = await import("./sheet-cpu.ts");
        await measureCpu(participant, links.organizer, links.participant);
      }
      if (vitals) {
        const { measureSheets } = await import("./sheet-vitals.ts");
        await measureSheets(browser, links.organizer, links.participant);
      }
    } finally {
      await browser.close();
    }
  } finally {
    await server.close();
  }
}

const { values } = cliArgs({
  options: { cpu: { type: "boolean", default: false }, vitals: { type: "boolean", default: false } },
});
const state = await mkdtemp(join(tmpdir(), "motteku-sheet-flow-"));
try {
  await run(state, values.vitals, values.cpu);
} catch (error) {
  console.error(error instanceof Error ? error.message.replace(/\/[os]\/[^\s"'?#)]+/g, "/[表]") : "通しテストに失敗");
  process.exitCode = 1;
} finally {
  await rm(state, { recursive: true, force: true });
}
