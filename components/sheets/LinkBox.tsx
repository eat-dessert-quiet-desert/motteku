/**
 * リンクを配る・写す。スマホでは端末の共有（`navigator.share`）を開き、無ければクリップボードへ写す。
 * 写せたことはアイコンの切り替えで見せる（文字で知らせない）。URL はいま開いているページの origin で組む。
 */
"use client";
import { useState, useSyncExternalStore } from "react";
import { absoluteUrl } from "../../lib/href.ts";
import { buttonClass } from "../field.ts";
import { Icon } from "../Icon.tsx";
import type { IconName } from "../icons.ts";

const NO_SUBSCRIBE = () => () => {};
const COPIED_MS = 2000;

export function LinkBox({
  path,
  icon,
  label,
  share,
}: {
  /** lib/href.ts で作ったパス。 */
  path: string;
  icon: IconName;
  label: string;
  /** 端末の共有を主の操作にするか（配るリンク）。 */
  share?: { title: string; button: string };
}) {
  const origin = useSyncExternalStore(
    NO_SUBSCRIBE,
    () => location.origin,
    () => "",
  );
  const url = origin === "" ? "" : absoluteUrl(origin, path);
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    await navigator.clipboard.writeText(url);
    setCopied(true);
    setTimeout(() => setCopied(false), COPIED_MS);
  };
  const shareOrCopy = async () => {
    if (share && typeof navigator.share === "function") {
      try {
        await navigator.share({ title: share.title, url });
        return;
      } catch (e) {
        // 共有の画面を閉じただけなら何もしない。
        if (e instanceof DOMException && e.name === "AbortError") return;
      }
    }
    await copy();
  };

  return (
    <section aria-label={label} className="flex flex-col gap-3">
      <div className="flex items-center gap-2 rounded-xl border border-line bg-surface py-1 pl-4 pr-1">
        <Icon name={icon} className="size-5 shrink-0 text-muted" />
        <span className="min-w-0 flex-1 truncate font-mono text-sm text-muted" translate="no">
          {url}
        </span>
        <button
          type="button"
          onClick={() => void copy()}
          disabled={url === ""}
          aria-label={`${label}を写す`}
          className={`grid size-10 shrink-0 place-items-center rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 ${copied ? "text-ok" : "text-ink hover:bg-canvas"}`}
        >
          <Icon name={copied ? "done" : "copy"} />
        </button>
      </div>
      {share && (
        <button
          type="button"
          onClick={() => void shareOrCopy()}
          disabled={url === ""}
          className={buttonClass("primary")}
        >
          <Icon name={copied ? "done" : "share"} />
          {share.button}
        </button>
      )}
    </section>
  );
}
