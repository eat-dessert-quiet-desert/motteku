/**
 * 画面の確認に使うブラウザ（Playwright MCP）の設定の中身と、手元の設定への足し方。ファイルを読み書きしない純関数だけ。
 * 入口は scripts/mcp-setup.ts（`pnpm mcp:setup`）。理由と実測は docs/browser.md。
 *
 * 入れるもの:
 *   1. 設定ファイル（`~/.claude/playwright-mcp.json`）… headless の Chromium（headless shell）と言語・時刻帯。
 *      MCP の既定は headed で、窓が開いて人の作業の最前面に出る。**足りないキーだけ足す**（fillMissing）。
 *      目で見たい人が手元で `headless: false` にした値・別のプロジェクトが足した値は書き換えない。
 *   2. MCP サーバーの登録（Claude Code の user スコープ）。無ければ足し、あって形が違えば書き換えずに知らせる。
 *      `.mcp.json` に置かないのは、同名なら user スコープが勝って効かない設定が残るため。
 *      `cd "$HOME"` してから npx を叩くのは、リポジトリの中だと devEngines（`onFail: download`）を踏んで
 *      起動のたびに Node を落としに行くため。Claude Code は作業場所（MCP の roots）を渡すので、cwd が
 *      `$HOME` でもプロファイルは作業場所ごとに分かれる。
 */
import { toJsonArray, toJsonObject } from "../../lib/json.ts";
import { LOCALE_ARGS, LOCALE_CONTEXT } from "./browser-locale.ts";

/** 使う @playwright/mcp の版。上げるときはここだけ。`@latest` にしない（プロファイル名・引数の形が版で変わる）。 */
export const PLAYWRIGHT_MCP_VERSION = "0.0.83";

/** user スコープに登録する名前。フックの matcher・権限（`mcp__playwright__`）と揃える。 */
export const MCP_SERVER_NAME = "playwright";

/** `$HOME` からの設定ファイルの置き場。 */
export const CONFIG_RELATIVE = ".claude/playwright-mcp.json";

export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };

/** このリポジトリの画面の確認に要る設定。 */
export function requiredConfig(): Json {
  return {
    browser: {
      browserName: "chromium",
      launchOptions: {
        channel: "chromium-headless-shell",
        headless: true,
        // MCP の設定ファイルには環境変数を書けない。macOS ならこれで効く（Linux で動かすなら LANG / LC_ALL が要る）。
        args: [...LOCALE_ARGS],
      },
      contextOptions: { ...LOCALE_CONTEXT },
    },
  };
}

function isObject(v: Json | undefined): v is { [key: string]: Json } {
  return typeof v === "object" && v !== null && !(v instanceof Array);
}

/**
 * `existing` に無いものだけを `required` から足す。手元の値は1つも書き換えない。
 * オブジェクトはキーごとに潜り、配列は無い要素だけ後ろに足し、型が違えば手元を残す。
 * `added` は足した場所（`browser.launchOptions.headless` など）。空なら何も変わっていない。
 */
export function fillMissing(existing: Json | undefined, required: Json, path = ""): { value: Json; added: string[] } {
  if (existing === undefined) return { value: required, added: [path] };
  if (isObject(existing) && isObject(required)) {
    const value: { [key: string]: Json } = { ...existing };
    const added: string[] = [];
    for (const [key, want] of Object.entries(required)) {
      const sub = fillMissing(existing[key], want, path === "" ? key : `${path}.${key}`);
      value[key] = sub.value;
      added.push(...sub.added);
    }
    return { value, added };
  }
  if (existing instanceof Array && required instanceof Array) {
    const missing = required.filter((w) => !existing.some((e) => JSON.stringify(e) === JSON.stringify(w)));
    return { value: [...existing, ...missing], added: missing.map((m) => `${path}[${JSON.stringify(m)}]`) };
  }
  return { value: existing, added: [] };
}

/** 起動コマンド（`/bin/sh -c` に渡す1行）。`--image-responses omit` でスクショを会話に入れない（返るのはパスだけ）。 */
export function launchLine(): string {
  return `cd "$HOME" && exec npx @playwright/mcp@${PLAYWRIGHT_MCP_VERSION} --config "$HOME/${CONFIG_RELATIVE}" --image-responses omit`;
}

/** user スコープに登録する MCP サーバー（`claude mcp add-json` に渡す形）。 */
export function serverEntry(): Json {
  return { type: "stdio", command: "/bin/sh", args: ["-c", launchLine()], env: {} };
}

export type Registration =
  | { readonly state: "missing" }
  | { readonly state: "ok" }
  /** 登録はあるが、この設定ファイルを読んでいない・版が違う。書き換えずに知らせる。 */
  | { readonly state: "other"; readonly detail: string };

/** `~/.claude.json` の中身から、user スコープの登録がこの設定と版で起動するかを見る。 */
export function registrationOf(claudeJson: unknown, home: string): Registration {
  const servers = toJsonObject(toJsonObject(claudeJson)["mcpServers"]);
  if (!(MCP_SERVER_NAME in servers)) return { state: "missing" };
  const entry = toJsonObject(servers[MCP_SERVER_NAME]);
  const line = [entry["command"], ...toJsonArray(entry["args"])]
    .filter((v): v is string => typeof v === "string")
    .join(" ");
  const readsConfig = [`$HOME/${CONFIG_RELATIVE}`, `${home}/${CONFIG_RELATIVE}`].some((p) => line.includes(p));
  const pinned = line.includes(`@playwright/mcp@${PLAYWRIGHT_MCP_VERSION} `);
  return readsConfig && pinned ? { state: "ok" } : { state: "other", detail: line };
}
