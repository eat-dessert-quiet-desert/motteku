import type { ActionState } from "../../lib/access/action-state.ts";
import { CREATE_LABEL } from "../../lib/copy/site.ts";
import { SheetLayout } from "./SheetLayout.tsx";
import { CreateChallenge } from "./CreateChallenge.tsx";
import { Note } from "../Note.tsx";
import { SHEET_RETENTION_DAYS } from "../../lib/sheets/limits.ts";
import { CreateIntent } from "./CreateIntent.tsx";
import { ActionRow } from "../ActionRow.tsx";
import { TextField } from "../TextField.tsx";
import { Form } from "../Form.tsx";
import { Heading } from "../Heading.tsx";
import { ItemRows } from "./ItemRows.tsx";
import { SubmitButton } from "../SubmitButton.tsx";
import { TEXT_LIMITS } from "../../lib/forms.ts";
import { SHEET_FIELDS } from "../../lib/sheets/input.ts";

export function CreateScreen({
  intent,
  siteKey,
  nonce,
  action,
}: {
  action: (form: FormData) => Promise<ActionState>;
  intent: string;
  siteKey: string;
  nonce: string;
}) {
  return (
    <SheetLayout>
      <Heading level={1} icon="sheet">
        {CREATE_LABEL}
      </Heading>
      <Form action={action} aria-label="表を作る" className="flex flex-col gap-6">
        <CreateIntent initial={intent} />
        <TextField
          name={SHEET_FIELDS.title}
          id="sheet-title"
          label="表題（必須）"
          placeholder="例：持ち寄り会"
          required
          maxLength={TEXT_LIMITS.short}
          autoComplete="off"
        />
        <ItemRows />
        <Note why="誤操作防止">最後に編集・回答してから{SHEET_RETENTION_DAYS}日を過ぎた表は、自動で削除されます。</Note>
        {siteKey && <CreateChallenge siteKey={siteKey} nonce={nonce} />}
        <ActionRow>
          <SubmitButton icon="submit">作る</SubmitButton>
        </ActionRow>
      </Form>
    </SheetLayout>
  );
}
