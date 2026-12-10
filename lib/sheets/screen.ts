import type { ActionState } from "../access/action-state.ts";
import type { ParticipantPage } from "./participant-page.ts";
import type { OrganizerView } from "./queries.ts";

export type SheetScreen =
  | { kind: "create"; intent: string; siteKey: string }
  | { kind: "organize"; token: string; view: OrganizerView }
  | { kind: "participate"; token: string; view: ParticipantPage };

export type ScreenReply = { location: string } | { state: ActionState; screen?: SheetScreen };
