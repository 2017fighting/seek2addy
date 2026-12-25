import { describe, expect, it } from "vitest";
import { buildAddress, generateLocalPart, parseDomain } from "../src/address";
import { mailboxToAlias, seekliFailureToResponse } from "../src/translate";
import type { SeekliFailure, SeekliMailbox } from "../src/types";

function mailbox(overrides: Partial<SeekliMailbox> = {}): SeekliMailbox {
  const domain = parseDomain("seek.li");
  if (domain === null) throw new Error("unreachable");
  return {
    id: 12345,
    address: buildAddress({ localPart: generateLocalPart(), domain }),
    ownerId: 77,
    createdAt: "2026-12-25T10:33:31Z",
    ...overrides,
  };
}

describe("mailboxToAlias", () => {
  it("映射成完整的 addy.io alias 对象", () => {
    const m = mailbox();
    const alias = mailboxToAlias(m, "example.com");
    const at = m.address.indexOf("@");
    expect(alias).toEqual({
      id: "12345",
      user_id: "77",
      aliasable_id: null,
      aliasable_type: null,
      local_part: m.address.slice(0, at),
      extension: null,
      domain: "seek.li",
      email: m.address,
      active: true,
      pinned: false,
      description: "example.com",
      from_name: null,
      attached_recipients_only: false,
      emails_forwarded: 0,
      emails_blocked: 0,
      emails_replied: 0,
      emails_sent: 0,
      recipients: [],
      labels: [],
      last_forwarded: null,
      last_blocked: null,
      last_replied: null,
      last_sent: null,
      created_at: "2026-12-25T10:33:31Z",
      updated_at: "2026-12-25T10:33:31Z",
      deleted_at: null,
    });
  });

  it("ownerId / createdAt / description 缺失时为 null，不编造", () => {
    const alias = mailboxToAlias(mailbox({ ownerId: null, createdAt: null }), null);
    expect(alias.user_id).toBeNull();
    expect(alias.created_at).toBeNull();
    expect(alias.updated_at).toBeNull();
    expect(alias.description).toBeNull();
  });
});

describe("seekliFailureToResponse", () => {
  type Case = [failure: SeekliFailure, status: number, error: string, message: string];

  const passthrough: Case[] = [
    [{ kind: "api", status: 401, code: "UNAUTHORIZED", message: "无效的 API Key" }, 401, "UNAUTHORIZED", "无效的 API Key"],
    [{ kind: "api", status: 400, code: "INVALID_ADDRESS", message: "地址不可用" }, 400, "INVALID_ADDRESS", "地址不可用"],
    [{ kind: "api", status: 429, code: "HTTP_429", message: "API Key 请求频率超限" }, 429, "HTTP_429", "API Key 请求频率超限"],
  ];
  it.each(passthrough)("seek.li 4xx 透传 %j", (failure, status, error, message) => {
    expect(seekliFailureToResponse(failure)).toEqual({ status, body: { error, message } });
  });

  const wrapped: Case[] = [
    [{ kind: "api", status: 500, code: "INTERNAL", message: "boom" }, 502, "UPSTREAM_ERROR", "seek.li 服务端错误（HTTP 500）：boom"],
    [{ kind: "api", status: 302, code: "HTTP_302", message: "seek.li 请求失败（HTTP 302）" }, 502, "UPSTREAM_ERROR", "seek.li 服务端错误（HTTP 302）：seek.li 请求失败（HTTP 302）"],
    [{ kind: "unavailable", reason: "timeout", message: "seek.li 请求超时（>10000ms）" }, 504, "UPSTREAM_TIMEOUT", "seek.li 请求超时（>10000ms）"],
    [{ kind: "unavailable", reason: "network", message: "seek.li 网络错误：fetch failed" }, 504, "UPSTREAM_ERROR", "seek.li 网络错误：fetch failed"],
    [{ kind: "malformed", message: "seek.li 成功响应缺少 data.address" }, 502, "UPSTREAM_ERROR", "seek.li 成功响应缺少 data.address"],
  ];
  it.each(wrapped)("非 4xx 失败映射 %j", (failure, status, error, message) => {
    expect(seekliFailureToResponse(failure)).toEqual({ status, body: { error, message } });
  });
});
