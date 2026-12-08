import { afterEach, describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { render } from "../../lib/testing/render.tsx";
import { LinkBox } from "./LinkBox.tsx";

function mockApis(clipboard: unknown, share?: unknown) {
  for (const [key, value] of Object.entries({ clipboard, share })) {
    Object.defineProperty(navigator, key, { value, configurable: true });
  }
}
afterEach(() => {
  Reflect.deleteProperty(navigator, "clipboard");
  Reflect.deleteProperty(navigator, "share");
});

describe("リンクの配布と控え", () => {
  it.each(["成功", "未提供", "許可拒否", "共有失敗", "共有成功", "キャンセル"])(
    "%s の結果を操作した区画だけで伝える",
    async (kind) => {
      const copy = vi.fn(() =>
        kind === "許可拒否" ? Promise.reject(new DOMException("", "NotAllowedError")) : Promise.resolve(),
      );
      const share = vi.fn(() =>
        kind === "共有成功"
          ? Promise.resolve()
          : Promise.reject(new DOMException("", kind === "キャンセル" ? "AbortError" : "DataError")),
      );
      mockApis(
        kind === "未提供" ? undefined : { writeText: copy },
        ["キャンセル", "共有失敗", "共有成功"].includes(kind) ? share : undefined,
      );
      const c = await render(
        <>
          <LinkBox kind="participant" path="/s/example" title="集まり" />
          <LinkBox kind="organizer" path="/o/example" />
        </>,
      );
      const sections = c.querySelectorAll("section");
      const btn = sections[0]?.querySelector("button");
      if (!btn) throw new Error("配布操作がない");
      await userEvent.click(btn);
      const selected = c.querySelector("input");
      if (kind === "未提供" || kind === "許可拒否") {
        expect(selected).toBe(document.activeElement);
        expect(selected?.selectionEnd).toBe(selected?.value.length);
        expect(selected?.selectionStart).toBe(0);
        expect(sections[0]?.textContent).toContain("手動でコピー");
      } else if (kind === "共有成功" || kind === "キャンセル") {
        expect(share).toHaveBeenCalledTimes(1);
        if (kind === "共有成功") expect(sections[0]?.textContent).toContain("共有済み");
        expect(copy).not.toHaveBeenCalled();
        expect(selected).toBeNull();
      } else {
        expect(copy).toHaveBeenCalledTimes(1);
        expect(sections[0]?.querySelector("[role=status]")?.textContent).toContain("コピー済み");
      }
      expect(sections[1]?.querySelector("input")).toBeNull();
    },
  );
});
