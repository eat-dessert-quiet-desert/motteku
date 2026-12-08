/**
 * デプロイ先の Cloudflare アカウントが手元で決まっているかを、`pnpm run deploy` の前に確かめる。
 *
 * アカウントを指定しないと、`cf` は手元のログインで使えるアカウントへデプロイする。ログインを取り違えると、
 * 意図しないアカウントに出る。`CLOUDFLARE_ACCOUNT_ID` を決めておけば、手元のログインでそのアカウントを使えないとき
 * `cf` が認証エラーで止まる。値はアカウントを特定できるので、public なこのリポジトリにはコミットせず、
 * 手元の `.env` に置く（雛形は `.env.example`）。
 *
 * `.env` は package.json の `node --env-file-if-exists=.env` が読む。`cf` も同じ `.env` を自分で読む
 * （`vinext-cloudflare deploy` は `cf` をリポジトリの根で起動する）。
 */

/** Cloudflare のアカウント ID の形（32桁の16進）。 */
const ACCOUNT_ID = /^[0-9a-f]{32}$/;

/** 値を確かめる。問題があれば理由、無ければ null。 */
export function judgeAccountId(value: string | undefined): string | null {
  const v = value?.trim() ?? "";
  if (v === "")
    return "CLOUDFLARE_ACCOUNT_ID が無い。.env.example を写して .env を作り、デプロイ先のアカウント ID を書く";
  if (!ACCOUNT_ID.test(v)) return "CLOUDFLARE_ACCOUNT_ID が32桁の16進でない。ダッシュボードのアカウント ID を写し直す";
  return null;
}

function main(): void {
  const problem =
    judgeAccountId(process.env.CLOUDFLARE_ACCOUNT_ID) ??
    (process.env.TURNSTILE_SITE_KEY?.trim()
      ? null
      : "TURNSTILE_SITE_KEY が無い。本番のウィジェットの公開サイトキーを .env に設定する");
  if (problem !== null) {
    console.error(`deploy: ${problem}`);
    process.exit(1);
  }
}

if (import.meta.main) main();
