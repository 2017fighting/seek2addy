/**
 * POST /api/v1/aliases —— 唯一的入站端点（Addy.io 协议）。
 * 解析请求 → 生成地址 → 转发到 seek.li → 翻译响应。
 */
import { buildAddress, generateLocalPart, parseAuthorization, parseDescription, parseDomain } from "./address";
import { json } from "./response";
import type { SeekliClient } from "./seekli";
import { mailboxToAlias, seekliFailureToResponse } from "./translate";
import type { AddyIoAliasResponse, ErrorResponse, ParsedAliasRequest, SeekliFailure } from "./types";

export interface HandlerEnv {
  seekli: SeekliClient;
}

type InboundResult =
  | { kind: "ok"; request: ParsedAliasRequest }
  | { kind: "rejected"; status: 400 | 401; body: ErrorResponse };

export async function handleCreateAlias(request: Request, env: HandlerEnv): Promise<Response> {
  const inbound = await parseAliasRequest(request);
  if (inbound.kind === "rejected") return json(inbound.body, inbound.status);

  const { domain, description, authorization } = inbound.request;
  const address = buildAddress({ localPart: generateLocalPart(), domain });
  const result = await env.seekli.createMailbox({ address, authorization });

  if (result.kind !== "created") {
    console.warn(JSON.stringify({ msg: "seek.li 创建邮箱失败", path: "/api/v1/aliases", ...failureLog(result) }));
    const { status, body } = seekliFailureToResponse(result);
    return json(body, status);
  }

  return json({ data: mailboxToAlias(result.mailbox, description) } satisfies AddyIoAliasResponse, 201);
}

async function parseAliasRequest(request: Request): Promise<InboundResult> {
  // 先查 Authorization：Bitwarden 填错 Key 时最有用的提示就是 401
  const authorization = parseAuthorization(request.headers.get("Authorization"));
  if (authorization === null) {
    return {
      kind: "rejected",
      status: 401,
      body: { error: "UNAUTHORIZED", message: "缺少 Authorization 头；Bitwarden 的 API Access Token 应填 seek.li API Key" },
    };
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return badRequest("请求体不是合法 JSON");
  }
  if (typeof body !== "object" || body === null) return badRequest("请求体必须是 JSON 对象");

  const domain = parseDomain("domain" in body ? body.domain : undefined);
  if (domain === null) return badRequest("缺少或非法的 domain 字段（收件域名，如 seek.li）");

  return {
    kind: "ok",
    request: {
      domain,
      description: parseDescription("description" in body ? body.description : undefined),
      authorization,
    },
  };
}

function badRequest(message: string): InboundResult {
  return { kind: "rejected", status: 400, body: { error: "BAD_REQUEST", message } };
}

/** 失败日志只带种类与 seek.li 返回的状态/错误码；Authorization 永不进日志。 */
function failureLog(failure: SeekliFailure): Record<string, unknown> {
  switch (failure.kind) {
    case "api":
      return { kind: failure.kind, status: failure.status, code: failure.code };
    case "unavailable":
      return { kind: failure.kind, reason: failure.reason };
    case "malformed":
      return { kind: failure.kind };
    default: {
      const _exhaustive: never = failure;
      return _exhaustive;
    }
  }
}
