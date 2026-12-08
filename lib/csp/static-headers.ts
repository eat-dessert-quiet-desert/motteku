export const SECURITY_HEADERS = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "no-referrer" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];

/** proxy を通らないパスの CSP。描画しないので、表示を壊さない指令と、スクリプトを一切許さない指令だけ。 */
export const FIXED_CSP = {
  key: "Content-Security-Policy",
  value: "default-src 'none'; base-uri 'self'; object-src 'none'; frame-ancestors 'none'; form-action 'self'",
};

export const NOINDEX = { key: "X-Robots-Tag", value: "noindex, nofollow" };
