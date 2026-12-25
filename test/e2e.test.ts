/**
 * 端到端：直接调用 Worker 的 fetch handler，mock 全局 fetch 充当 seek.li。
 * 覆盖 Bitwarden 实际会走的每条路径，以及 CORS / 404。
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../src/index";
import { LOCAL_PART_LENGTH } from "../src/address";
import { CORS_HEADERS } from "../src/response";
import { SEEKLI_BASE_URL } from "../src/seekli";
import type { AddyIoAliasResponse, ErrorResponse } from "../src/types";

const AUTHORIZATION = "Bearer sk_live_e2e";

const ctx: Parameters<typeof worker.fetch>[2] = { waitUntil: () => {}, passThroughOnException: () => {} };
const fetchMock = vi.fn<typeof fetch>();

/** 收集 Worker 的全部日志输出，用于断言 Authorization 永不进日志。 */
const logs: unknown[][] = [];
function recordLog(_prefix?: unknown, ...args: unknown[]): void {
  logs.push(args);
}

function call(method: string, path = "/api/v1/aliases", init: RequestInit = {}): Promise<Response> {
  return worker.fetch(new Request(`https://seek2addy.example.workers.dev${path}`, { method, ...init }), {}, ctx);
}

function post(body: string, headers: Record<string, string> = {}): Promise<Response> {
  return call("POST", "/api/v1/aliases", { body, headers: { "Content-Type": "application/json", ...headers } });
}

function seekliJson(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

/** seek.li 成功响应：address 原样回显收到的 address */
function seekliCreated(): Response {
  const [url, init] = fetchMock.mock.calls.at(-1) ?? [];
  expect(String(url)).toBe(`${SEEKLI_BASE_URL}/mailboxes`);
  const { address } = JSON.parse(String(init?.body)) as { address: string };
  return seekliJson(201, { data: { id: 12345, address, domainId: 6, createdAt: "2026-12-25T10:33:31Z" } });
}

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  logs.length = 0;
  vi.spyOn(console, "log").mockImplementation(recordLog);
  vi.spyOn(console, "warn").mockImplementation(recordLog);
  vi.spyOn(console, "error").mockImplementation(recordLog);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  fetchMock.mockReset();
});

describe("日志", () => {
  it("成功与失败路径的日志都不包含 Authorization / API Key", async () => {
    fetchMock.mockResolvedValueOnce(seekliJson(201, { data: { id: 1, address: "abcdefghj2@seek.li" } }));
    fetchMock.mockResolvedValueOnce(seekliJson(401, { error: { code: "UNAUTHORIZED", message: "无效的 API Key" } }));
    fetchMock.mockResolvedValueOnce(seekliJson(201, { data: { id: 1, address: "abcdefghj2@seek.li" } }));
    await post(JSON.stringify({ domain: "seek.li" }), { Authorization: AUTHORIZATION });
    await post(JSON.stringify({ domain: "seek.li" }), { Authorization: AUTHORIZATION });
    await post(JSON.stringify({ domain: "seek.li" }));

    expect(logs.length).toBeGreaterThan(0);
    expect(JSON.stringify(logs)).not.toContain("sk_live_e2e");
    expect(JSON.stringify(logs)).not.toContain("Bearer");
  });
});

