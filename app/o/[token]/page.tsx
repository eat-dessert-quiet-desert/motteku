import type { Metadata } from "next";
import { Heading } from "../../../components/Heading.tsx";
import { Note } from "../../../components/Note.tsx";
import { ItemProgress } from "../../../components/sheets/ItemProgress.tsx";
import { LinkBox } from "../../../components/sheets/LinkBox.tsx";
import { organizerPath, participantPath } from "../../../lib/href.ts";
import { loadOrganizerPage } from "../../../lib/sheets/organizer-page.ts";

export const metadata: Metadata = { title: "motteku" };

/** 幹事のページ。参加用リンクを配り、品目ごとの埋まり具合を見る。 */
export default async function OrganizerPage({ params }: PageProps<"/o/[token]">) {
  const { token } = await params;
  const view = await loadOrganizerPage(token);

  return (
    <>
      <Heading level={1} icon="sheet">
        {view.title}
      </Heading>
      <LinkBox
        path={participantPath(view.participantToken)}
        icon="participantLink"
        label="参加用リンク"
        share={{ title: view.title, button: "配る" }}
      />
      <ul className="flex flex-col gap-2" aria-label="品目">
        {view.items.map((item) => (
          <li key={item.id}>
            <ItemProgress name={item.name} required={item.required} claimed={item.claimed} />
          </li>
        ))}
      </ul>
      <section className="flex flex-col gap-2 border-t border-line pt-6">
        <LinkBox path={organizerPath(token)} icon="organizerLink" label="幹事用リンク" />
        <Note why="セキュリティ">幹事用リンクを持つ人は表を書き換えられます。人に渡さず、手元に控えてください。</Note>
      </section>
    </>
  );
}
