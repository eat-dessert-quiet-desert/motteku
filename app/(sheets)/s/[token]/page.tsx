import { ProgressList } from "../../../../components/sheets/ProgressList.tsx";
import { SheetLayout } from "../../../../components/sheets/SheetLayout.tsx";
import { ActionRow } from "../../../../components/ActionRow.tsx";
import { TextField } from "../../../../components/TextField.tsx";
import { Form } from "../../../../components/Form.tsx";
import { Heading } from "../../../../components/Heading.tsx";
import { Icon } from "../../../../components/Icon.tsx";
import { Note } from "../../../../components/Note.tsx";
import { ClaimRows } from "../../../../components/sheets/ClaimRows.tsx";
import { SubmitButton } from "../../../../components/SubmitButton.tsx";
import { TEXT_LIMITS } from "../../../../lib/forms.ts";
import { claimItems } from "../../../../lib/sheets/actions.ts";
import { CLAIM_FIELDS } from "../../../../lib/sheets/input.ts";
import { loadParticipantPage } from "../../../../lib/sheets/participant-page.ts";

/** 参加者のページ。表示名だけで参加し、品目ごとに引き受ける数を決める。参加した後は、同じブラウザで自分の数を直せる。 */
export default async function ParticipantPage({ params }: PageProps<"/s/[token]">) {
  const { token } = await params;
  const view = await loadParticipantPage(token);
  const joined = view.displayName !== null;

  return (
    <SheetLayout>
      <Heading level={1} icon="sheet">
        {view.title}
      </Heading>
      {!joined && view.items.every((item) => item.claimed >= item.required) ? (
        <ProgressList items={view.items} full />
      ) : (
        <Form action={claimItems} aria-label="引き受け" className="flex flex-col gap-6">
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
