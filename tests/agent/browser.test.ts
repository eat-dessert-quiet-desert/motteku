/**
 * 画面の確認のブラウザ（仕様 playwright）の純粋な部分: MCP の設定・ブラウザの照合・閉じ忘れの判定・本番の判定・
 * 設定と指示書の形。プロセスを起こして確かめるものは browser.shell.test.ts。
 */
import { describe, expect, it } from "vitest";
import { browserLeftOpen, lastPlaywrightUse } from "../../.claude/hooks/stop/browser-left-open.ts";
import { isProdHost, prodHostsIn, WORKER_NAME } from "../../.claude/hooks/checks/prod-browser.ts";
import cloudflareConfig from "../../cloudflare.config.ts";
import { LOCALE_ARGS, LOCALE_CONTEXT } from "../../scripts/lib/browser-locale.ts";
import {
  elapsedMinutes,
  isDescendant,
  isMcpBrowser,
  isMcpServer,
  ownerClaude,
  parsePs,
  type Proc,
  profileOf,
  workspaceHash,
} from "../../scripts/lib/mcp-browser.ts";
import {
  fillMissing,
  type Json,
  launchLine,
  PLAYWRIGHT_MCP_VERSION,
  registrationOf,
  requiredConfig,
} from "../../scripts/lib/mcp-setup.ts";
import { read, settings } from "./helpers.ts";

/** 実際に付くプロファイル（headless shell）と、チャンネルが違う古い名前。 */
const PROFILE = "/opt/cache/ms-playwright-mcp/mcp-chromium-headless-shell-deadbee";
const OLD_PROFILE = "/opt/cache/ms-playwright-mcp/mcp-chrome-deadbee";
const browserArgs = (profile: string) =>
  `/opt/cache/ms-playwright/chromium_headless_shell-1247/chrome-mac/headless_shell --headless --user-data-dir=${profile} --remote-debugging-pipe about:blank`;

describe("MCP の設定（pnpm mcp:setup）", () => {
  const required = requiredConfig();

  it("headless・headless shell・言語と時刻帯を入れる", () => {
    expect(required).toEqual({
      browser: {
        browserName: "chromium",
        launchOptions: { channel: "chromium-headless-shell", headless: true, args: [...LOCALE_ARGS] },
        contextOptions: { ...LOCALE_CONTEXT },
      },
    });
  });

  it("空から入れるとまるごと入り、2回目は何も足さない", () => {
    const first = fillMissing(undefined, required);
    expect(first.value).toEqual(required);
    expect(fillMissing(first.value, required).added).toEqual([]);
  });

  it("手元で変えた値と、他の値を残す", () => {
    const mine: Json = {
      browser: {
        launchOptions: { headless: false, args: ["--lang=ja-JP", "--foo"] },
        initPage: ["/x.cjs"],
      },
    };
    const { value, added } = fillMissing(mine, required);
    expect(value).toEqual({
      browser: {
        launchOptions: { headless: false, args: ["--lang=ja-JP", "--foo"], channel: "chromium-headless-shell" },
        initPage: ["/x.cjs"],
        browserName: "chromium",
        contextOptions: { ...LOCALE_CONTEXT },
      },
    });
    expect(added).toEqual(["browser.browserName", "browser.launchOptions.channel", "browser.contextOptions"]);
  });

  it("型が違う値は壊さない", () => {
    expect(fillMissing({ browser: "x" }, required)).toEqual({ value: { browser: "x" }, added: [] });
  });

  it("起動コマンドは版を固定し、設定ファイルを読み、画像を会話に入れない", () => {
    expect(PLAYWRIGHT_MCP_VERSION).toMatch(/^\d+\.\d+\.\d+$/);
    expect(launchLine()).toBe(
      `cd "$HOME" && exec npx @playwright/mcp@${PLAYWRIGHT_MCP_VERSION} --config "$HOME/.claude/playwright-mcp.json" --image-responses omit`,
    );
  });

  it("登録の判定（無い・読んでいる・別の形）", () => {
    const withArgs = (line: string) => ({ mcpServers: { playwright: { command: "/bin/sh", args: ["-c", line] } } });
    expect(registrationOf({}, "/h")).toEqual({ state: "missing" });
    expect(registrationOf(undefined, "/h")).toEqual({ state: "missing" });
    expect(registrationOf(withArgs(launchLine()), "/h")).toEqual({ state: "ok" });
    expect(
      registrationOf(withArgs(launchLine().replace('"$HOME/.claude', '"/h/.claude').replace('"$HOME', "")), "/h"),
    ).toEqual({ state: "ok" });
    expect(registrationOf(withArgs("npx @playwright/mcp@latest"), "/h").state).toBe("other");
    expect(registrationOf(withArgs(launchLine().replace(PLAYWRIGHT_MCP_VERSION, "0.0.1")), "/h").state).toBe("other");
  });
});

