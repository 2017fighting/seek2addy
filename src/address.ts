/**
 * 入站值的校验与地址生成：域名、描述、Authorization 头、本地部分、完整地址。
 * 品牌类型（Domain / LocalPart / EmailAddress / Authorization）只能在这里产生，下游拿到即信任。
 */
import type { Authorization, Domain, EmailAddress, LocalPart } from "./types";

/** 本地部分固定 10 位（约 50 bit 熵）。 */
export const LOCAL_PART_LENGTH = 10;

/** 去混淆字符集：去掉 i / l / o / 0 / 1（含大小写同形），共 31 个字符。 */
export const LOCAL_PART_CHARSET = "abcdefghjkmnpqrstuvwxyz23456789";

/** 域名语法：每段 1~63 字符、字母数字与连字符、顶级域纯字母 ≥2 位、总长 ≤253。 */
const DOMAIN_RE = /^(?=.{1,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;

/** 含恰好一个 @，两侧非空、无空白。 */
const EMAIL_RE = /^[^\s@]+@[^\s@]+$/;

const isDomain = (value: string): value is Domain => DOMAIN_RE.test(value);
const isLocalPart = (value: string): value is LocalPart => /^[a-z0-9]{1,64}$/.test(value);
export const isEmailAddress = (value: string): value is EmailAddress => EMAIL_RE.test(value);
const isAuthorization = (value: string): value is Authorization => value.length > 0;

/** 规范化并校验收件域名（trim + 小写）；非字符串或不合法返回 null。 */
export function parseDomain(input: unknown): Domain | null {
  if (typeof input !== "string") return null;
  const candidate = input.trim().toLowerCase();
  return isDomain(candidate) ? candidate : null;
}

/** Bitwarden 的 description：非字符串或空串一律视为未提供。 */
export function parseDescription(input: unknown): string | null {
  return typeof input === "string" && input.length > 0 ? input : null;
}

/** Authorization 头：只要求存在且非空，格式由 seek.li 裁决（原样透传，不解析）。 */
export function parseAuthorization(header: string | null): Authorization | null {
  if (header === null || header.trim() === "") return null;
  return isAuthorization(header) ? header : null;
}

/** [0, max) 的无偏随机整数：拒绝采样，避免 256 不能被 max 整除时的取模偏差。 */
function randomIndex(max: number): number {
  const limit = 256 - (256 % max);
  const buf = new Uint8Array(1);
  for (;;) {
    crypto.getRandomValues(buf);
    const byte = buf[0];
    if (byte !== undefined && byte < limit) return byte % max;
  }
}

/** 生成随机本地部分，字符取自 LOCAL_PART_CHARSET。 */
export function generateLocalPart(length = LOCAL_PART_LENGTH): LocalPart {
  let value = "";
  for (let i = 0; i < length; i++) value += LOCAL_PART_CHARSET.charAt(randomIndex(LOCAL_PART_CHARSET.length));
  return isLocalPart(value) ? value : impossible("生成的本地部分不合法");
}

/** 拼出完整地址。 */
export function buildAddress(parts: { localPart: LocalPart; domain: Domain }): EmailAddress {
  const value = `${parts.localPart}@${parts.domain}`;
  return isEmailAddress(value) ? value : impossible("拼出的地址不合法");
}

/** 按 @ 拆分地址。EmailAddress 保证恰好一个 @，所以这里是全函数。 */
export function splitAddress(address: EmailAddress): { localPart: string; domain: string } {
  const at = address.indexOf("@");
  return { localPart: address.slice(0, at), domain: address.slice(at + 1) };
}

function impossible(message: string): never {
  throw new Error(message);
}
