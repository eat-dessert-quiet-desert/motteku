import { receiveCspReport } from "../../../lib/csp/receive.ts";

/** CSP の違反の報告の受け口（`report-uri`。lib/csp/policy.ts の `CSP_REPORT_PATH`）。 */
export async function POST(request: Request): Promise<Response> {
  await receiveCspReport(request);
  return new Response(null, { status: 204 });
}
