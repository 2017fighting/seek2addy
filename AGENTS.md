# Seek2Addy 项目规范（AGENTS.md）

> 开发者与 AI 助手动手前必读。术语以 `GLOSSARY.md` 为准。

## 1. 项目是什么

部署在 Cloudflare Workers 上的协议翻译器：把 Bitwarden 的 **Addy.io 协议**请求（`POST /api/v1/aliases`）翻译成 **seek.li NodeSeek Mail API** 的建邮箱调用（`POST /openapi/v1/mailboxes`）。**Worker 不持有任何凭据**：Bitwarden 填的 seek.li API Key 随 `Authorization` 头原样转发。

## 2. 不可动摇的决策

1. **透传 API Key，零 secret**（`docs/adr/0001`）。不要加 `AUTH_TOKEN`、`SEEKLI_API_KEY` 或任何 KV；不要在日志里记录 `Authorization` 或请求体。
2. **仿真 Addy.io 协议**（`docs/adr/0002`）。只实现 Bitwarden 实际调用的创建接口；其余路径 404。
3. **响应必须带 `data` 包装**：Bitwarden 取 `json?.data?.email`，平铺返回 = 静默失败。
4. **错误体必须扁平** `{error: "<code>", message: "<text>"}`：Bitwarden 用 `error.toString()` 拼提示，seek.li 原生的 `{error:{code,message}}` 会显示成 `[object Object]`。
5. **CORS 必做**：Bitwarden Web Vault 浏览器直连；凭据走 header 不走 cookie，`Allow-Origin: *` 安全。

## 3. 契约速查

```
入站  POST {worker}/api/v1/aliases
      Authorization: Bearer sk_live_…（seek.li API Key）
      {"domain":"seek.li","description":"example.com"}      ← format / local_part 忽略
      201 {"data":{id,user_id,local_part,domain,email,description,created_at,…}}
      4xx/5xx {"error":"<code>","message":"<text>"}

出站  POST https://seek.li/openapi/v1/mailboxes
      Authorization: <入站原值>
      {"address":"<10位随机>@<domain>"}
      201 {"data":{"id":123,"address":"…","ownerId":…,"createdAt":"…"}}
      错误 {"error":{"code":"…","message":"…"}}
```

状态码映射：seek.li 4xx 透传；seek.li 5xx / 不合约 → 502 `UPSTREAM_ERROR`；超时 → 504 `UPSTREAM_TIMEOUT`；网络错误 → 504 `UPSTREAM_ERROR`。

## 4. 目录

```
src/index.ts       Worker 入口：路由、OPTIONS、兜底、一行访问日志
src/aliases.ts     POST /api/v1/aliases：解析 → 生成地址 → 转发 → 翻译
src/address.ts     品牌类型（Domain / LocalPart / EmailAddress / Authorization）的唯一产地
src/seekli.ts      出站客户端，返回判别联合 SeekliResult（不抛异常）
src/translate.ts   Mailbox → Alias；SeekliFailure → 扁平错误
src/response.ts    CORS 头 + json()
src/types.ts       全部类型；外部数据一律 unknown
test/              address / seekli / translate / e2e（直接调 worker.fetch，mock 全局 fetch）
```

## 5. 代码规范

- TypeScript strict + `noUncheckedIndexedAccess` + `exactOptionalPropertyTypes`；不写 `any`，不用 `as`，外部数据用 `isX` 类型守卫收窄；变体用 `kind` 判别联合并在 `default` 分支做 `never` 穷尽检查。
- 零运行时依赖；不引入框架（单路由用原生 fetch handler）。
- 文档、注释、错误 message 一律中文；commit 标题用 conventional 前缀 + 中文。
- 本地部分：`crypto.getRandomValues` + 拒绝采样，固定 10 位，字符集 `LOCAL_PART_CHARSET`（31 个字符，去掉 i/l/o/0/1）。禁止 `Math.random`。

## 6. 已知坑

1. seek.li **没有** domains 接口 → `domain` 只能来自 Bitwarden 手填，不要试图枚举。实测可用：`seek.li`、`nodeseek.org`。
2. seek.li 的 Mailbox **没有** description / name 字段 → `description` 只回显不落库。
3. seek.li 开发者文档页在 WAF 后面（curl 返回 468），OpenAPI 原文在浏览器里抓 `https://seek.li/api/openapi.json`；`/openapi/v1/*` API 路径本身放行。
4. addy.io 的 OpenAPI 在 `https://app.addy.io/docs/openapi.yaml`；Bitwarden 侧契约以 `libs/tools/generator/core/src/integration/addy-io.ts` 与 `libs/common/src/tools/integration/rpc/rest-client.ts` 为准。
5. 原项目注释声称字符集 32 个字符，实际 31 个（测试已覆盖）。

## 7. 验证

```bash
npm run check                 # tsc --noEmit + vitest（72 个用例）
npm run dev                   # 本地起服务，无需任何环境变量
curl -X POST http://localhost:8787/api/v1/aliases -H "Authorization: Bearer sk_live_..." \
  -H "Content-Type: application/json" -d '{"domain":"seek.li","description":"test"}'
```

上线前：用假 Key 确认 401、缺 domain 确认 400、OPTIONS 确认 CORS 头；再用真实 Key 在 Bitwarden 里生成一次并到 seek.li 后台确认邮箱已创建。

## 8. 提交

提交前确认；未经要求不主动 push。改动契约前先改 `docs/adr/` 与 README 的契约速查，再改代码。
