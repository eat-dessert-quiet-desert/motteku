"use client";
import { useLayoutEffect, useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import type { ActionState } from "../../lib/access/action-state.ts";
import type { ItemRow } from "../../lib/sheets/queries.ts";
import { ProgressList } from "./ProgressList.tsx";
import { ActionRow } from "../ActionRow.tsx";
import { buttonClass } from "../field.ts";
import { Form } from "../Form.tsx";
import { Heading } from "../Heading.tsx";
import { Icon } from "../Icon.tsx";
import { SubmitButton } from "../SubmitButton.tsx";
import { ItemRows } from "./ItemRows.tsx";

function EditControls({ cancel }: { cancel: () => void }) {
  const { pending } = useFormStatus();
  return (
    <ActionRow>
      <SubmitButton icon="done">変更を保存</SubmitButton>
      <button type="button" disabled={pending} onClick={cancel} className={buttonClass("secondary")}>
        キャンセル
      </button>
    </ActionRow>
  );
}

export function ItemEditor({
  items,
  action,
}: {
  items: readonly ItemRow[];
  action: (form: FormData) => Promise<ActionState>;
}) {
  const [editing, setEditing] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const restore = useRef(false);
  function close() {
    restore.current = true;
    setEditing(false);
  }
  useLayoutEffect(() => {
    if (!editing && restore.current) {
      trigger.current?.focus();
      restore.current = false;
    }
  }, [editing]);
  return editing ? (
    <Form aria-label="品目の編集" className="grid min-w-0 gap-4" action={action} onSuccess={close}>
      <Heading level={2} icon="editing">
        品目の編集
      </Heading>
      <ItemRows initial={items} />
      <EditControls cancel={close} />
    </Form>
  ) : (
    <section className="grid min-w-0 gap-3">
      <button ref={trigger} type="button" onClick={() => setEditing(true)} className={buttonClass("secondary")}>
        <Icon name="editing" />
        品目を編集
      </button>
      <ProgressList items={items} />
    </section>
  );
}
