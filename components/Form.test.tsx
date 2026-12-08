import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { failure, success, type ActionState } from "../lib/access/action-state.ts";
import { SUBMIT_FAILED } from "../lib/copy/errors.ts";
import { render } from "../lib/testing/render.tsx";
import { ItemRows } from "./sheets/ItemRows.tsx";
import { Form } from "./Form.tsx";
import { SubmitButton } from "./SubmitButton.tsx";
import { Toaster } from "./Toaster.tsx";

function ui(action: (fd: FormData) => Promise<ActionState>) {
  return (
    <>
      <Form action={action}>
        <input name="title" aria-label="表題" required />
        <SubmitButton icon="submit">作る</SubmitButton>
      </Form>
      <Toaster />
    </>
  );
}

const field = (c: HTMLElement) => {
  const el = c.querySelector("input[name=title]");
  if (!(el instanceof HTMLInputElement)) throw new Error("入力欄が無い");
  return el;
};
const button = (c: HTMLElement) => {
  const el = c.querySelector("button[type=submit]");
  if (!(el instanceof HTMLButtonElement)) throw new Error("送信ボタンが無い");
  return el;
};

describe("Form と SubmitButton", () => {
  it("失敗が返ると入力が残り、失敗のトーストは閉じるまで残る", async () => {
    const c = await render(ui(() => Promise.resolve(failure("もう一度"))));
    await userEvent.type(field(c), "BBQ");
    await userEvent.click(button(c));
    const alert = await vi.waitFor(() => {
      const el = document.querySelector("[role=alert]");
      if (el === null) throw new Error("失敗のトーストが出ない");
      return el;
    });
    expect(alert.textContent).toContain("もう一度");
    expect(field(c).value).toBe("BBQ");
    await new Promise((r) => setTimeout(r, 300));
    expect(document.querySelector("[role=alert]")).not.toBeNull();
    const close = alert.querySelector("button");
    if (close === null) throw new Error("× が無い");
    await userEvent.click(close);
    expect(document.querySelector("[role=alert]")).toBeNull();
  });

  it("同じ失敗を繰り返しても通知は送信元のフォームに1件だけ残る", async () => {
    const action = vi.fn(() => Promise.resolve(failure("数量を確認")));
    const c = await render(ui(action));
    await userEvent.fill(field(c), "持ち寄り");
    for (let count = 1; count <= 6; count++) {
      await userEvent.click(button(c));
      await vi.waitFor(() => expect(action).toHaveBeenCalledTimes(count));
    }
    expect(c.querySelectorAll("[role=alert]")).toHaveLength(1);
    expect(button(c).form?.querySelector("[role=alert]")?.textContent).toContain("数量を確認");
  });

  it("送信が reject してもフォームは消えず、失敗の結果になって入力が残る", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const c = await render(ui(() => Promise.reject(new TypeError("Failed to fetch"))));
    await userEvent.type(field(c), "BBQ");
    await userEvent.click(button(c));
    await vi.waitFor(() => expect(document.querySelector("[role=alert]")?.textContent).toContain(SUBMIT_FAILED));
    expect(field(c).isConnected).toBe(true);
    expect(field(c).value).toBe("BBQ");
    error.mockRestore();
  });

  it("失敗を待つ間に書き直した文字を残す", async () => {
    const pending = Promise.withResolvers<ActionState>();
    const c = await render(ui(() => pending.promise));
    await userEvent.type(field(c), "A");
    await userEvent.click(button(c));
    await userEvent.clear(field(c));
    await userEvent.type(field(c), "B");
    pending.resolve(failure("再入力"));
    await vi.waitFor(() => expect(button(c).disabled).toBe(false));
    expect(field(c).value).toBe("B");
  });

  it("送信中に行を削除しても残った品目に別行の下書きを戻さない", async () => {
    const pending = Promise.withResolvers<ActionState>();
    const c = await render(
      <Form action={() => pending.promise}>
        <ItemRows />
        <SubmitButton icon="submit">作る</SubmitButton>
      </Form>,
    );
    const get = (selector: string) => {
      const el = c.querySelector<HTMLInputElement | HTMLButtonElement>(selector);
      if (!el) throw new Error("操作欄がない");
      return el;
    };
    await userEvent.fill(get('[name="item-0-name"]'), "紙皿");
    await userEvent.click(get("button[type=submit]"));
    await userEvent.click(get("fieldset > button"));
    await userEvent.fill(get('[name="item-1-name"]'), "氷を訂正");
    await userEvent.click(get('button[aria-label="品目1を取り除く"]'));
    await userEvent.click(get('button[aria-label="品目1の削除を確定"]'));
    pending.resolve(failure("再入力"));
    await vi.waitFor(() => expect(button(c).disabled).toBe(false));
    expect(get('[name="item-0-name"]').value).toBe("氷を訂正");
    expect(c.querySelector('[name="item-1-name"]')).toBeNull();
  });

  it("連打しても送られるのは1回で、終わると押したボタンへフォーカスが戻る", async () => {
    let release = () => {};
    const action = vi.fn(
      () =>
        new Promise<ActionState>((resolve) => {
          release = () => resolve(success(""));
        }),
    );
    const c = await render(ui(action));
    await userEvent.type(field(c), "BBQ");
    const b = button(c);
    b.click();
    b.click();
    b.click();
    await vi.waitFor(() => expect(b.disabled).toBe(true));
    release();
    await vi.waitFor(() => expect(b.disabled).toBe(false));
    expect(action).toHaveBeenCalledTimes(1);
    await vi.waitFor(() => expect(document.activeElement).toBe(b));
  });

  it("必須が空で止まった後に、直して押すと送れる", async () => {
    const action = vi.fn(() => Promise.resolve(success("")));
    const c = await render(ui(action));
    await userEvent.click(button(c));
    expect(action).not.toHaveBeenCalled();
    await userEvent.type(field(c), "BBQ");
    await userEvent.click(button(c));
    await vi.waitFor(() => expect(action).toHaveBeenCalledTimes(1));
  });

  it("サーバーで描いた時点では押せず、hydration の後に押せる", async () => {
    const tree = (
      <Form action={() => Promise.resolve(success(""))}>
        <SubmitButton icon="submit">作る</SubmitButton>
      </Form>
    );
    const container = document.createElement("div");
    container.innerHTML = renderToString(tree);
    document.body.appendChild(container);
    expect(button(container).disabled).toBe(true);
    hydrateRoot(container, tree);
    await vi.waitFor(() => expect(button(container).disabled).toBe(false));
    container.remove();
  });
});
