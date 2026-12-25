/**
 * Worker 入口：路由 + CORS 预检 + 全局兜底 + 一行访问日志。
 * 零状态、零 secret：seek.li API Key 由 Bitwarden 携带，原样透传（docs/adr/0001）。
 */
import { handleCreateAlias } from "./aliases";
import { CORS_HEADERS, json } from "./response";
import { createSeekliClient } from "./seekli";
import type { Env, ErrorResponse } from "./types";

const seekli = createSeekliClient();

/** Worker 不用到 ctx；收窄为 Pick，测试可传入最小对象而无需断言。 */
type FetchCtx = Pick<ExecutionContext, "waitUntil" | "passThroughOnException">;

const worker = {
  async fetch(request: Request, _env: Env, _ctx: FetchCtx): Promise<Response> {
    const { method } = request;
    const path = new URL(request.url).pathname;

    // CORS 预检（Bitwarden Web Vault 浏览器直连）
    if (method === "OPTIONS") return new Response(null, { status: 204, headers: CORS_HEADERS });

    let response: Response;
    try {
      response =
        method === "POST" && path === "/api/v1/aliases"
          ? await handleCreateAlias(request, { seekli })
          : json({ error: "NOT_FOUND", message: "Not Found" } satisfies ErrorResponse, 404);
    } catch (e) {
      console.error(JSON.stringify({ msg: "unhandled error", method, path, error: e instanceof Error ? e.message : String(e) }));
      response = json({ error: "INTERNAL", message: "内部错误" } satisfies ErrorResponse, 500);
    }

    // 访问日志只有 method / path / status
    console.log(JSON.stringify({ method, path, status: response.status }));
    return response;
  },
} satisfies ExportedHandler<Env>;

export default worker;
