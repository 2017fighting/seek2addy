/**
 * seek.li 客户端：POST /openapi/v1/mailboxes。
 * 失败不抛异常，返回判别联合 SeekliFailure，由 translate.ts 映射成入站错误。
 * 入站的 Authorization 头原样转发；本模块（以及整个 Worker）不持有任何凭据。
 */
import { isEmailAddress } from "./address";
import type { Authorization, EmailAddress, SeekliFailure, SeekliMailbox, SeekliResult } from "./types";

export const SEEKLI_BASE_URL = "https://seek.li/openapi/v1";
export const SEEKLI_TIMEOUT_MS = 10_000;

export interface SeekliClient {
  createMailbox(input: { address: EmailAddress; authorization: Authorization }): Promise<SeekliResult>;
}

export interface SeekliClientOptions {
  /** 默认 https://seek.li/openapi/v1 */
  baseUrl?: string;
  /** 默认 10 秒 */
  timeoutMs?: number;
  /** 默认运行时的全局 fetch；测试注入用 */
  fetchImpl?: typeof fetch;
}

export function createSeekliClient(options: SeekliClientOptions = {}): SeekliClient {
  const baseUrl = options.baseUrl ?? SEEKLI_BASE_URL;
  const timeoutMs = options.timeoutMs ?? SEEKLI_TIMEOUT_MS;

  async function readBody(res: Response): Promise<unknown> {
    try {
      return await res.json();
    } catch {
      return null;
    }
  }

  return {
    async createMailbox({ address, authorization }) {
      const fetchImpl = options.fetchImpl ?? globalThis.fetch;
      let res: Response;
      try {
        res = await fetchImpl(`${baseUrl}/mailboxes`, {
          method: "POST",
          headers: {
            Authorization: authorization,
            "Content-Type": "application/json",
            Accept: "application/json",
          },
          body: JSON.stringify({ address }),
          signal: AbortSignal.timeout(timeoutMs),
        });
      } catch (e) {
        return isTimeout(e)
          ? { kind: "unavailable", reason: "timeout", message: `seek.li 请求超时（>${timeoutMs}ms）` }
          : { kind: "unavailable", reason: "network", message: `seek.li 网络错误：${describe(e)}` };
      }

      const body = await readBody(res);
      if (!res.ok) {
        const { code, message } = readError(body, res.status);
        return { kind: "api", status: res.status, code, message };
      }
      const mailbox = parseMailbox(body);
      return mailbox === null
        ? { kind: "malformed", message: "seek.li 成功响应缺少 data.address" }
        : { kind: "created", mailbox };
    },
  };
}

/** AbortSignal.timeout 抛出的是 name 为 TimeoutError 的 DOMException；按结构判断以兼容各运行时。 */
function isTimeout(e: unknown): boolean {
  return typeof e === "object" && e !== null && "name" in e && e.name === "TimeoutError";
}

function describe(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

/** 从 seek.li 的错误体 {error:{code,message}} 提取字符串；结构不全时用兜底值。 */
function readError(body: unknown, status: number): { code: string; message: string } {
  const error = typeof body === "object" && body !== null && "error" in body ? body.error : undefined;
  const code =
    typeof error === "object" && error !== null && "code" in error && typeof error.code === "string"
      ? error.code
      : `HTTP_${status}`;
  const message =
    typeof error === "object" && error !== null && "message" in error && typeof error.message === "string"
      ? error.message
      : `seek.li 请求失败（HTTP ${status}）`;
  return { code, message };
}

/** 解析 2xx 响应里的 Mailbox；不符合契约返回 null。 */
function parseMailbox(body: unknown): SeekliMailbox | null {
  if (typeof body !== "object" || body === null || !("data" in body)) return null;
  const data = body.data;
  if (typeof data !== "object" || data === null || !("id" in data) || !("address" in data)) return null;
  if (typeof data.id !== "number" || typeof data.address !== "string") return null;
  if (!isEmailAddress(data.address)) return null;
  return {
    id: data.id,
    address: data.address,
    ownerId: "ownerId" in data && typeof data.ownerId === "number" ? data.ownerId : null,
    createdAt: "createdAt" in data && typeof data.createdAt === "string" ? data.createdAt : null,
  };
}
