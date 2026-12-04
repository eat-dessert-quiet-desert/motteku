import { existsSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { isAlive, sweepStaleBrowserCaches } from "./browser-cache.ts";

const made: string[] = [];
afterEach(() => {
  for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true });
});

describe("実ブラウザの層の事前バンドルの置き場", () => {
  it("持ち主の居ない置き場だけを消し、生きているプロセスと pid でない名前の置き場には触らない", () => {
    const parent = mkdtempSync(path.join(tmpdir(), "browser-cache-"));
    made.push(parent);
    for (const name of ["111", "222", "keep"]) mkdirSync(path.join(parent, name));
    expect(sweepStaleBrowserCaches(parent, (pid) => pid === 222)).toEqual(["111"]);
    expect(["111", "222", "keep"].map((n) => existsSync(path.join(parent, n)))).toEqual([false, true, true]);
  });

  it("自分のプロセスは生きている側に数える", () => {
    expect(isAlive(process.pid)).toBe(true);
  });

  it("置き場の親が無くても落ちない", () => {
    expect(sweepStaleBrowserCaches(path.join(tmpdir(), "no-such-dir-for-browser-cache"))).toEqual([]);
  });
});
