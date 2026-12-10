import type { ActionState } from "../../lib/access/action-state.ts";
import type { ParticipantPage } from "../../lib/sheets/participant-page.ts";
import { ProgressList } from "./ProgressList.tsx";
import { SheetLayout } from "./SheetLayout.tsx";
import { ActionRow } from "../ActionRow.tsx";
import { TextField } from "../TextField.tsx";
import { Form } from "../Form.tsx";
import { Heading } from "../Heading.tsx";
import { Icon } from "../Icon.tsx";
import { Note } from "../Note.tsx";
import { ClaimRows } from "./ClaimRows.tsx";
import { SubmitButton } from "../SubmitButton.tsx";
import { TEXT_LIMITS } from "../../lib/forms.ts";
import { CLAIM_FIELDS } from "../../lib/sheets/input.ts";

export function ParticipantScreen({
  token,
  view,
  action,
}: {
  action: (form: FormData) => Promise<ActionState>;
  token: string;
  view: ParticipantPage;
}) {
  const joined = view.displayName !== null;
  return (
    <SheetLayout>
      <Heading level={1} icon="sheet">
        {view.title}
      </Heading>
      {!joined && view.items.every((item) => item.claimed >= item.required) ? (
        <ProgressList items={view.items} full />
      ) : (
        <Form action={action} aria-label="引き受け" className="flex flex-col gap-6">
          <input type="hidden" name={CLAIM_FIELDS.token} value={token} />
          {joined ? (
            <p className="flex items-center gap-2 text-lg font-bold">
              <Icon name="participant" className="size-5 shrink-0 text-muted" />
              <span className="min-w-0 break-words">{view.displayName}</span>
            </p>
          ) : (
            <TextField
              name={CLAIM_FIELDS.displayName}
              id="display-name"
              label="表示名（必須）"
              placeholder="例：やまだ"
              required
              maxLength={TEXT_LIMITS.short}
              autoComplete="nickname"
            />
          )}
          <ClaimRows items={view.items} />
          <ActionRow>
            <SubmitButton icon={joined ? "done" : "submit"}>{joined ? "直す" : "引き受ける"}</SubmitButton>
          </ActionRow>
          {joined && <Note why="誤操作防止">引き受けた数を直せるのは、このブラウザだけです。</Note>}
        </Form>
      )}
    </SheetLayout>
  );
}
