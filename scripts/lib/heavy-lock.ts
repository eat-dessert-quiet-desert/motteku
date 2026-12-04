/**
 * vitest の実行を、品質ゲートと同じ列（scripts/lib/single-run.sh の `$SINGLE_RUN_HEAVY`）に並ばせる。
 * vitest.config.ts の `plugins` に `heavyLock()` を置いて使う。
 *
 * ## なぜ vitest の中で取るか（`with-lock.sh` で包まない理由）
 *
 * `pnpm test` を包んでも、`pnpm vitest run …` / `pnpm exec vitest` の直叩きは素通りする。しかも引数の綴りでは
 * 重さが分からない（`lib/` のようなほぼ全体の指定もある）。だから **vitest が走らせると決めたファイルの数**で見る。
 * レポーターの `onTestRunStart` はワーカーを起こす前に await されるので、ここで待てば待っている間はマシンを食わない。
 * 1本でも走らせるなら並ぶ（1本でもワーカーが立つ）。0本は並ばない。
 *
 * ## 並ばせないもの
 *
 * watch（起動しっぱなしで、持ったまま離さず他の worktree が全部止まる）・CI（並ぶ相手がいない）・
 * 既にその名前を持っている子（ゲートがロックを持ったまま中で `pnpm test` を呼ぶ・入れ子）。
 *
 * ## 取り方
 *
 * 待ち方・表示・置き去りの始末は single-run.sh の1箇所に保つ。ここは bash を起こして `single_run_lock` を呼び、
 * 持ち主の PID をこの vitest の本体にする（`SINGLE_RUN_OWNER_PID`）。外すのは vitest が閉じたときと、途中で
 * 止められたときの `exit`。`kill -9` で外し損ねても、持ち主がいなければ次に待つ側が片づける。
 */
import { spawn } from "node:child_process";
import { readFileSync, rmSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { Plugin } from "vite";

/** 1回の実行にレポーターを1つだけ足すための目印（heavyLock の中のコメント）。 */
const ADDED = Symbol.for("motteku.heavy-lock");

const SINGLE_RUN = fileURLToPath(new URL("./single-run.sh", import.meta.url));

/** single-run.sh が決めている名前（書き写すと列が2本に割れる）。 */
export const HEAVY_NAME = /^SINGLE_RUN_HEAVY=(.+)$/m.exec(readFileSync(SINGLE_RUN, "utf8"))?.[1] ?? "";

export interface HeavyRun {
  env: Record<string, string | undefined>;
  watch: boolean;
  files: number;
}

/** この実行を列に並ばせるか。 */
export function needsHeavyLock({ env, watch, files }: HeavyRun): boolean {
  if (env["CI"]) return false;
  if (watch) return false;
  if (files === 0) return false;
  return !` ${env["SINGLE_RUN_HELD"] ?? ""} `.includes(` ${HEAVY_NAME} `);
}

/**
 * ロックを取れるまで待ち、取れたら外す関数を返す。待っている間の「順番待ち …」は標準エラーへ出る。
 * `env` と `ownerPid` はテストが TMPDIR と持ち主を差し替える口。
 */
export function acquireHeavyLock({
  env = process.env,
  ownerPid = process.pid,
}: { env?: NodeJS.ProcessEnv; ownerPid?: number } = {}): Promise<() => void> {
  return new Promise((resolve, reject) => {
    const child = spawn(
      "bash",
      [
        "-c",
        '. "$1" && single_run_lock "$SINGLE_RUN_HEAVY" >&2 && printf %s "$SINGLE_RUN_LOCK"',
        "heavy-lock",
        SINGLE_RUN,
      ],
      { env: { ...env, SINGLE_RUN_OWNER_PID: String(ownerPid) }, stdio: ["ignore", "pipe", "inherit"] },
    );
    let lock = "";
    child.stdout.on("data", (chunk: Buffer) => (lock += chunk.toString()));
    child.on("error", reject);
    child.on("close", (code) => {
      if (code !== 0 || !lock) {
        reject(new Error(`重い工程のロックを取れなかった（終了コード ${String(code)}）`));
        return;
      }
      let released = false;
      resolve(() => {
        if (released) return;
        released = true;
        // 自分が持ち主のときだけ外す（置き去りとして片づけられた後に、次の持ち主のロックを消さない）。
        try {
          if (readFileSync(`${lock}/owner`, "utf8").split(" ")[0] === String(ownerPid)) {
            rmSync(lock, { recursive: true, force: true });
          }
        } catch {
          // もう無い＝外れている。
        }
      });
    });
  });
}

/**
 * vitest.config の `plugins` に置くプラグイン。
 *
 * レポーターを設定の `reporters` ではなく `configureVitest` で足すのは、`--reporter=dot` のように CLI で
 * レポーターを指定すると設定の `reporters` が丸ごと差し替わる（＝その実行だけ素通りになる）ため。
 */
export function heavyLock(): Plugin {
  return {
    name: "motteku:heavy-lock",
    configureVitest({ vitest }) {
      // プロジェクトごとに呼ばれ、設定ファイルもプロジェクトごとに読み直される（＝このプラグインが複数できる）。
      // 目印はクロージャではなく vitest 本体に付ける。2つ入ると、1つ目が取ったロックを2つ目が
      // 「生きている先行」として待ち、自分自身を待って固まる。
      const marked = vitest as unknown as Record<symbol, boolean>;
      if (marked[ADDED]) return;
      marked[ADDED] = true;
      let release: (() => void) | undefined;
      let heldBefore: string | undefined;
      const releaseOnce = () => {
        if (!release) return;
        release();
        release = undefined;
        // 戻さないと、同じプロセスの次の実行が「入れ子」と判定されて素通りする。
        if (heldBefore === undefined) delete process.env["SINGLE_RUN_HELD"];
        else process.env["SINGLE_RUN_HELD"] = heldBefore;
      };
      // 外すのは onTestRunEnd ではなく close（その後もプールの後片づけが続き、そこで外すと次の実行と重なる）。
      vitest.onClose(releaseOnce);
      process.once("exit", releaseOnce);
      vitest.config.reporters.push({
        async onTestRunStart(specifications) {
          const run = { env: process.env, watch: Boolean(vitest.config.watch), files: specifications.length };
          if (release || !needsHeavyLock(run)) return;
          release = await acquireHeavyLock();
          // 子孫（テストが起こす `pnpm test` など）に「持っている」と伝える（入れ子）。
          heldBefore = process.env["SINGLE_RUN_HELD"];
          process.env["SINGLE_RUN_HELD"] = `${heldBefore ?? ""} ${HEAVY_NAME}`.trim();
        },
      });
    },
  };
}
