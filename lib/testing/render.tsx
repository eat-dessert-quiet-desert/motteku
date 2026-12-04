/**
 * 実ブラウザの層で部品を描く。react-dom の `createRoot` を直に使い、テストごとに片づける。
 * 描画の道具（`vitest-browser-react` など）は、包むのがこの数行だけなので入れない。
 */
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach } from "vitest";

const mounted: { root: Root; container: HTMLElement }[] = [];

/** 描画を act で包み、effect まで流しきってから返す（非同期の act は描画の後の microtask も待つ）。 */
async function flush(run: () => void): Promise<void> {
  await act(() => Promise.resolve().then(run));
}

/** 部品を body の下に描き、描いた器を返す。 */
export async function render(ui: ReactNode): Promise<HTMLElement> {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  await flush(() => root.render(ui));
  mounted.push({ root, container });
  return container;
}

afterEach(async () => {
  for (const { root, container } of mounted.splice(0)) {
    await flush(() => root.unmount());
    container.remove();
  }
});
