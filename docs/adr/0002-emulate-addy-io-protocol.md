# 仿真 Addy.io 协议作为入站契约

入站只实现 addy.io 的 `POST /api/v1/aliases`（以及成功时的完整 alias 对象），让 Bitwarden 把 Worker 当成一台自托管的 Addy.io。

## Considered Options

- **SimpleLogin 协议**（`POST /api/alias/random/new`）：请求体没有 domain 字段，而 seek.li 又没有"随机分配域名"的接口，域名只能在 Worker 里硬编码；认证头是非标准的 `Authentication`。
- **Firefox Relay / DuckDuckGo / Fastmail**：Bitwarden 不允许自定义 API 地址，或协议更不贴合。
- **Addy.io 协议（选用）**：请求体自带 `domain`，与 seek.li "显式指定地址建 Mailbox" 的模型一一对应；`Authorization: Bearer` 与 seek.li 同构；Bitwarden 允许填自托管 URL。

## Consequences

- 只做 Bitwarden 实际调用的创建接口；`GET /api/v1/domain-options`、列表、删除等 addy.io 接口不实现，返回 404。
- 响应必须是 `{data: {email, ...}}`：Bitwarden 取 `json?.data?.email`，少了 `data` 包装会静默失败。
- 错误体必须是扁平的 `{error: "<code>", message: "<text>"}`：Bitwarden 用 `error.toString()` 拼接提示，seek.li 原生的嵌套 `{error: {code, message}}` 会显示成 `[object Object]`。
- seek.li 的 Mailbox 没有 description 字段，所以 Bitwarden 传来的 `description` 只在响应里回显，不会落库。
