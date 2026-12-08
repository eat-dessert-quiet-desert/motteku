/**
 * 本番の D1 へ、まだ当てていないマイグレーションを当てる。`pnpm db:migrate:prod`（運営者が流す。手順は docs/deploy.md）。
 *
 * 宛先の id は手元の `.env` の `PRODUCTION_D1_ID` から読む（`cf d1 migrations` は宛先を id でしか受けず、`.env` から拾わない）。
 * 流れ: アカウント ID と D1 の id を確かめる → 未適用を出す → 旧いコードを壊すもの（`BREAKING_MIGRATIONS`）があれば
 * 出し方を見せて止める（`--breaking-ok` で進める） → `cf` の確認に人が答えて当てる → 未適用が残っていないことを確かめる。
 */
import { execFileSync } from "node:child_process";
import { ENVIRONMENTS } from "../../cloudflare.config.ts";
import { BREAKING_MIGRATIONS } from "../../lib/db/migration-ledger.ts";
import { REPO_ROOT } from "../../lib/testing/sources.ts";
import { judgeAccountId } from "../deploy-account.ts";
import { cliArgs } from "../lib/args.ts";

type Ledger = typeof BREAKING_MIGRATIONS;

/** 未適用（`cf d1 migrations list` の `Name`）のうち、台帳に載っているものを出し方つきで返す。 */
export function breakingPending(pending: readonly string[], ledger: Ledger): string[] {
  return pending.flatMap((file) => {
    const entry = ledger[file.replace(/\.sql$/, "")];
    return entry === undefined ? [] : [`${file}（${entry.rollout}: ${entry.why}）`];
  });
}

function cf(args: readonly string[], id: string, interactive: boolean): string {
  return execFileSync("pnpm", ["-s", "exec", "cf", "d1", "migrations", ...args, id], {
    cwd: REPO_ROOT,
    encoding: "utf8",
    // 当てるときは cf の確認（continue?）に人が答えるので、入出力をそのまま渡す。
    stdio: interactive ? "inherit" : ["ignore", "pipe", "inherit"],
  });
}

function pendingOf(id: string): string[] {
  return (JSON.parse(cf(["list"], id, false)) as { Name: string }[]).map((m) => m.Name);
}

function fail(message: string): never {
  console.error(`db:migrate:prod: ${message}`);
  process.exit(1);
}

function main(): void {
  const { values } = cliArgs({
    options: { "breaking-ok": { type: "boolean" } },
    usage: "pnpm db:migrate:prod [--breaking-ok]",
  });
  const account = judgeAccountId(process.env.CLOUDFLARE_ACCOUNT_ID);
  if (account !== null) fail(account);
  let id: string;
  try {
    id = ENVIRONMENTS.production.d1Id();
  } catch (e) {
    fail(e instanceof Error ? e.message : String(e));
  }

  const pending = pendingOf(id);
  if (pending.length === 0) {
    console.error("db:migrate:prod: 本番の D1 は最新（未適用 0 件）");
    return;
  }
  console.error(`db:migrate:prod: 未適用 ${pending.length} 件: ${pending.join(", ")}`);

  const breaking = breakingPending(pending, BREAKING_MIGRATIONS);
  if (breaking.length > 0 && values["breaking-ok"] !== true) {
    fail(
      [
        "旧いコードを壊すものがある（lib/db/migration-ledger.ts）:",
        ...breaking.map((b) => `  - ${b}`),
        `docs/deploy.md の出し方を確かめてから、\`pnpm db:migrate:prod --breaking-ok\` で当てる`,
      ].join("\n"),
    );
  }

  cf(["apply"], id, true);
  const left = pendingOf(id);
  if (left.length > 0) fail(`当てた後も未適用が残っている: ${left.join(", ")}（確認で止めた・当てられなかった）`);
  console.error("db:migrate:prod: 本番の D1 は最新");
}

if (import.meta.main) main();
