/**
 * 协议翻译：Mailbox → Addy.io Alias；出站失败 → 扁平错误体（含状态码映射）。
 */
import { splitAddress } from "./address";
import type { AddyIoAlias, ErrorResponse, SeekliFailure, SeekliMailbox } from "./types";

/** Mailbox → addy.io 的 Alias 对象。description 来自入站请求（seek.li 无此字段，不落库）。 */
export function mailboxToAlias(mailbox: SeekliMailbox, description: string | null): AddyIoAlias {
  const { localPart, domain } = splitAddress(mailbox.address);
  return {
    id: String(mailbox.id),
    user_id: mailbox.ownerId === null ? null : String(mailbox.ownerId),
    aliasable_id: null,
    aliasable_type: null,
    local_part: localPart,
    extension: null,
    domain,
    email: mailbox.address,
    active: true,
    pinned: false,
    description,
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
    created_at: mailbox.createdAt,
    updated_at: mailbox.createdAt,
    deleted_at: null,
  };
}

export interface MappedError {
  status: number;
  body: ErrorResponse;
}

/**
 * 状态码映射：
 * - seek.li 4xx：状态码与 error.code / message 透传，Bitwarden 据此提示"token 无效"等
 * - seek.li 5xx 及其他非 4xx 失败：502
 * - 超时 / 网络错误：504（可重试）
 * - 2xx 但响应体不合约：502
 */
export function seekliFailureToResponse(failure: SeekliFailure): MappedError {
  switch (failure.kind) {
    case "api":
      return failure.status >= 400 && failure.status < 500
        ? { status: failure.status, body: { error: failure.code, message: failure.message } }
        : upstreamError(502, `seek.li 服务端错误（HTTP ${failure.status}）：${failure.message}`);
    case "unavailable":
      return failure.reason === "timeout"
        ? { status: 504, body: { error: "UPSTREAM_TIMEOUT", message: failure.message } }
        : upstreamError(504, failure.message);
    case "malformed":
      return upstreamError(502, failure.message);
    default: {
      const _exhaustive: never = failure;
      return _exhaustive;
    }
  }
}

function upstreamError(status: number, message: string): MappedError {
  return { status, body: { error: "UPSTREAM_ERROR", message } };
}