describe("路由与 CORS", () => {
  it("OPTIONS 预检：204 + CORS 头", async () => {
    const res = await call("OPTIONS");
    expect(res.status).toBe(204);
    for (const [name, value] of Object.entries(CORS_HEADERS)) expect(res.headers.get(name)).toBe(value);
  });

  it.each([
    ["GET", "/api/v1/aliases"],
    ["POST", "/api/v1/domain-options"],
    ["POST", "/"],
  ])("%s %s → 404 JSON", async (method, path) => {
    const res = await call(method, path);
    expect(res.status).toBe(404);
    expect(((await res.json()) as ErrorResponse).error).toBe("NOT_FOUND");
    expect(res.headers.get("Access-Control-Allow-Origin")).toBe("*");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("入站校验", () => {
  it("缺少 Authorization → 401，不请求 seek.li", async () => {
    const res = await post(JSON.stringify({ domain: "seek.li" }));
    expect(res.status).toBe(401);
    expect(((await res.json()) as ErrorResponse).error).toBe("UNAUTHORIZED");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each(["", "not json", "[1,2,3]", '"string"'])("请求体 %j → 400", async (body) => {
    const res = await post(body, { Authorization: AUTHORIZATION });
    expect(res.status).toBe(400);
    expect(((await res.json()) as ErrorResponse).error).toBe("BAD_REQUEST");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    [{ description: "x" }],
    [{ domain: "" }],
    [{ domain: "not a domain" }],
    [{ domain: 42 }],
  ])("请求体 %j → 400 缺少或非法的 domain", async (body) => {
    const res = await post(JSON.stringify(body), { Authorization: AUTHORIZATION });
    expect(res.status).toBe(400);
    expect(((await res.json()) as ErrorResponse).error).toBe("BAD_REQUEST");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("创建成功", () => {
  it("201：完整 alias 对象、CORS 头、Authorization 原样转发", async () => {
    fetchMock.mockImplementation(async () => seekliCreated());

    const res = await post(JSON.stringify({ domain: "seek.li", description: "example.com" }), { Authorization: AUTHORIZATION });

    expect(res.status).toBe(201);
    expect(res.headers.get("Access-Control-Allow-Origin")).toBe("*");
    expect(res.headers.get("Content-Type")).toContain("application/json");

    const { data } = (await res.json()) as AddyIoAliasResponse;
    expect(data.email).toMatch(new RegExp(`^[a-z0-9]{${LOCAL_PART_LENGTH}}@seek\\.li$`));
    expect(data.local_part).toBe(data.email.slice(0, LOCAL_PART_LENGTH));
    expect(data.domain).toBe("seek.li");
    expect(data.id).toBe("12345");
    expect(data.user_id).toBeNull();
    expect(data.description).toBe("example.com");
    expect(data.active).toBe(true);
    expect(data.created_at).toBe("2026-12-25T10:33:31Z");
    expect(data).not.toHaveProperty("ownerId");

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [, init] = fetchMock.mock.calls[0] ?? [];
    expect(new Headers(init?.headers).get("Authorization")).toBe(AUTHORIZATION);
  });

  it("domain 规范化为小写；忽略 format / local_part", async () => {
    fetchMock.mockImplementation(async () => seekliCreated());
    const res = await post(JSON.stringify({ domain: " Seek.LI ", format: "custom", local_part: "hello" }), { Authorization: AUTHORIZATION });
    expect(res.status).toBe(201);
    const { data } = (await res.json()) as AddyIoAliasResponse;
    expect(data.email.endsWith("@seek.li")).toBe(true);
    expect(data.email.startsWith("hello@")).toBe(false);
    expect(data.description).toBeNull();
  });
});

describe("seek.li 失败透传", () => {
  it("seek.li 401 → 401，error 是字符串而不是对象（Bitwarden 会显示 [object Object]）", async () => {
    fetchMock.mockResolvedValue(seekliJson(401, { error: { code: "UNAUTHORIZED", message: "无效的 API Key" } }));
    const res = await post(JSON.stringify({ domain: "seek.li" }), { Authorization: AUTHORIZATION });
    expect(res.status).toBe(401);
    const body = (await res.json()) as Record<string, unknown>;
    expect(typeof body.error).toBe("string");
    expect(body).toEqual({ error: "UNAUTHORIZED", message: "无效的 API Key" });
  });

  it("seek.li 429 → 429", async () => {
    fetchMock.mockResolvedValue(seekliJson(429, { error: { code: "RATE_LIMITED", message: "API Key 请求频率超限" } }));
    const res = await post(JSON.stringify({ domain: "seek.li" }), { Authorization: AUTHORIZATION });
    expect(res.status).toBe(429);
    expect(((await res.json()) as ErrorResponse).error).toBe("RATE_LIMITED");
  });

  it("seek.li 500 → 502 UPSTREAM_ERROR", async () => {
    fetchMock.mockResolvedValue(new Response("boom", { status: 500 }));
    const res = await post(JSON.stringify({ domain: "seek.li" }), { Authorization: AUTHORIZATION });
    expect(res.status).toBe(502);
    expect(((await res.json()) as ErrorResponse).error).toBe("UPSTREAM_ERROR");
  });

  it("seek.li 超时 → 504 UPSTREAM_TIMEOUT", async () => {
    fetchMock.mockRejectedValue(new DOMException("aborted", "TimeoutError"));
    const res = await post(JSON.stringify({ domain: "seek.li" }), { Authorization: AUTHORIZATION });
    expect(res.status).toBe(504);
    expect(((await res.json()) as ErrorResponse).error).toBe("UPSTREAM_TIMEOUT");
  });

  it("seek.li 2xx 但不合约 → 502", async () => {
    fetchMock.mockResolvedValue(seekliJson(200, { data: {} }));
    const res = await post(JSON.stringify({ domain: "seek.li" }), { Authorization: AUTHORIZATION });
    expect(res.status).toBe(502);
    expect(((await res.json()) as ErrorResponse).error).toBe("UPSTREAM_ERROR");
  });
});
