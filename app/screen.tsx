import { useState } from "react";
import { createRoot } from "react-dom/client";
import { CreateScreen } from "../components/sheets/CreateScreen.tsx";
import { OrganizerScreen } from "../components/sheets/OrganizerScreen.tsx";
import { ParticipantScreen } from "../components/sheets/ParticipantScreen.tsx";
import { showToast } from "../components/toast-store.ts";
import { AppShell } from "../components/AppShell.tsx";
import { parseJson } from "../lib/json.ts";
import { success } from "../lib/access/action-state.ts";
import type { ScreenReply, SheetScreen } from "../lib/sheets/screen.ts";

// 同じタブで、保存後に開く表にだけ完了通知を渡す。
const savedDestination = "motteku:saved-destination";

function Screen({ initial, nonce }: { initial: SheetScreen; nonce: string }) {
  const [screen, setScreen] = useState(initial);
  async function submit(form: FormData) {
    const body = new URLSearchParams();
    for (const [name, value] of form) {
      if (typeof value !== "string") throw new Error("フォーム値の形式エラー");
      body.append(name, value);
    }
    const res = await fetch(location.pathname, { method: "POST", headers: { "X-Sheet-Form": "1" }, body });
    if (!res.ok) throw new Error("送信に失敗");
    const result: ScreenReply = await res.json();
    if ("location" in result) {
      try {
        sessionStorage.setItem(savedDestination, result.location);
      } catch {
        // ストレージを使えないブラウザでも、保存した表は開く。
      }
      location.assign(result.location);
      // React の送信完了に伴う自動リセットで、移動前に表題や表示名が空になるのを防ぐ。
      document.addEventListener("reset", (event) => event.preventDefault(), { once: true });
      return success("");
    }
    if (result.screen) setScreen(result.screen);
    return result.state;
  }
  if (screen.kind === "create") return <CreateScreen {...screen} nonce={nonce} action={submit} />;
  if (screen.kind === "organize") return <OrganizerScreen {...screen} action={submit} />;
  return <ParticipantScreen {...screen} action={submit} />;
}

const data = document.querySelector<HTMLScriptElement>("#screen-data");
const root = document.getElementById("screen");
if (!root || !data) throw new Error("画面の初期データ不足");
const { screen, environment } = parseJson(data.textContent) as { screen: SheetScreen; environment: string };
try {
  const destination = sessionStorage.getItem(savedDestination);
  sessionStorage.removeItem(savedDestination);
  if (destination === location.pathname) showToast(success("保存済み"), null);
} catch {
  // 完了通知の引き継ぎはストレージを使えるときだけ。
}
createRoot(root).render(
  <AppShell envName={environment} document={false}>
    <Screen initial={screen} nonce={data.nonce} />
  </AppShell>,
);