describe("ブラウザの照合（見張りと掃除口が共有）", () => {
  it("実際に付く名前と、チャンネルが違う名前の両方に当たる", () => {
    expect(isMcpBrowser(browserArgs(PROFILE))).toBe(true);
    expect(isMcpBrowser(browserArgs(OLD_PROFILE))).toBe(true);
    expect(isMcpBrowser(browserArgs(PROFILE), "deadbee")).toBe(true);
    expect(isMcpBrowser(browserArgs(OLD_PROFILE), "deadbee")).toBe(true);
    expect(profileOf(browserArgs(PROFILE))).toBe("mcp-chromium-headless-shell-deadbee");
  });

  it("別の作業場所・レンダラ・MCP 以外のブラウザには当たらない", () => {
    expect(isMcpBrowser(browserArgs(PROFILE), "abc1234")).toBe(false);
    expect(isMcpBrowser(`${browserArgs(PROFILE)} --type=renderer`)).toBe(false);
    expect(isMcpBrowser("/Applications/Google Chrome --user-data-dir=/opt/Library/Application Support/Chrome")).toBe(
      false,
    );
    expect(isMcpBrowser(browserArgs(`${PROFILE}0`), "deadbee")).toBe(false);
  });

  it("MCP サーバーを見分ける", () => {
    expect(isMcpServer("npm exec @playwright/mcp@0.0.83 --config /h/.claude/playwright-mcp.json")).toBe(true);
    expect(isMcpServer("node /h/.npm/_npx/x/node_modules/.bin/playwright-mcp --config /h/c.json")).toBe(true);
    expect(isMcpServer(browserArgs(PROFILE))).toBe(false);
  });

  it("作業場所の hash は sha256 の先頭7桁", () => {
    // printf '%s' /opt/repo | shasum -a 256 | cut -c1-7
    expect(workspaceHash("/opt/repo")).toMatch(/^[0-9a-f]{7}$/);
    expect(workspaceHash("/a")).not.toBe(workspaceHash("/b"));
  });

  it("ps の etime と行を読む（comm も args も空白を含む）", () => {
    expect(elapsedMinutes("05:09")).toBe(5);
    expect(elapsedMinutes("02:05:09")).toBe(125);
    expect(elapsedMinutes("01-00:29:41")).toBe(1469);
    expect(elapsedMinutes("?")).toBe(0);
    const table = parsePs(
      "  10     1 01-00:00:00 /Applications/Code Helper (Plugin)\n  20    10    30:00 /x/native-binary/claude\n",
      "  10     1 01-00:00:00 /Applications/Code Helper (Plugin) --type=utility\n  20    10    30:00 /x/native-binary/claude --foo\n",
    );
    expect(table).toEqual([
      {
        pid: 10,
        ppid: 1,
        minutes: 1440,
        comm: "/Applications/Code Helper (Plugin)",
        args: "/Applications/Code Helper (Plugin) --type=utility",
      },
      { pid: 20, ppid: 10, minutes: 30, comm: "/x/native-binary/claude", args: "/x/native-binary/claude --foo" },
    ]);
  });
});

