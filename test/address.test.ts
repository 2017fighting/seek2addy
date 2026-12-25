import { describe, expect, it } from "vitest";
import {
  LOCAL_PART_CHARSET,
  LOCAL_PART_LENGTH,
  buildAddress,
  generateLocalPart,
  parseAuthorization,
  parseDescription,
  parseDomain,
  splitAddress,
} from "../src/address";
import type { Domain } from "../src/types";

function domain(): Domain {
  const value = parseDomain("seek.li");
  if (value === null) throw new Error("unreachable: seek.li 应是合法域名");
  return value;
}

describe("generateLocalPart", () => {
  it("固定长度且只含字符集内的字符", () => {
    for (let i = 0; i < 200; i++) {
      const localPart = generateLocalPart();
      expect(localPart).toHaveLength(LOCAL_PART_LENGTH);
      expect([...localPart].every((c) => LOCAL_PART_CHARSET.includes(c))).toBe(true);
    }
  });

  it("字符集 31 个不重复字符，且不含易混淆的 i / l / o / 0 / 1", () => {
    expect(new Set(LOCAL_PART_CHARSET).size).toBe(LOCAL_PART_CHARSET.length);
    expect(LOCAL_PART_CHARSET).toHaveLength(31);
    expect(LOCAL_PART_CHARSET).not.toMatch(/[0O1lIilo]/);
  });

  it("连续生成 1000 个互不相同", () => {
    const parts = new Set(Array.from({ length: 1000 }, () => generateLocalPart()));
    expect(parts.size).toBe(1000);
  });
});

describe("parseDomain", () => {
  it.each(["seek.li", "nodeseek.org", "  Seek.li  ", "Mail.Example.COM", "xn--fsq.com", "a-1.example-hello.io"])(
    "接受 %j 并规范化",
    (input) => {
      expect(parseDomain(input)).toBe(input.trim().toLowerCase());
    },
  );

  it.each([
    undefined,
    null,
    42,
    "",
    "   ",
    "seek", // 没有点
    "a.b", // 顶级域只有 1 位
    "seek.li.", // 尾部点
    "-bad.com", // 段以 - 开头
    "bad-.com", // 段以 - 结尾
    "seek .li", // 空白
    "seek.li/x", // 路径
    "seek@li", // @
    "https://seek.li", // 带 scheme
    "x".repeat(64) + ".com", // 段超 63
  ])("拒绝 %j", (input) => {
    expect(parseDomain(input)).toBeNull();
  });
});

describe("parseAuthorization / parseDescription", () => {
  it("Authorization 原样返回，不解析、不改写", () => {
    expect(parseAuthorization("Bearer sk_live_abc")).toBe("Bearer sk_live_abc");
    expect(parseAuthorization("bearer whatever")).toBe("bearer whatever");
  });

  it("Authorization 缺失或全空白返回 null", () => {
    expect(parseAuthorization(null)).toBeNull();
    expect(parseAuthorization("")).toBeNull();
    expect(parseAuthorization("   ")).toBeNull();
  });

  it("description 非字符串或空串视为未提供", () => {
    expect(parseDescription("example.com")).toBe("example.com");
    expect(parseDescription("")).toBeNull();
    expect(parseDescription(undefined)).toBeNull();
    expect(parseDescription(42)).toBeNull();
  });
});

describe("buildAddress / splitAddress", () => {
  it("拼接与拆分互逆", () => {
    const localPart = generateLocalPart();
    const address = buildAddress({ localPart, domain: domain() });
    expect(address).toBe(`${localPart}@seek.li`);
    expect(splitAddress(address)).toEqual({ localPart, domain: "seek.li" });
  });
});
