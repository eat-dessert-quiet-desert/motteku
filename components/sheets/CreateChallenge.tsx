/** 作成フォームだけに載せる。失敗して同じ入力を送り直すときも新しいトークンを受け取る。 */
"use client";
import Script from "next/script";
import { useContext, useEffect, useRef, useState } from "react";
import { CREATE_CHALLENGE_ACTION } from "../../lib/access/turnstile.ts";
import { FormResult } from "../Form.tsx";

interface Widget {
  render(el: HTMLElement, options: { sitekey: string; action: string; size: "flexible" }): string;
  remove(id: string): void;
}

export function CreateChallenge({ siteKey, nonce }: { siteKey: string; nonce: string }) {
  const root = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  const result = useContext(FormResult);
  useEffect(() => {
    const api = (window as Window & { turnstile?: Widget }).turnstile;
    if (!ready || !root.current || !api) return;
    const id = api.render(root.current, { sitekey: siteKey, action: CREATE_CHALLENGE_ACTION, size: "flexible" });
    return () => api.remove(id);
  }, [ready, result, siteKey]);
  return (
    <>
      <Script
        src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"
        nonce={nonce}
        onReady={() => setReady(true)}
      />
      <div ref={root} />
    </>
  );
}
