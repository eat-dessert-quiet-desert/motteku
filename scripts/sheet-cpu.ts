/** このプレビューの workerd だけを測る。D1 の模擬実行も同じプロセスに含まれる。 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { basename } from "node:path";
import type { BrowserContext } from "playwright";
import { CHILD_TIMEOUT_MS, childEnv } from "../lib/testing/child-env.ts";

function command(name: string, args: string[]) {
  return execFileSync(name, args, { encoding: "utf8", env: childEnv(), timeout: CHILD_TIMEOUT_MS }).trim();
}

function cpuClock() {
  const children = command("ps", ["-Ao", "pid=,ppid=,comm="])
    .split("\n")
    .map((line) => line.trim().match(/^(\d+)\s+(\d+)\s+(.+)$/))
    .filter((row) => row && Number(row[2]) === process.pid && basename(row[3] ?? "") === "workerd");
  const pid = children[0]?.[1];
  if (!pid || children.length !== 1) throw new Error("プレビューの workerd を特定できません");
  if (process.platform === "linux") {
    const ticks = Number(command("getconf", ["CLK_TCK"]));
    return () => {
      // /proc/pid/stat の comm は括弧で囲まれる。残りの先頭が第3列で、utime と stime は第14・15列。
      const fields = readFileSync(`/proc/${pid}/stat`, "utf8").split(") ")[1]?.split(" ") ?? [];
      return ((Number(fields[11]) + Number(fields[12])) * 1000) / ticks;
    };
  }
  if (process.platform !== "darwin") throw new Error("CPU 計測の対応 OS は macOS と Linux");
  return () =>
    command("ps", ["-p", pid, "-o", "time="])
      .split(":")
      .reduce((n, part) => n * 60 + Number(part), 0) * 1000;
}

/** POST の応答を保留して計測を終えてからブラウザに渡し、遷移後の GET は含めない。 */
export async function observeWrites(context: BrowserContext) {
  const cpu = cpuClock();
  await context.route("**/*", async (route) => {
    const request = route.request();
    if (request.method() !== "POST" || request.headers()["x-sheet-form"] !== "1") return route.continue();
    const path = new URL(request.url()).pathname;
    const label = path === "/" ? "作成" : path.startsWith("/o/") ? "編集" : "回答";
    const start = cpu();
    const response = await route.fetch({ maxRedirects: 0 });
    const delta = cpu() - start;
    console.log(`${label} POST（単発・遷移前）CPU 増分 ${delta.toFixed(0)} ms`);
    await route.fulfill({ response });
    await response.dispose();
  });
}

export async function measureCpu(context: BrowserContext, organizer: string, participant: string) {
  const cpu = cpuClock();
  const count = 60;
  for (const [label, path] of [
    ["作成", "/"],
    ["幹事", organizer],
    ["参加済み", participant],
  ] as const) {
    const url = new URL(path, organizer);
    const cookie = (await context.cookies(url.href)).map((c) => c.name + "=" + c.value).join("; ");
    const get = async (legacy: boolean, warmup = false) => {
      const target = new URL(url);
      if (legacy) target.searchParams.set("html", "1");
      const response = await fetch(target, { headers: { cookie } });
      if (!response.ok) throw new Error(label + "画面を取得できません");
      if (warmup) {
        const html = await response.text();
        if (html.includes('id="screen-data"') === legacy) throw new Error("比較する表示経路が一致しません");
      } else await response.arrayBuffer();
    };
    await get(true, true);
    await get(false, true);
    for (let round = 0; round < 3; round++) {
      for (const legacy of round % 2 ? [false, true] : [true, false]) {
        const start = cpu();
        for (let i = 0; i < count; i++) await get(legacy);
        const ms = (cpu() - start) / count;
        console.log(`${label} ${legacy ? "従来" : "変更後"} ${round + 1}組目（${count}回平均）CPU ${ms.toFixed(2)} ms`);
      }
    }
  }
}
