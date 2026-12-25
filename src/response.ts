/**
 * HTTP 响应工具：统一 CORS 头与 JSON 构造。
 * CORS 必做：Bitwarden Web Vault 是浏览器直连（docs/adr/0002）。
 * 凭据走 Authorization 头而非 cookie，所以 Allow-Origin 用 * 是安全的。
 */
export const CORS_HEADERS: Readonly<Record<string, string>> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Authorization, Content-Type",
  "Access-Control-Max-Age": "86400",
};

/** 构造带 CORS 头的 JSON 响应。 */
export function json(body: unknown, status: number): Response {
  return Response.json(body, { status, headers: CORS_HEADERS });
}