/** エディタ拡張の形: 拡張ホスト（10）の下に claude が2つ（20 と 30）。 */
const proc = (pid: number, ppid: number, comm: string, args = comm, minutes = 60): Proc => ({
  pid,
  ppid,
  minutes,
  comm,
  args,
});
const TABLE: Proc[] = [
  proc(10, 1, "/Applications/Code Helper (Plugin)"),
  proc(20, 10, "/x/native-binary/claude"),
  proc(21, 20, "npm", "npm exec @playwright/mcp@0.0.83"),
  proc(22, 21, "node", "node /n/playwright-mcp"),
  proc(23, 22, "headless_shell", browserArgs(PROFILE)),
  proc(24, 23, "headless_shell", `${browserArgs(PROFILE)} --type=renderer`),
  proc(25, 20, "/bin/sh"),
  proc(26, 25, "node", "node .claude/hooks/stop.ts"),
  proc(30, 10, "/x/native-binary/claude"),
  proc(31, 30, "node", "node /n/playwright-mcp"),
  proc(32, 31, "headless_shell", browserArgs(OLD_PROFILE.replace("deadbee", "abc1234"))),
];

describe("自分の claude と子孫", () => {
  it("いちばん近い claude を境界にする（拡張ホストは共有）", () => {
    expect(ownerClaude(TABLE, 26)).toBe(20);
    expect(ownerClaude(TABLE, 32)).toBe(30);
    expect(ownerClaude(TABLE, 10)).toBeUndefined();
    expect(isDescendant(TABLE, 23, 20)).toBe(true);
    expect(isDescendant(TABLE, 32, 20)).toBe(false);
  });
});

describe("閉じ忘れの判定", () => {
  const NOW = Date.parse("2026-12-04T10:00:00Z");
  const base = { table: TABLE, owner: 20, now: NOW, idleMinutes: 15 };

  it("自分のブラウザが開いていて、最後に使ってからしきい値を過ぎていれば止める（レンダラは数えない）", () => {
    expect(browserLeftOpen({ ...base, lastUse: NOW - 20 * 60_000 })).toMatch(/1 個開いたまま[\s\S]*browser_close/);
    expect(browserLeftOpen({ ...base, lastUse: undefined })).toMatch(/browser_close/);
  });

  it("直近に使っていれば黙る", () => {
    expect(browserLeftOpen({ ...base, lastUse: NOW - 5 * 60_000 })).toBeUndefined();
  });

  it("他のセッションのブラウザだけなら黙る", () => {
    expect(browserLeftOpen({ ...base, owner: 30 + 1000, lastUse: undefined })).toBeUndefined();
    expect(browserLeftOpen({ ...base, table: TABLE.filter((p) => p.pid !== 23), lastUse: undefined })).toBeUndefined();
  });

  it("最後に使った時刻は tool_use の道具名で見る（本文に書いただけ・壊れた行は数えない）", () => {
    const use = (ts: string, name: string) =>
      JSON.stringify({
        type: "assistant",
        timestamp: ts,
        message: { content: [{ type: "tool_use", name, input: {} }] },
      });
    const text = (ts: string) =>
      JSON.stringify({
        type: "assistant",
        timestamp: ts,
        message: { content: [{ type: "text", text: "mcp__playwright__browser_close" }] },
      });
    expect(
      lastPlaywrightUse([
        use("2026-12-04T09:00:00Z", "mcp__playwright__browser_navigate"),
        use("2026-12-04T09:10:00Z", "Bash"),
        text("2026-12-04T09:20:00Z"),
        '{"type":"assist',
        "",
      ]),
    ).toBe(Date.parse("2026-12-04T09:00:00Z"));
    expect(lastPlaywrightUse([text("2026-12-04T09:20:00Z")])).toBeUndefined();
  });
});

