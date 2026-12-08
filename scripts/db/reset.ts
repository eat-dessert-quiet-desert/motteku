/**
 * 手元の D1 を見本だけの状態へ戻す。`pnpm db:reset`。
 *
 * 画面を押して試したデータを戻す口（保存まで押させる Stop フック .claude/hooks/stop/browser-unsaved.ts が案内する）。
 * 消すのはこの作業場所の `.cloudflare/state/` の D1 だけで、置き場は頂点から決める（打った場所に依らない）。
 * 本番にも他の worktree にも触らない。消した後は `db:migrate:local` → `db:seed` を流す。
 *
 * dev サーバーは消す前のファイルを開いたままになるので、立てていたら `pnpm dev:stop` で止めてから流し、立て直す。
 */
import { execFileSync } from "node:child_process";
import { rmSync } from "node:fs";
import { REPO_ROOT } from "../../lib/testing/sources.ts";

/** 手元の D1 の置き場（頂点からの相対）。scripts/db/seed.ts の `LOCAL_STATE` の下。 */
export const LOCAL_D1_DIR = ".cloudflare/state/v3/d1";

/** 戻した後に流すスクリプト（順に）。 */
export const AFTER_RESET = ["scripts/db/migrate-local.ts", "scripts/db/seed.ts"] as const;

function main(): void {
  rmSync(`${REPO_ROOT}${LOCAL_D1_DIR}`, { recursive: true, force: true });
  for (const script of AFTER_RESET)
    execFileSync(process.execPath, [script], { cwd: REPO_ROOT, stdio: "inherit", timeout: 300_000 });
  console.error(
    "db:reset: 手元の D1 を見本だけに戻した（dev サーバーを立てたままなら `pnpm dev:stop` で止めて立て直す）",
  );
}

if (import.meta.main) main();
