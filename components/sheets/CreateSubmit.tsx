/** 表の作成時だけ、現在のウィジェットが認証を終えるまで送信を待つ。 */
"use client";
import Script from "next/script";
import { useContext, useLayoutEffect, useRef, useState } from "react";
import { CREATE_CHALLENGE_ACTION } from "../../lib/access/turnstile.ts";
import { ActionRow } from "../ActionRow.tsx";
import { buttonClass } from "../field.ts";
import { FormResult } from "../Form.tsx";
import { Icon } from "../Icon.tsx";
import { SubmitButton } from "../SubmitButton.tsx";

interface Widget {
  render(
    el: HTMLElement,
    options: {
      sitekey: string;
      action: string;
      size: "flexible";
      callback(token: string): void;
      "expired-callback"(): void;
      "error-callback"(): void;
      "timeout-callback"(): void;
    },
  ): string;
  remove(id: string): void;
}

export function CreateSubmit({ siteKey, nonce }: { siteKey: string; nonce: string }) {
  const root = useRef<HTMLDivElement>(null);
  const [script, setScript] = useState<"loading" | "ready" | "failed">("loading");
  const [verified, setVerified] = useState(false);
  const result = useContext(FormResult);
  useLayoutEffect(() => {
    const api = (window as Window & { turnstile?: Widget }).turnstile;
    if (script !== "ready" || !root.current || !api) return;
    let current = true;
    const update = (valid: boolean) => {
      if (current) setVerified(valid);
    };
    const invalidate = () => update(false);
    const id = api.render(root.current, {
      sitekey: siteKey,
      action: CREATE_CHALLENGE_ACTION,
      size: "flexible",
      callback: (token) => update(Boolean(token)),
      "expired-callback": invalidate,
      "error-callback": invalidate,
      "timeout-callback": invalidate,
    });
    return () => {
      current = false;
      api.remove(id);
      // 送信結果が返った時点で、使い終えた認証を次の描画に持ち越さない。
      setVerified(false);
    };
  }, [script, result, siteKey]);

  const waiting = Boolean(siteKey) && !verified;
  const waitingLabel = script === "failed" ? "認証待ち" : "認証中…";
  return (
    <>
      {siteKey && script !== "failed" && (
        <>
          <Script
            src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"
            nonce={nonce}
            onReady={() => setScript("ready")}
            onError={() => setScript("failed")}
          />
          <div ref={root} />
        </>
      )}
      <ActionRow>
        {script === "failed" && (
          <button type="button" className={buttonClass("secondary")} onClick={() => setScript("loading")}>
            <Icon name="failed" />
            認証の読み込みを再試行
          </button>
        )}
        <SubmitButton icon="submit" waitingLabel={waiting ? waitingLabel : undefined}>
          作る
        </SubmitButton>
      </ActionRow>
    </>
  );
}
