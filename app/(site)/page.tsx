import { CREATE_LABEL } from "../../lib/copy/site.ts";
import { SheetLayout } from "../../components/sheets/SheetLayout.tsx";
import { connection } from "next/server";
import { newLinkToken } from "../../lib/access/link-token.ts";
import { CreateIntent } from "../../components/sheets/CreateIntent.tsx";
import { ActionRow } from "../../components/ActionRow.tsx";
import { TextField } from "../../components/TextField.tsx";
import { Form } from "../../components/Form.tsx";
import { Heading } from "../../components/Heading.tsx";
import { ItemRows } from "../../components/sheets/ItemRows.tsx";
import { SubmitButton } from "../../components/SubmitButton.tsx";
import { TEXT_LIMITS } from "../../lib/forms.ts";
import { createSheet } from "../../lib/sheets/actions.ts";
import { SHEET_FIELDS } from "../../lib/sheets/input.ts";

/** 表を作る（幹事の入口）。登録は無く、作ると幹事のページへ移る。 */
export default async function Home() {
  await connection();
  return (
    <SheetLayout>
      <Heading level={1} icon="sheet">
        {CREATE_LABEL}
      </Heading>
      <Form action={createSheet} aria-label="表を作る" className="flex flex-col gap-6">
        <CreateIntent initial={newLinkToken()} />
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
        <ActionRow>
          <SubmitButton icon="submit">作る</SubmitButton>
        </ActionRow>
      </Form>
    </SheetLayout>
  );
}
