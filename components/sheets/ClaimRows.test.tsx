import { describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import { CLAIM_FIELDS } from "../../lib/sheets/input.ts";
import { render } from "../../lib/testing/render.tsx";
import { ClaimRows, type ClaimRow } from "./ClaimRows.tsx";

const row = (over: Partial<ClaimRow>): ClaimRow => ({
  id: "a",
  name: "炭",
  required: 3,
  claimed: 0,
  mine: 0,
  revision: 1,
  ...over,
});

function sent(c: HTMLElement, i: number): string {
  const el = c.querySelector(`input[name="${CLAIM_FIELDS.itemQuantity(i)}"]`);
  if (!(el instanceof HTMLInputElement)) throw new Error("数の欄が無い");
  return el.value;
}

function step(c: HTMLElement, label: string): HTMLButtonElement {
  const el = c.querySelector(`button[aria-label="${label}"]`);
  if (!(el instanceof HTMLButtonElement)) throw new Error(`${label} のボタンが無い`);
  return el;
}

describe("ClaimRows", () => {
  it("保存済みの自分の数から始まり、増やせるのは残りまで", async () => {
    const c = await render(<ClaimRows items={[row({ claimed: 2, mine: 1 })]} />);
    const progress = c.querySelector('[role="progressbar"]');
    expect(sent(c, 0)).toBe("1");
    expect(progress?.getAttribute("aria-valuenow")).toBe("2");
    await userEvent.click(step(c, "増やす"));
    expect(sent(c, 0)).toBe("2");
    expect(progress?.getAttribute("aria-valuenow")).toBe("3");
    expect(progress?.getAttribute("aria-valuetext")).toContain("未送信");
    expect(step(c, "増やす").disabled).toBe(true);
    await userEvent.click(step(c, "減らす"));
    expect(progress?.getAttribute("aria-valuenow")).toBe("2");
    expect(progress?.getAttribute("aria-valuetext")).not.toContain("未送信");
    await userEvent.click(step(c, "減らす"));
    expect(sent(c, 0)).toBe("0");
    expect(progress?.getAttribute("aria-valuenow")).toBe("1");
    expect(progress?.getAttribute("aria-valuetext")).toContain("未送信");
    expect(step(c, "減らす").disabled).toBe(true);
  });

  it("ほかの参加者で埋まった品目は、どちらも押せない", async () => {
    const c = await render(<ClaimRows items={[row({ claimed: 3 })]} />);
    expect([step(c, "減らす").disabled, step(c, "増やす").disabled]).toEqual([true, true]);
    expect(sent(c, 0)).toBe("0");
  });
});
