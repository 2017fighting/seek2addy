# 透传 seek.li API Key，Worker 不持有任何凭据

Bitwarden 的 "API Access Token" 字段直接填 seek.li 的 `sk_live_...`，Worker 把 `Authorization` 头原样转发给 seek.li；Worker 环境里不配置任何 secret。

## Considered Options

- **双 token（Yeqingky/Seek2Addy 原设计）**：Worker 持有 `SEEKLI_API_KEY`，Bitwarden 填一个自造的 `AUTH_TOKEN`。好处是 seek.li Key 不进 Bitwarden vault、可独立吊销；但对"每个人部署自己 Worker"的形态来说，这些好处几乎为零——Bitwarden 本来就把该字段加密存储，seek.li Key 又可只授 `mailbox:write`，而代价是多一个必须到面板或 `wrangler secret put` 配置的 secret，让"一键部署"做不成。
- **共享公开实例 + 双 token**：能做成零部署，但 Worker 运营者会经手所有用户的 Key。本项目定位为自部署模板，不采用。

## Consequences

- 部署零配置：README 可以放 "Deploy to Cloudflare Workers" 按钮，不需要任何后续步骤。
- 多用户天然成立：任何人把 Bitwarden 指向任一部署，用的都是自己的 Key。
- 滥用面转移到 seek.li 侧：没有有效 Key 的请求由 seek.li 返回 401，Worker 本身没有可被盗用的凭据，因此 Cloudflare 侧限流不是必需项。
- Worker 日志**永不**记录 `Authorization` 头或请求体。
- seek.li 的 401 会原样到达 Bitwarden，用户看到的是 "Addy.io API token is invalid: …"，恰好就是真实原因（Key 填错了）。
