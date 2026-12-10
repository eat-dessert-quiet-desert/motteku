import { env } from "cloudflare:workers";
import { requestNonce } from "../../lib/csp/request-nonce.ts";
import { connection } from "next/server";
import { newLinkToken } from "../../lib/access/link-token.ts";
import { createSheet } from "../../lib/sheets/actions.ts";
import { CreateScreen } from "../../components/sheets/CreateScreen.tsx";

export default async function CreatePage() {
  await connection();
  return (
    <CreateScreen
      action={createSheet}
      intent={newLinkToken()}
      siteKey={env.APP_ENV === "production" ? env.TURNSTILE_SITE_KEY : ""}
      nonce={await requestNonce()}
    />
  );
}
