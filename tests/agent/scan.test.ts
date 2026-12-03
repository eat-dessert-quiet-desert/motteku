/**
 * コミットされうるファイル全体の走査。public なリポジトリに手元の情報と、issue にすべき残課題を残さない。
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { repoFiles, ROOT } from "./helpers.ts";

// このファイル自身に当たらないよう、語を分けて組み立てる。
const LOCAL_PATH = new RegExp(`/(${"Us" + "ers"}|${"ho" + "me"})/[A-Za-z0-9._-]+/`);
const LEFTOVER = new RegExp(`\\b(${"TO" + "DO"}|${"FIX" + "ME"}|${"X" + "XX"})\\s*[:(]`);

const texts = repoFiles()
  .map((f) => {
    try {
      const text = readFileSync(join(ROOT, f), "utf8");
      return text.includes("\0") ? undefined : { f, text };
    } catch {
      return undefined; // シンボリックリンクの先がディレクトリなど
    }
  })
  .filter((t): t is { f: string; text: string } => t !== undefined);

describe("走査", () => {
  it("手元の絶対パス（ホームディレクトリ）を書かない", () => {
    const hits = texts.filter(({ text }) => LOCAL_PATH.test(text)).map(({ f, text }) => `${f}: ${LOCAL_PATH.exec(text)?.[0]}`);
    expect(hits, "ホームディレクトリのパスは `~` か、リポジトリからの相対パスで書く").toEqual([]);
  });

  it("残課題の印を書かない（issue にする）", () => {
    const hits = texts.filter(({ text }) => LEFTOVER.test(text)).map(({ f }) => f);
    expect(hits, "残課題はコードやドキュメントに書かず、GitHub の issue にする").toEqual([]);
  });
});
