/**
 * 実ブラウザの層（`*.test.tsx`）の setupFiles。アプリと同じ CSS を読み、毎テストの前にポインタを画面外へ退かす
 * （vitest.config.ts の `parkPointer`）。描いた部品の後片付けは lib/testing/render.tsx が持つ。
 */
import { beforeEach } from "vitest";
import { commands } from "vitest/browser";
import "../../app/globals.css";

declare module "vitest/browser" {
  interface BrowserCommands {
    parkPointer: () => Promise<void>;
  }
}

beforeEach(async () => {
  await commands.parkPointer();
});
