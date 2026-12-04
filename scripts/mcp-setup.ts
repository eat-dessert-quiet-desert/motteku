/**
 * `pnpm mcp:setup [--dry-run]`: 画面の確認に使うブラウザ（Playwright MCP）を headless で立てる設定を手元に入れる。
 *
 * 何をどう入れるかは scripts/lib/mcp-setup.ts。ここはファイルの読み書きと `claude mcp add-json` だけ。
 * 何度流しても同じで、手元にある他の値は残す。効くのは MCP サーバーが次に立ち上がったとき（新しいセッション）から。
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { parseJson } from "../lib/json.ts";
import { cliArgs } from "./lib/args.ts";
import {
  CONFIG_RELATIVE,
  fillMissing,
  type Json,
  MCP_SERVER_NAME,
  registrationOf,
  requiredConfig,
  serverEntry,
} from "./lib/mcp-setup.ts";

const { values } = cliArgs({
  options: { "dry-run": { type: "boolean" } },
  usage: "pnpm mcp:setup [--dry-run]",
});
const dryRun = values["dry-run"] === true;
const tag = dryRun ? "[--dry-run・書かない] " : "";

const home = homedir();
const configPath = join(home, CONFIG_RELATIVE);

/** 無ければ undefined。壊れていれば止める（上書きすると人が入れた値が消える）。 */
function readJson(path: string): unknown {
  if (!existsSync(path)) return undefined;
  const value = parseJson(readFileSync(path, "utf8"));
  if (value === undefined) {
    console.error(`✗ ${path} を JSON として読めない。中身を直してから流し直す（上書きはしない）。`);
    process.exit(1);
  }
  return value;
}

// 1. 設定ファイル（足りないキーだけ足す）。
const { value, added } = fillMissing(readJson(configPath) as Json | undefined, requiredConfig());
if (added.length === 0) console.log(`✅ 設定ファイル: 変更なし（${configPath}）`);
else {
  if (!dryRun) {
    mkdirSync(dirname(configPath), { recursive: true });
    writeFileSync(configPath, `${JSON.stringify(value, null, 2)}\n`);
  }
  console.log(`${tag}✏️  設定ファイルに${dryRun ? "足す" : "足した"}（${configPath}）: ${added.join(" / ")}`);
}

// 2. MCP サーバーの登録（user スコープ）。
const registration = registrationOf(readJson(join(home, ".claude.json")), home);
if (registration.state === "ok") console.log(`✅ MCP サーバー「${MCP_SERVER_NAME}」: 登録済み`);
else if (registration.state === "other") {
  // 人が意図して変えた登録を黙って書き換えない。
  console.log(
    `⚠️  MCP サーバー「${MCP_SERVER_NAME}」は登録済みだが、${configPath} を読んでいないか版が違う（書き換えていない）。\n` +
      `   いまの起動コマンド: ${registration.detail}\n` +
      `   この設定を使うなら、登録を消してから流し直す: claude mcp remove ${MCP_SERVER_NAME} -s user`,
  );
} else {
  if (!dryRun)
    execFileSync("claude", ["mcp", "add-json", MCP_SERVER_NAME, JSON.stringify(serverEntry()), "-s", "user"], {
      stdio: "inherit",
    });
  console.log(`${tag}✏️  MCP サーバー「${MCP_SERVER_NAME}」を user スコープに${dryRun ? "登録する" : "登録した"}`);
}

// 3. プロジェクトの .mcp.json に同名があれば知らせる（user スコープが勝つので効かない設定が残る）。
const projectMcp = join(dirname(import.meta.dirname), ".mcp.json");
if (existsSync(projectMcp) && readFileSync(projectMcp, "utf8").includes(`"${MCP_SERVER_NAME}"`))
  console.log(`⚠️  ${projectMcp} に「${MCP_SERVER_NAME}」がある。user スコープが勝って効かないので消す。`);

if (!dryRun && (added.length > 0 || registration.state === "missing"))
  console.log("\n変えた設定は、MCP サーバーが次に立ち上がったとき（新しいセッション）から効く。");
