import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { failure } from "../../lib/access/action-state.ts";
import { Form } from "../Form.tsx";
import { SubmitButton } from "../SubmitButton.tsx";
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
  const el = c.querySelector(`button[aria-label="炭を引き受ける数を${label}"]`);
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

  it("一部だけ保存された結果を品目名と一緒に出し、競合した行は再操作できる", async () => {
    const outcomes = [
      { itemId: "a", saved: true },
      { itemId: "b", saved: false },
    ];
    const c = await render(
      <Form action={() => Promise.resolve({ ok: false, message: "品目を確認", outcomes })}>
        <ClaimRows items={[row({ mine: 1, claimed: 1 }), row({ id: "b", name: "氷" })]} />
        <SubmitButton icon="submit">直す</SubmitButton>
      </Form>,
    );
    const submit = c.querySelector("button[type=submit]");
    if (!(submit instanceof HTMLButtonElement)) throw new Error("送れない");
    await userEvent.click(submit);
    await vi.waitFor(() => expect(c.querySelectorAll("li")[0]?.textContent).toContain("炭：保存済み"));
    expect(c.querySelectorAll("li")[1]?.textContent).toContain("氷：数を確認");
  });

  it("直接入力と矢印・ボタンが同じ値を送り、入力途中の小数や範囲外を送らない", async () => {
    const c = await render(
      <form>
        <ClaimRows items={[row({ required: 99 })]} />
      </form>,
    );
    const form = c.querySelector("form");
    const field = c.querySelector<HTMLInputElement>('input[type="number"]');
    if (!form || !field) throw new Error("数量欄が無い");
    const values = () => new FormData(form).getAll(CLAIM_FIELDS.itemQuantity(0));
    for (const invalid of ["", "100", "1.5"]) {
      await userEvent.fill(field, invalid);
      expect(field.value).toBe(invalid);
      expect(form.checkValidity()).toBe(false);
    }
    await userEvent.clear(field);
    await userEvent.type(field, "1.05");
    expect(field.value).toBe("1.05");
    expect(form.checkValidity()).toBe(false);
    await userEvent.fill(field, "50");
    await userEvent.keyboard("{ArrowUp}");
    expect(values()).toEqual(["51"]);
    await userEvent.click(step(c, "減らす"));
    expect(values()).toEqual(["50"]);
    expect(c.querySelector('[role="progressbar"]')?.getAttribute("aria-valuenow")).toBe("50");
  });

  it("失敗後も数量を保ち、残数が減った後の再送には新しい上限を使う", async () => {
    const action = vi.fn(() => Promise.resolve(failure("再入力")));
    function ClaimForm() {
      const [claimed, setClaimed] = useState(0);
      return (
        <>
          <Form action={action}>
            <ClaimRows items={[row({ required: 100, claimed })]} />
            <SubmitButton icon="submit">引き受ける</SubmitButton>
          </Form>
          <button type="button" onClick={() => setClaimed(90)}>
            残数の更新
          </button>
        </>
      );
    }
    const c = await render(<ClaimForm />);
    const field = c.querySelector<HTMLInputElement>('input[type="number"]');
    const submit = c.querySelector<HTMLButtonElement>('button[type="submit"]');
    const refresh = c.querySelector<HTMLButtonElement>("form + button");
    const form = c.querySelector("form");
    if (!field || !form || !submit || !refresh) throw new Error("操作欄が無い");
    await userEvent.fill(field, "50");
    await userEvent.click(submit);
    await vi.waitFor(() => expect(action).toHaveBeenCalledOnce());
    expect(sent(c, 0)).toBe("50");
    await userEvent.click(refresh);
    expect(field.value).toBe("10");
    expect(new FormData(form).getAll(CLAIM_FIELDS.itemQuantity(0))).toEqual(["10"]);
    expect(step(c, "増やす").disabled).toBe(true);
  });

  it("ほかの参加者で埋まった品目は数量を表示するだけで、0を送る", async () => {
    const c = await render(<ClaimRows items={[row({ claimed: 3 })]} />);
    expect(c.querySelector('button, input[type="number"]')).toBeNull();
    expect(sent(c, 0)).toBe("0");
  });
});
