# Seek2Addy

把 Bitwarden（以 Addy.io 协议）发出的"创建别名"请求，翻译成 seek.li（NodeSeek 邮箱）的"创建邮箱"调用。本词汇表统一三方术语，避免同一个词在三个系统里各有所指。

## Language

### 三方系统

**Bitwarden**：
密码管理器；其用户名生成器内置对多家别名服务的集成，本项目中是唯一的入站调用方。
_Avoid_：客户端、BW

**Forwarder**：
Bitwarden 对"别名转发服务集成"的统称。Bitwarden 侧选的是 **Addy.io** 这个 Forwarder，只是把 API 地址指向了本 Worker。
_Avoid_：提供商、Provider

**seek.li**：
NodeSeek 邮箱服务；本项目中是唯一的出站目标，持有用户真实的邮箱数据。
_Avoid_：NodeSeek Mail（仅出现在 API 名称里）、SEEKLI

**Worker**：
部署在 Cloudflare Workers 上的本项目本身，一个无状态的协议翻译器；不持有任何凭据。
_Avoid_：中间件、代理、服务端

### 核心概念

**Alias**：
addy.io 协议里的"一个可收信地址"，也是 Worker 返回给 Bitwarden 的对象。一个 **Alias** 对应 seek.li 里的一个 **Mailbox**。
_Avoid_：别名（seek.li 另有 `alias` 字段，见下）

**Mailbox**：
seek.li 里的"一个邮箱"，`xxx@域名`，由 `POST /openapi/v1/mailboxes` 创建。Worker 把它映射成 **Alias** 返回。
_Avoid_：邮箱（口语上和 Alias 混用）

**Mailbox Alias**：
seek.li 在 **Mailbox** 上提供的一个可选"别名"字段（`alias`，可为空）。本项目**不使用**它，和 **Alias** 无关；之所以收录，是为了防止两个词被混为一谈。
_Avoid_：Alias（在本项目里 Alias 专指 addy.io 的概念）

**Inbound Request**：
Bitwarden → Worker 的请求，使用 **Addy.io 协议**（`POST /api/v1/aliases`）。
_Avoid_：入站、上游

**Outbound Request**：
Worker → seek.li 的请求，使用 **NodeSeek Mail API**（`POST /openapi/v1/mailboxes`）。
_Avoid_：出站、下游

**Addy.io 协议**：
Inbound Request 所遵循的接口契约：请求体 `{domain, description}`，成功响应 `{data: {email, ...}}`。以 Bitwarden 源码 `integration/addy-io.ts` 和 app.addy.io 的 OpenAPI 为准。

**NodeSeek Mail API**：
Outbound Request 所遵循的接口契约：`https://seek.li/openapi/v1`，请求体 `{address}`，错误体 `{error: {code, message}}`。

### 地址与凭据

**Domain**：
Bitwarden 设置里由用户手填的收件域名（如 `seek.li`）。seek.li 没有列举域名的接口，所以 Worker 只能信任用户填写的值。
_Avoid_：域名（不区分时）

**Local Part**：
邮箱地址里 `@` 前面的部分，由 Worker 随机生成（10 位、去混淆字符集）。Bitwarden 传来的 `format` / `local_part` 字段被忽略。
_Avoid_：前缀、用户名

**Address**：
`Local Part` + `@` + `Domain` 拼出的完整地址，等于 **Mailbox** 的 `address`，也等于 **Alias** 的 `email`。

**API Key**：
seek.li 签发的 `sk_live_...` 凭据（建议只授 `mailbox:write`）。由用户填进 Bitwarden 的 "API Access Token" 字段，Worker **原样透传**给 seek.li，自己不保存。
_Avoid_：token、AUTH_TOKEN（旧设计里 Worker 自己的鉴权令牌，已废弃）、密钥
