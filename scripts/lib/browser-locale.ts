/**
 * 自動操作のブラウザを、参加者と同じ言語・時刻帯で立てる設定の1箇所。
 * Playwright MCP の設定（scripts/lib/mcp-setup.ts）と、これから足すテストランナー・スクリプトのブラウザがここだけを読む。
 *
 * 日付・時刻の入力欄の中身は DOM ではなくブラウザが描くので、見える書式と幅はブラウザの UI 言語で決まる
 * （既定の Chromium は英語で `mm/dd/yyyy`・12時間制）。3つとも要る:
 *   - 起動引数 `--lang` … macOS の UI 言語。`newContext({ locale })` だけでは描き方が変わらない
 *   - 環境変数 `LANG` / `LC_ALL` … Linux（CI）の UI 言語。Linux では `--lang` が効かない。手元の `LC_ALL` に負けないよう両方
 *   - コンテキストの `locale` / `timezoneId` … `Accept-Language`・`navigator.language`・`Intl` の既定と時刻帯
 *
 * `chromium.launch()` に LOCALE_LAUNCH を渡さない・`newContext()` に LOCALE_CONTEXT を広げない呼び出しは
 * lint が落とす（lib/eslint/restricted-syntax.ts の BROWSER_LOCALE）。
 */

export const LOCALE = "ja-JP";
export const POSIX_LOCALE = "ja_JP.UTF-8";
/** 暦は JST の1つだけ（lib/time.ts と同じ前提）。 */
export const TIMEZONE = "Asia/Tokyo";

/** 起動引数。MCP の設定ファイルの `launchOptions.args` もこれを使う。 */
export const LOCALE_ARGS: readonly string[] = [`--lang=${LOCALE}`];

/** いまの環境変数（Playwright の `env` は文字列だけを取り、渡すと process.env を引き継がないので広げてから上書きする）。 */
const inheritedEnv = (): Record<string, string> =>
  Object.fromEntries(Object.entries(process.env).filter((e): e is [string, string] => e[1] !== undefined));

/** `chromium.launch()` に渡すもの一式。引数と環境変数はセットで渡す（片方だけだと OS のどちらかで英語になる）。 */
export const LOCALE_LAUNCH = {
  args: [...LOCALE_ARGS],
  env: { ...inheritedEnv(), LANG: POSIX_LOCALE, LC_ALL: POSIX_LOCALE },
};

/** `browser.newContext()` に広げるもの。MCP の設定ファイルの `contextOptions` もこれを使う。 */
export const LOCALE_CONTEXT = { locale: LOCALE, timezoneId: TIMEZONE } as const;
