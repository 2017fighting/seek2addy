/**
 * 全局类型：入站（Addy.io 协议）/ 出站（NodeSeek Mail API）/ 响应体。
 * 外部数据一律 unknown，只在边界处用类型守卫收窄（address.ts、seekli.ts）。
 */

/** Worker 环境绑定。本项目刻意不配置任何 secret / var（docs/adr/0001）。 */
export type Env = Readonly<Record<string, never>>;

/* ---------- 品牌字符串：都是 string，但不能互相混用 ---------- */

/** 已校验的收件域名（小写、无尾部点）。只能由 parseDomain 产生。 */
export type Domain = string & { readonly __brand: "Domain" };

/** 已生成的本地部分（@ 前面那段）。只能由 generateLocalPart 产生。 */
export type LocalPart = string & { readonly __brand: "LocalPart" };

/** 含恰好一个 @ 的完整地址。只能由 buildAddress / seekli 响应解析产生。 */
export type EmailAddress = string & { readonly __brand: "EmailAddress" };

/** 入站 Authorization 头的原值（如 "Bearer sk_live_..."），原样转发给 seek.li。 */
export type Authorization = string & { readonly __brand: "Authorization" };

/* ---------- 入站：Addy.io 协议 POST /api/v1/aliases ---------- */

/** 已通过校验的入站请求。 */
export interface ParsedAliasRequest {
  domain: Domain;
  /** Bitwarden 传来的站点描述；seek.li 没有对应字段，只在响应里回显。 */
  description: string | null;
  authorization: Authorization;
}

/* ---------- 出站：NodeSeek Mail API ---------- */

/** seek.li 的 Mailbox，只声明读取的字段；缺失的字段以 null 表示。 */
export interface SeekliMailbox {
  id: number;
  address: EmailAddress;
  ownerId: number | null;
  createdAt: string | null;
}

/** 出站失败的三种形态，translate.ts 负责映射成入站错误。 */
export type SeekliFailure =
  /** seek.li 返回了非 2xx（status / code / message 原样带出） */
  | { kind: "api"; status: number; code: string; message: string }
  /** 请求没拿到响应：超时或网络错误 */
  | { kind: "unavailable"; reason: "timeout" | "network"; message: string }
  /** 2xx 但响应体不符合契约 */
  | { kind: "malformed"; message: string };

export type SeekliResult = { kind: "created"; mailbox: SeekliMailbox } | SeekliFailure;

/* ---------- 响应 ---------- */

/** addy.io 的 Alias 对象，即 POST /api/v1/aliases 成功响应里的 data。 */
export interface AddyIoAlias {
  id: string;
  user_id: string | null;
  aliasable_id: null;
  aliasable_type: null;
  local_part: string;
  extension: null;
  domain: string;
  email: string;
  active: true;
  pinned: false;
  description: string | null;
  from_name: null;
  attached_recipients_only: false;
  emails_forwarded: 0;
  emails_blocked: 0;
  emails_replied: 0;
  emails_sent: 0;
  recipients: [];
  labels: [];
  last_forwarded: null;
  last_blocked: null;
  last_replied: null;
  last_sent: null;
  created_at: string | null;
  updated_at: string | null;
  deleted_at: null;
}

export interface AddyIoAliasResponse {
  data: AddyIoAlias;
}

/**
 * 扁平错误体。Bitwarden 用 `error.toString()` 拼接提示，
 * seek.li 原生的嵌套 {error:{code,message}} 会显示成 [object Object]（docs/adr/0002）。
 */
export interface ErrorResponse {
  error: string;
  message: string;
}
