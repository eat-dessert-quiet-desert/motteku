import { editItems } from "../../../../lib/sheets/edit-action.ts";
import { ItemEditor } from "../../../../components/sheets/ItemEditor.tsx";
import { SheetLayout } from "../../../../components/sheets/SheetLayout.tsx";
import { Heading } from "../../../../components/Heading.tsx";
import { Note } from "../../../../components/Note.tsx";
import { LinkBox } from "../../../../components/sheets/LinkBox.tsx";
import { organizerPath, participantPath } from "../../../../lib/href.ts";
import { loadOrganizerPage } from "../../../../lib/sheets/organizer-page.ts";

/** 幹事のページ。参加用リンクを配り、品目ごとの埋まり具合を見る。 */
export default async function OrganizerPage({ params }: PageProps<"/o/[token]">) {
  const { token } = await params;
  const view = await loadOrganizerPage(token);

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
      <ItemEditor items={view.items} action={editItems.bind(null, token)} />
    </SheetLayout>
  );
}