describe("本番の判定", () => {
  it("Worker の名前は cloudflare.config.ts と同じ", () => {
    // 設定は mode で環境を選ぶ関数。本番の評価は .env の値を要るので、手元の評価で名前を見る（名前は環境で変えない）。
    expect(JSON.stringify(cloudflareConfig({ mode: undefined, isPreview: false }))).toContain(
      `"name":"${WORKER_NAME}"`,
    );
  });

  it("本番の形だけに当たり、プレビュー・手元・別の Worker は通す", () => {
    expect(isProdHost("motteku.example.workers.dev")).toBe(true);
    expect(isProdHost("MOTTEKU.Example.workers.dev")).toBe(true);
    expect(isProdHost("pr-12-motteku.example.workers.dev")).toBe(false);
    expect(isProdHost("0f1e2d3c-motteku.example.workers.dev")).toBe(false);
    expect(isProdHost("localhost")).toBe(false);
    expect(isProdHost("motteku-dev.example.workers.dev")).toBe(false);
    expect(isProdHost("motteku.example.workers.dev.evil.test")).toBe(false);
  });

  it("引数の入れ子からホストを拾う", () => {
    expect(
      prodHostsIn({
        function: "() => { location.href = 'https://motteku.example.workers.dev/l/abc' }",
        nested: [{ url: "http://localhost:5173" }],
      }),
    ).toEqual(["motteku.example.workers.dev"]);
    expect(prodHostsIn({ url: "https://pr-1-motteku.example.workers.dev/" })).toEqual([]);
  });
});

describe("設定と指示書", () => {
  const s = settings() as ReturnType<typeof settings> & { enabledPlugins?: Record<string, boolean> };

  it("browser_close は確認なしで通し、スナップショットと画像の Read は塞ぐ", () => {
    expect(s.permissions.allow).toContain("mcp__playwright__browser_close");
    expect(s.permissions.deny).toEqual(
      expect.arrayContaining(["Read(/screenshots/**)", "Read(/**/.playwright-mcp/**)"]),
    );
  });

  it("プラグイン版の Playwright を切る", () => {
    expect(s.enabledPlugins?.["playwright@claude-plugins-official"]).toBe(false);
  });

  it("PreToolUse は Playwright の道具でも流れ、Stop は stop.ts を流す", () => {
    const pre = s.hooks["PreToolUse"]?.find((h) => h.hooks.some((x) => x.command.includes("pre-tool-use.ts")));
    expect(pre && new RegExp(`^(${pre.matcher})$`).test("mcp__playwright__browser_navigate")).toBe(true);
    expect(s.hooks["Stop"]?.flatMap((h) => h.hooks.map((x) => x.command)).some((c) => c.includes("stop.ts"))).toBe(
      true,
    );
  });

  it("画像と MCP の出力の置き場は gitignore", () => {
    expect(read(".gitignore")).toMatch(/^\/screenshots\/$/m);
    expect(read(".gitignore")).toMatch(/^\.playwright-mcp\/$/m);
  });

  it("毎ターン読まれる指示書に、手順書・閉じ方・掃除口・画像をコミットしないが書いてある", () => {
    const claudeMd = read("CLAUDE.md");
    for (const word of ["skill `verify-ui`", "`browser_close`", "`pnpm mcp:reap --browsers`", "絶対にコミットしない"])
      expect(claudeMd, word).toContain(word);
  });

  it("手順書の description に依頼の言い回しがあり、スマホの幅は PR テンプレートと揃う", () => {
    const skill = read(".claude/skills/verify-ui/SKILL.md");
    for (const word of ["画面で確認して", "デバッグして", "スクショを見せて", "localhost の URL をください"])
      expect(skill, word).toContain(word);
    const sizes = (t: string) => [...t.matchAll(/(\d{3})×(\d{3})/g)].map((m) => m[0]).sort();
    expect([...new Set(sizes(skill))]).toEqual([...new Set(sizes(read(".github/pull_request_template.md")))]);
  });

  it("package.json に設定と掃除口の入口がある", () => {
    const pkg = read("package.json");
    expect(pkg).toContain('"mcp:setup": "node scripts/mcp-setup.ts"');
    expect(pkg).toContain('"mcp:reap": "node scripts/mcp-reap.ts"');
  });
});
