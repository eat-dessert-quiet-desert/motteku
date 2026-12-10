import type { ActionState } from "../../lib/access/action-state.ts";
import type { OrganizerView } from "../../lib/sheets/queries.ts";
import { ItemEditor } from "./ItemEditor.tsx";
import { SheetLayout } from "./SheetLayout.tsx";
import { Heading } from "../Heading.tsx";
import { Note } from "../Note.tsx";
import { LinkBox } from "./LinkBox.tsx";
import { organizerPath, participantPath } from "../../lib/href.ts";

export function OrganizerScreen({
  token,
  view,
  action,
}: {
  action: (form: FormData) => Promise<ActionState>;
  token: string;
  view: OrganizerView;
}) {
  return (
    <SheetLayout overview>
      <Heading level={1} icon="sheet">
        {view.title}
      </Heading>
      <div className="grid min-w-0 content-start gap-6">
        <LinkBox kind="participant" path={participantPath(view.participantToken)} title={view.title} />
        <section className="flex flex-col gap-2 border-t border-line pt-6">
          <LinkBox kind="organizer" path={organizerPath(token)} />
          <Note why="セキュリティ">幹事用リンクを持つ人は表を書き換えられます。人に渡さず、手元に控えてください。</Note>
        </section>
      </div>
      <ItemEditor items={view.items} action={action} />
    </SheetLayout>
  );
}
