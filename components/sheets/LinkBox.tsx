"use client";
import { useRef, useState } from "react";
import { absoluteUrl } from "../../lib/href.ts";
import { buttonClass, fieldClass } from "../field.ts";
import { Heading } from "../Heading.tsx";
import { Icon } from "../Icon.tsx";
import { useOnClient } from "../press-gate.ts";

type LinkProps = { kind: "organizer"; path: string } | { kind: "participant"; path: string; title: string };

export function LinkBox(props: LinkProps) {
  return <LinkAction key={props.path} {...props} />;
}

function LinkAction(props: LinkProps) {
  const ready = useOnClient();
  const url = ready ? absoluteUrl(location.origin, props.path) : "";
  const participant = props.kind === "participant";
  const label = participant ? "参加用リンク" : "幹事用リンク";
  const shareable = ready && participant && typeof navigator.share === "function";
  const [result, setResult] = useState<"idle" | "copied" | "manual" | "shared">("idle");
  const manual = useRef<HTMLInputElement>(null);
  async function activate() {
    if (props.kind === "participant" && shareable) {
      try {
        await navigator.share({ title: props.title, url });
        setResult("shared");
        return;
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") return;
      }
    }
    await copy();
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setResult("copied");
    } catch {
      setResult("manual");
      manual.current?.focus();
      manual.current?.select();
    }
  }
  return (
    <section aria-label={label} className="flex flex-col gap-2">
      <Heading level={2} icon={participant ? "participantLink" : "organizerLink"}>
        {participant ? "参加用リンクの配布" : "幹事用リンクの控え"}
      </Heading>
      <button
        type="button"
        onClick={() => void activate()}
        disabled={!ready}
        className={buttonClass(participant ? "primary" : "secondary")}
      >
        <Icon name={shareable ? "share" : "copy"} />
        {label}
        {shareable ? "を配る" : "をコピー"}
      </button>
      {shareable && (
        <button type="button" onClick={() => void copy()} className={buttonClass("secondary")}>
          <Icon name="copy" />
          {label}をコピー
        </button>
      )}
      <span role="status" className="text-sm font-bold empty:sr-only">
        {result === "copied" && label + "をコピー済み"}
        {result === "manual" && label + "を手動でコピー"}
        {result === "shared" && label + "を共有済み"}
      </span>
      {result === "manual" && (
        <input
          ref={(el) => {
            manual.current = el;
            if (el) {
              el.focus();
              el.select();
            }
          }}
          readOnly
          value={url}
          aria-label={label}
          onFocus={(e) => e.currentTarget.select()}
          className={fieldClass()}
        />
      )}
    </section>
  );
}
