import { claimItems } from "../../../../lib/sheets/actions.ts";
import { loadParticipantPage } from "../../../../lib/sheets/participant-page.ts";
import { ParticipantScreen } from "../../../../components/sheets/ParticipantScreen.tsx";

export default async function ParticipantPage({ params }: PageProps<"/s/[token]">) {
  const { token } = await params;
  return <ParticipantScreen token={token} view={await loadParticipantPage(token)} action={claimItems} />;
}
