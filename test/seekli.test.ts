import { describe, expect, it, vi } from "vitest";
import { buildAddress, generateLocalPart, parseAuthorization, parseDomain } from "../src/address";
import { SEEKLI_BASE_URL, createSeekliClient } from "../src/seekli";
import type { Authorization, EmailAddress } from "../src/types";

const AUTHORIZATION = "Bearer sk_live_test_key";

function authorization(): Authorization {
  const value = parseAuthorization(AUTHORIZATION);
  if (value === null) throw new Error("unreachable");
  return value;
}

function emailAddress(): EmailAddress {
  const domain = parseDomain("seek.li");
  if (domain === null) throw new Error("unreachable");
  return buildAddress({ localPart: generateLocalPart(8), domain });
}

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

function setup() {
  const fetchMock = vi.fn<typeof fetch>();
  const client = createSeekliClient({ fetchImpl: fetchMock });
  return { fetchMock, client };
}

describe("createSeekliClient.createMailbox", () => {
  it("成功：POST /mailboxes，Authorization 原样转发，body 只有 address", async () => {
    const address = emailAddress();
    const { fetchMock, client } = setup();
    fetchMock.mockResolvedValue(jsonResponse(201, { data: { id: 42, address, domainId: 6, createdAt: "2026-12-25T10:33:31Z" } }));

    const result = await client.createMailbox({ address, authorization: authorization() });

    expect(result).toEqual({
      kind: "created",
      mailbox: { id: 42, address, ownerId: null, createdAt: "2026-12-25T10:33:31Z" },
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe(`${SEEKLI_BASE_URL}/mailboxes`);
    expect(init?.method).toBe("POST");
    expect(new Headers(init?.headers).get("Authorization")).toBe(AUTHORIZATION);
    expect(new Headers(init?.headers).get("Content-Type")).toBe("application/json");
    expect(JSON.parse(String(init?.body))).toEqual({ address });
    expect(init?.signal).toBeInstanceOf(AbortSignal);
  });

  it("成功响应带 ownerId / createdAt 时保留", async () => {
    const address = emailAddress();
    const { fetchMock, client } = setup();
    fetchMock.mockResolvedValue(
      jsonResponse(200, { data: { id: 7, address, ownerId: 99, createdAt: "2026-01-02T03:04:05Z", ignored: true } }),
    );
    const result = await client.createMailbox({ address, authorization: authorization() });
    expect(result.kind === "created" && result.mailbox).toEqual({ id: 7, address, ownerId: 99, createdAt: "2026-01-02T03:04:05Z" });
  });

  it("seek.li 401：status / code / message 原样带出", async () => {
    const { fetchMock, client } = setup();
    fetchMock.mockResolvedValue(jsonResponse(401, { error: { code: "UNAUTHORIZED", message: "无效的 API Key" } }));
    const result = await client.createMailbox({ address: emailAddress(), authorization: authorization() });
    expect(result).toEqual({ kind: "api", status: 401, code: "UNAUTHORIZED", message: "无效的 API Key" });
  });

  it("seek.li 429 且错误体缺 code：code 兜底为 HTTP_429", async () => {
    const { fetchMock, client } = setup();
    fetchMock.mockResolvedValue(jsonResponse(429, { error: { message: "API Key 请求频率超限" } }));
    const result = await client.createMailbox({ address: emailAddress(), authorization: authorization() });
    expect(result).toEqual({ kind: "api", status: 429, code: "HTTP_429", message: "API Key 请求频率超限" });
  });

  it("seek.li 500 且错误体不是 JSON：code / message 兜底", async () => {
    const { fetchMock, client } = setup();
    fetchMock.mockResolvedValue(new Response("<html>bad gateway</html>", { status: 502 }));
    const result = await client.createMailbox({ address: emailAddress(), authorization: authorization() });
    expect(result).toEqual({ kind: "api", status: 502, code: "HTTP_502", message: "seek.li 请求失败（HTTP 502）" });
  });

  it("超时：reason = timeout", async () => {
    const { fetchMock, client } = setup();
    fetchMock.mockRejectedValue(new DOMException("The operation was aborted due to timeout", "TimeoutError"));
    const result = await client.createMailbox({ address: emailAddress(), authorization: authorization() });
    expect(result.kind === "unavailable" && result.reason).toBe("timeout");
  });

  it("网络错误：reason = network", async () => {
    const { fetchMock, client } = setup();
    fetchMock.mockRejectedValue(new TypeError("fetch failed"));
    const result = await client.createMailbox({ address: emailAddress(), authorization: authorization() });
    expect(result.kind === "unavailable" && result.reason).toBe("network");
  });

  it.each([
    [{ data: {} }],
    [{ data: { id: 1, address: "no-at-sign" } }],
    [{ data: { id: "1", address: "a@seek.li" } }],
    [{}],
    [null],
  ])("2xx 但响应体不合约 %j → malformed", async (body) => {
    const { fetchMock, client } = setup();
    fetchMock.mockResolvedValue(jsonResponse(200, body));
    const result = await client.createMailbox({ address: emailAddress(), authorization: authorization() });
    expect(result.kind).toBe("malformed");
  });

  it("baseUrl 可覆盖", async () => {
    const fetchMock = vi.fn<typeof fetch>();
    fetchMock.mockResolvedValue(jsonResponse(201, { data: { id: 1, address: "a@seek.li" } }));
    const client = createSeekliClient({ fetchImpl: fetchMock, baseUrl: "http://localhost:9999/openapi/v1" });
    await client.createMailbox({ address: emailAddress(), authorization: authorization() });
    expect(fetchMock.mock.calls[0]?.[0]).toBe("http://localhost:9999/openapi/v1/mailboxes");
  });
});
