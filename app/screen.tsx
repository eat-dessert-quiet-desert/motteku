import { useState } from "react";
import { createRoot } from "react-dom/client";
import { CreateScreen } from "../components/sheets/CreateScreen.tsx";
import { OrganizerScreen } from "../components/sheets/OrganizerScreen.tsx";
import { ParticipantScreen } from "../components/sheets/ParticipantScreen.tsx";
import { AppShell } from "../components/AppShell.tsx";
import { parseJson } from "../lib/json.ts";
import { success } from "../lib/access/action-state.ts";
import type { ScreenReply, SheetScreen } from "../lib/sheets/screen.ts";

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
      location.assign(result.location);
      return success("保存済み");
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
createRoot(root).render(
  <AppShell envName={environment} document={false}>
    <Screen initial={screen} nonce={data.nonce} />
  </AppShell>,
);
