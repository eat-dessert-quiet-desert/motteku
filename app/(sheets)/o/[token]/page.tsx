import { editItems } from "../../../../lib/sheets/edit-action.ts";
import { loadOrganizerPage } from "../../../../lib/sheets/organizer-page.ts";
import { OrganizerScreen } from "../../../../components/sheets/OrganizerScreen.tsx";

export default async function OrganizerPage({ params }: PageProps<"/o/[token]">) {
  const { token } = await params;
  return <OrganizerScreen token={token} view={await loadOrganizerPage(token)} action={editItems.bind(null, token)} />;
}
