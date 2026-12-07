import { ActionRow } from "../../components/ActionRow.tsx";
import { fieldClass } from "../../components/field.ts";
import { Form } from "../../components/Form.tsx";
import { Heading } from "../../components/Heading.tsx";
import { ItemRows } from "../../components/sheets/ItemRows.tsx";
import { SubmitButton } from "../../components/SubmitButton.tsx";
import { TEXT_LIMITS } from "../../lib/forms.ts";
import { createSheet } from "../../lib/sheets/actions.ts";
import { SHEET_FIELDS } from "../../lib/sheets/input.ts";

/** 表を作る（幹事の入口）。登録は無く、作ると幹事のページへ移る。 */
export default function Home() {
  return (
    <>
      <Heading level={1} icon="sheet">
        motteku
      </Heading>
      <Form action={createSheet} aria-label="表を作る" className="flex flex-col gap-6">
        <input
          name={SHEET_FIELDS.title}
          aria-label="表題"
          placeholder="表題"
          required
          maxLength={TEXT_LIMITS.short}
          autoComplete="off"
          className={`${fieldClass()} text-lg font-bold`}
        />
        <ItemRows />
        <ActionRow>
          <SubmitButton icon="submit">作る</SubmitButton>
        </ActionRow>
      </Form>
    </>
  );
}
