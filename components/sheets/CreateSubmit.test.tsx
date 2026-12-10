import { flushSync } from "react-dom";
import { afterEach, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { failure } from "../../lib/access/action-state.ts";
import { render } from "../../lib/testing/render.tsx";
import { CreateScreen } from "./CreateScreen.tsx";

const script = vi.hoisted(() => vi.fn<(props: { onReady(): void; onError(): void }) => null>(() => null));
vi.mock("next/script", () => ({ default: script }));

function scriptEvents() {
  const props = script.mock.lastCall?.[0];
  if (!props) throw new Error("認証スクリプトがない");
  return props;
}

afterEach(() => {
  script.mockClear();
  vi.unstubAllGlobals();
});

it("認証前は入力だけでき、期限切れ・エラー・送信失敗の後は新しい認証を待つ", async () => {
  type Callbacks = {
    callback(token: string): void;
    "expired-callback"(): void;
    "error-callback"(): void;
    "timeout-callback"(): void;
  };
  const widget = { render: vi.fn<(el: HTMLElement, options: Callbacks) => string>(() => "widget"), remove: vi.fn() };
  vi.stubGlobal("turnstile", widget);
  const action = vi.fn(() => Promise.resolve(failure("もう一度")));
  await render(<CreateScreen siteKey="test" nonce="" intent="test" action={action} />);

  const submit = page.getByRole("button", { name: "認証中…" });
  const title = page.getByRole("textbox", { name: "表題", exact: false });
  await title.fill("持ち寄り会");
  await page.getByRole("textbox", { name: "品目1", exact: false }).fill("紙皿");
  await userEvent.keyboard("{Enter}");
  expect(action).not.toHaveBeenCalled();
  await expect.element(submit).toBeDisabled();

  flushSync(() => scriptEvents().onReady());
  await expect.element(submit).toBeDisabled();
  const first = widget.render.mock.lastCall?.[1];
  if (!first) throw new Error("認証が始まっていない");
  const create = page.getByRole("button", { name: "作る", exact: true });
  for (const event of ["expired-callback", "error-callback", "timeout-callback"] as const) {
    flushSync(() => first.callback("test-token"));
    await expect.element(create).toBeEnabled();
    flushSync(() => first[event]());
    await expect.element(submit).toBeDisabled();
  }

  flushSync(() => first.callback("test-token"));
  await create.click();
  await expect.element(submit).toBeDisabled();
  expect(action).toHaveBeenCalledTimes(1);
  expect(widget.remove).toHaveBeenCalledWith("widget");
  flushSync(() => first.callback("old-token"));
  await expect.element(submit).toBeDisabled();
  const next = widget.render.mock.lastCall?.[1];
  if (!next || next === first) throw new Error("再送用の認証が始まっていない");
  flushSync(() => next.callback("new-token"));
  await expect.element(create).toBeEnabled();
  await expect.element(title).toHaveValue("持ち寄り会");
});

it("認証を使わない環境ではスクリプトを読まずに作成できる", async () => {
  await render(<CreateScreen siteKey="" nonce="" intent="test" action={() => Promise.resolve(failure("もう一度"))} />);
  await expect.element(page.getByRole("button", { name: "作る", exact: true })).toBeEnabled();
  expect(script).not.toHaveBeenCalled();
});

it("認証スクリプトの読み込みに失敗しても、入力したまま読み直せる", async () => {
  await render(
    <CreateScreen siteKey="test" nonce="" intent="test" action={() => Promise.resolve(failure("もう一度"))} />,
  );
  const title = page.getByRole("textbox", { name: "表題", exact: false });
  await title.fill("持ち寄り会");
  flushSync(() => scriptEvents().onError());
  await expect.element(page.getByRole("button", { name: "認証待ち" })).toBeDisabled();
  const count = script.mock.calls.length;
  await page.getByRole("button", { name: "認証の読み込みを再試行" }).click();
  expect(script.mock.calls.length).toBeGreaterThan(count);
  await expect.element(page.getByRole("button", { name: "認証中…" })).toBeDisabled();
  await expect.element(title).toHaveValue("持ち寄り会");
});
