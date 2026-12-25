# Seek2Addy

> 让 Bitwarden 的用户名生成器直接创建 **seek.li**（NodeSeek 邮箱）邮箱。部署在 Cloudflare Workers，**不保存任何密钥**。

[![Deploy to Cloudflare Workers](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/2017fighting/seek2addy)

## 这是什么

Bitwarden 的用户名生成器内置了 Addy.io、SimpleLogin 等转发服务，但不支持 seek.li。Seek2Addy 是一个很小的协议翻译器：

- 对 Bitwarden 冒充一台**自托管的 Addy.io**：实现 `POST /api/v1/aliases`，返回完整的 alias 对象；
- 把请求翻译成 seek.li 的 `POST /openapi/v1/mailboxes`；
- 你填在 Bitwarden 里的 seek.li API Key **原样转发**给 seek.li，Worker 自己不存、不记任何凭据。

### 与 [Yeqingky/Seek2Addy](https://github.com/Yeqingky/Seek2Addy) 的区别

原项目（本项目的重要参考）用两个环境变量：`AUTH_TOKEN` 填进 Bitwarden，`SEEKLI_API_KEY` 存在 Worker 里。本项目的判断是：对"每个人部署自己 Worker"的形态，多出来的 `AUTH_TOKEN` 几乎不带来安全收益——Bitwarden 本来就加密存储该字段，seek.li 的 Key 又可以只授 `mailbox:write`——却让部署多一步配 secret，"一键部署"做不成。透传之后 Worker 零配置、零密钥；滥用面在 seek.li 侧（没有有效 Key 就会被 seek.li 拒绝）。详见 [docs/adr/0001](docs/adr/0001-pass-through-seekli-api-key.md)。

## 工作原理

```
Bitwarden ──POST /api/v1/aliases──▶ Worker ──POST openapi/v1/mailboxes──▶ seek.li
  Authorization: Bearer sk_live_…     ① 校验 domain（trim / 小写 / 语法）     Authorization: <原样转发>
  {"domain":"seek.li",                ② 生成 10 位随机本地部分                {"address":"xxxx@seek.li"}
   "description":"example.com"}       ③ 10 秒超时
◀─ 201 {"data":{"email":"…", …}} ◀──  ④ Mailbox → Addy.io alias 对象  ◀── 201 {"data":{"id":…,"address":"…"}}
```

## 部署

### 方式一：一键部署（推荐）

点上面的 **Deploy to Cloudflare Workers** 按钮，登录 Cloudflare，点 Deploy。不需要配置任何环境变量。部署完成后记下地址，形如 `https://seek2addy.<你的子域>.workers.dev`。

### 方式二：命令行

```bash
git clone https://github.com/2017fighting/seek2addy
cd seek2addy
npm install
npx wrangler deploy      # 首次会引导登录
```

## 配置 Bitwarden

先到 [seek.li 开发者后台](https://seek.li/manage/developer) 创建一个 API Key（`sk_live_…`），权限只勾 **mailbox:write**。

然后在 Bitwarden：**设置 → 用户名生成器（Username Generator）→ 转发服务（Forwarder）**：

| Bitwarden 字段 | 填什么 |
|---|---|
| 服务 | **Addy.io** |
| API Access Token | seek.li 的 API Key：`sk_live_…` |
| Self-hosted server URL | 你的 Worker 地址：`https://seek2addy.<你的子域>.workers.dev` |
| 电子邮箱域名（Domain） | `seek.li` 或 `nodeseek.org` |

之后在任意登录项里点"生成用户名"，就会在 seek.li 创建一个 `随机10位@seek.li` 的邮箱。

> 为什么域名要手填：seek.li 没有"列出可用域名"的接口，Bitwarden 的 Addy.io 集成也不会去查，所以 Worker 只能信任你填的值。

## 本地开发

```bash
npm install
npm run dev          # http://localhost:8787

# 模拟 Bitwarden（把 Key 换成你自己的）
curl -X POST http://localhost:8787/api/v1/aliases \
  -H "Authorization: Bearer sk_live_..." \
  -H "Content-Type: application/json" \
  -d '{"domain":"seek.li","description":"example.com"}'

npm run check        # typecheck + 测试
```

## 错误对照

Worker 返回的错误体一律是扁平的 `{"error": "<code>", "message": "<text>"}`（Bitwarden 会显示成 `code: text`；seek.li 原生的嵌套错误体会显示成 `[object Object]`，所以不能原样透传）。

| 情况 | HTTP | error | 说明 |
|---|---|---|---|
| 缺 `Authorization` 头 | 401 | `UNAUTHORIZED` | Bitwarden 里 API Access Token 没填 |
| seek.li 返回 4xx（Key 无效、配额、限流…） | 同 seek.li | seek.li 的 code | 状态码、code、message 透传，Bitwarden 会提示 "API token is invalid: …" |
| 请求体不是 JSON / 缺 `domain` / `domain` 不合法 | 400 | `BAD_REQUEST` | |
| seek.li 5xx、2xx 但响应不合约 | 502 | `UPSTREAM_ERROR` | |
| 连接 seek.li 超时或网络不通 | 504 | `UPSTREAM_TIMEOUT` | 可重试 |
| 其他路径 / 方法 | 404 | `NOT_FOUND` | 只实现了 `POST /api/v1/aliases` |

## 已知限制

- 只实现创建接口。addy.io 的域名列表、别名列表、删除等接口返回 404（Bitwarden 不会调用它们）。
- seek.li 的邮箱没有备注字段，Bitwarden 传来的 `description` 只在响应里回显，不会落库。
- 地址冲突不重试：10 位 × 31 字符的随机本地部分碰撞概率可忽略；真失败了在 Bitwarden 点"重新生成"即可。
- 请求里的 `format` / `local_part` 被忽略，地址总是随机。

## 文档

- [GLOSSARY.md](GLOSSARY.md)：Alias / Mailbox / Forwarder 等术语
- [docs/adr/0001](docs/adr/0001-pass-through-seekli-api-key.md)：为什么透传 API Key
- [docs/adr/0002](docs/adr/0002-emulate-addy-io-protocol.md)：为什么仿真 Addy.io 协议

## 致谢与许可

地址生成、CORS 处理与测试思路来自 [Yeqingky/Seek2Addy](https://github.com/Yeqingky/Seek2Addy)（MIT）。本项目同样采用 [MIT](LICENSE)。
