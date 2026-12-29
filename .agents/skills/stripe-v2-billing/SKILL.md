---
name: stripe-v2-billing
description: >-
  Guide AI agents to deploy, configure, administer, and integrate the self-hosted
  Stripe v2 multi-project billing, licensing & digital fulfillment platform (Cloudflare Workers + Hono + D1).
  Use when integrating payments, subscriptions, one-time purchases, digital fulfillment, or donations with
  `/v1/checkout-sessions`, `/v1/orders/by-session/:sessionId`, `/v1/licenses/verify`, `/v1/licenses/activate`,
  `/admin/api/*`, `fulfillment_webhook_url`, `activation_redirect_template`, or `allowed_origins`.
---

# Stripe v2 多项目计费与授权平台集成指南

本 Skill 指导 AI 正确使用基于 **Cloudflare Workers + Hono + Cloudflare D1** 构建的自托管 Stripe 计费、授权与数字商品履约平台（v2），支持 `license`、`digital`、`donation` 三类产品，覆盖平台部署、通过 `/admin/api/*` 初始化项目与定价矩阵，以及为授权客户端或外部履约下游完成接入。

> [!NOTE]
> 先获取真实部署域名：在动手配置客户端之前，先询问或读取目标环境的 `wrangler.toml`（`[vars].BASE_URL`）或业务项目 `.dev.vars` 中的 `STRIPE_LICENSE_URL`。若无真实域名，示例统一用 `https://billing.example.com` 占位。

## 接入模式选择（先定架构再写代码）

| 客户端类型 | 核心验权方式 | 支付回跳与激活 | 关键安全要求 |
| --- | --- | --- | --- |
| **自有后端 Web / Apple 快捷指令（`license`）** | 业务后端调用 `POST /v1/licenses/verify` | 配置 `activation_redirect_template`（如 `shortcuts://...{{key}}`） | 验权必须在后端完成；下游下载/资源 URL 用 HMAC 限时票据保护；未通过返回 `402` + `checkoutUrl` |
| **纯前端 SPA / Chrome 扩展（`license`）** | 前端打开 `/v1/checkout/:productId/:planCode`，再调 `/v1/licenses/activate` 与 `verify` | 支付成功页展示密钥并邮件发放，或自定义 URL Scheme 回跳 | 必须在项目配置写入精确 `allowed_origins`（如 `chrome-extension://<id>`），否则 CORS 与自定义 `successUrl` 会被拒绝 |
| **桌面 / 移动端 App（`license`）** | 绑定设备 `instanceId` 调用 `/v1/licenses/activate` + `verify` | 自定义 Scheme 回跳写入本地配置 | 在项目或套餐设置 `max_activations` 控制单码设备上限 |
| **数字商品 / SaaS 下游平台（`digital`）** | 服务端签名 Push Webhook + Pull 查单 `GET /v1/orders/by-session/:sessionId` | 配置 `fulfillment_redirect_url` 携带 `{session_id}`/`{order_id}`/`{external_item_id}` 回跳 | 固定价档映射与折前价 `amountSubtotal` 校验（防低价档买高价商品）、HMAC 验签、幂等入库、5xx/429 触发平台 502 重试 |
| **开源赞赏（`donation`）** | 无需 License Key，打开 `/p/:productId` | 支付后自动入库 `donations` 与 `orders` 并发感谢信 | 将项目 `kind` 设为 `'donation'` |

## 操作流程

### 1. 确认平台环境就绪

若当前任务包含从零部署或升级平台本身，按顺序执行：

1. 检查并修改 `wrangler.toml` 中的 `database_id` 与 `[vars]`（`BASE_URL`、`RESEND_FROM_EMAIL`、`RESEND_FROM_NAME`、`SUPPORT_EMAIL`）。
2. 按顺序执行 D1 迁移（本地或 `--remote`）：
   - `migrations/0001_v2_initial.sql`
   - `migrations/0002_plan_pricing.sql`
   - `migrations/0003_orders_and_fulfillment.sql`
   - `migrations/0004_order_email_sent_at.sql`
   - `migrations/0005_checkout_visibility.sql`
   - `migrations/0006_checkout_branding.sql`
   - `migrations/0007_product_api_key.sql`
   - `migrations/0008_admin_audit_and_revocation.sql`
3. 通过 Wrangler 注入必需机密变量（禁止写入仓库）：`STRIPE_SECRET_KEY`、`STRIPE_WEBHOOK_SECRET`、`RESEND_API_KEY`、`ADMIN_SECRET`；若需启用外部履约密钥（`digital` 或外部 Webhook），额外注入 `FULFILLMENT_MASTER_KEY`（32 字节以上高熵随机字符串，用于 AES-GCM 加密各项目 `fulfillment_secret` 与 `api_key`）。
4. 在 Stripe Dashboard 启用 Customer Portal 并新增 `/webhook`（订阅 8 类生命周期事件）。

### 2. 创建项目与套餐（`/admin` 或 `/admin/api/*`）

优先指导用户通过 `/admin` 中文控制台完成；若由 AI 通过 API 自动化初始化（携带请求头 `X-Admin-Secret: <ADMIN_SECRET>`）：

1. 调用 `POST /admin/api/products` 创建项目，重点确认：
   - `id`：全小写 URL-safe slug（仅 `a-z`、`0-9`、`-`，最长 64 字符），即客户端请求的 `productId`；
   - `kind`：`'license'`（发卡授权）、`'digital'`（外部履约数字商品）或 `'donation'`（赞赏）；
   - `key_prefix`：仅 `license` 使用，大写字母/数字前缀（最长 8 位，如 `BILI`、`APP`）；
   - `allowed_origins`：浏览器或前端自定义跳转所需的精确 Origin 列表（逗号分隔，不含末尾 `/`）；
   - `activation_redirect_template`：`license` 成功页一键激活链接模板（如 `shortcuts://run-shortcut?name=...&input=text&text=LICENSE:{{key}}`，服务端会自动 `encodeURIComponent`）；
   - `fulfillment_webhook_url` / `fulfillment_redirect_url` / `send_buyer_email`：`digital`（或启用外部履约的项目）的回调地址（HTTPS 且受 SSRF 防护）、成功回跳模板（支持 `{{session_id}}`、`{{order_id}}`、`{{external_item_id}}`）与买家发信开关。
2. 若项目需要外部履约推送，调用 `POST /admin/api/products/:id/fulfillment-secret` 生成项目独立履约签名密钥（明文仅返回一次，仅用于 Push Webhook HMAC 签名）；若需要 Pull 查单、API-only 结账或 status 鉴权，另调用 `POST /admin/api/products/:id/api-key` 生成项目独立 API key（明文仅返回一次，妥善保存至下游环境变量）。启用 API-only（`public_checkout=0`）前必须先生成 API key。
3. 调用 `POST /admin/api/products/:productId/plans` 创建套餐：
   - **自动建价模式**：传 `code`、`name`、`mode`（`'payment'` 或 `'subscription'`）、`amount`（主币种金额，如 `9.9`）、`currency`（如 `'usd'`）、`billing_interval`（`'day'|'week'|'month'|'year'`）、`entitlements`（数组，如 `['pro']`），平台自动在 Stripe 创建 Product 与 Price 并入库。
   - **绑定已有 Price 模式**：传 `stripe_price_id`（`price_xxx`）与 `sync_from_stripe: true` 自动同步金额周期。
   - **改价机制**：调用 `PATCH /admin/api/plans/:planId` 修改价格时，平台会在 Stripe 自动新建 `Price` 并停用旧 `Price`，对外 `/v1/checkout/:productId/:planCode` 链接保持不变。

### 3. 接入客户端与履约/验权闭环

**A. `license` 授权类项目**：

1. **引导购买**：将用户跳转至托管落地页 `GET /p/:productId`，或直达套餐结账 `GET /v1/checkout/:productId/:planCode`（支持 `?email=`、`?ref=`）；若自建结账按钮，调用 `POST /v1/checkout-sessions`（需先把业务 Origin 加入 `allowed_origins`）。
2. **设备激活**：客户端生成并持久化唯一 `instanceId`，调用 `POST /v1/licenses/activate`（传 `productId`、`licenseKey`、`instanceId`、`instanceName`）；遇 HTTP `409`（`ACTIVATION_LIMIT_REACHED`）提示解绑旧设备。
3. **业务鉴权**：每次受保护请求调用 `POST /v1/licenses/verify`（传 `productId`、`licenseKey`，若配置了设备上限则必填 `instanceId`，需要按档位分权时传 `requiredEntitlement`）。
4. **账单门户**：引导订阅用户跳转 `GET /p/:productId/portal`，或后端调用 `POST /v1/portal` 获取 Stripe 自助管理 URL。

**B. `digital` 外部履约项目（如下游 SaaS / 数字商城）**：

1. **固定价档与建单透传**：下游在 Stripe/本平台预建固定价格档位（`plans`，如 `tier_10`、`tier_29`）。下游后端创建 Checkout Session 时调用 `POST /v1/checkout-sessions`，将商品映射到对应 `planCode`，并传入 `externalItemId`、`externalItemName`、`quantity`、`allowPromotionCodes` 与自定义 `metadata`（不可使用保留键 `product_id`/`plan_id`/`plan_code`/`external_item_id`/`external_item_name`）。
2. **防低价档买高价商品校验**：下游在接收履约订单（Push Webhook 或 Pull 查单）时，**必须同时核对**：
   - `order.items[0].planCode`（或 `order.planCode`）是否等于该 `externalItemId` 在下游绑定的价档；
   - `order.amountSubtotal`（折前原价，而非允许优惠码折后的 `amountTotal`）及 `order.currency`、`order.quantity` 是否不低于预期商品原价总额。严禁只校验 `amountTotal` 或只校验已支付状态，否则可能被优惠码绕过或被篡改低价档购买高价商品。
3. **Webhook 验签与幂等**：校验 `X-Stripe-V2-Signature: t=<ts>,v1=<hex>`（`HMAC-SHA256(secret, "${t}.${rawBody}")`，校验时间窗防重放），并以 `X-Stripe-V2-Event-Id`（及 `order.id`）做幂等去重。
4. **错误码与 502 重试语义**：下游返回 `2xx` 标记为 `delivered`；若下游返回 `429`、`5xx` 或网络超时，平台在 `/webhook` 侧会返回 HTTP `502` 且**不落库 `webhook_events`**，触发 Stripe 按指数退避自动重推（也可在 `/admin` 或通过 `POST /admin/api/fulfillments/:eventId/retry` 手动重推）；下游返回其他 `4xx` 视为永久失败。
5. **成功页 Pull 兜底**：当买家通过 `fulfillment_redirect_url` 回到业务成功页而 Webhook 尚未抵达时，下游后端使用 `Authorization: Bearer <api_key>` 调用 `GET /v1/orders/by-session/:sessionId` 主动同步订单（同一套 `order` 校验与幂等发货逻辑）。
6. **退款与争议处理**：收到 `order.refunded` 或 `order.disputed` 时吊销已发放权益；收到 `order.partially_refunded` 时仅更新退款金额记录，**保留买家既有权益**。

详细请求字段、错误码与 Webhook 载荷结构见 [api-reference.md](./references/api-reference.md)；可直接复用的客户端、下游服务端与运维脚本模板见 [integration-patterns.md](./references/integration-patterns.md)。

## 高频排错与避坑原则

1. **国内服务器 / NAS 直连 `*.workers.dev` 超时或被重置**：中国大陆公共 DNS 对 `*.workers.dev` 存在污染与 TLS 阻断风险。**务必**为平台 Worker 绑定 Cloudflare Custom Domain（启用橙色云朵，例如 `https://stripe.example.com`），更新 `wrangler.toml` 中的 `BASE_URL` 并重新部署；业务客户端可同时配置主域名 + `*.workers.dev` 备用容灾。
2. **浏览器提示 CORS 错误或 `INVALID_REDIRECT_URL`**：检查目标项目的 `allowed_origins` 是否精确匹配请求 `Origin`（含协议与端口，不能带末尾斜杠或路径）。服务端与 Apple 快捷指令无 `Origin` 请求不受此限。
3. **测试时不要绕过 Webhook 幂等路径**：平台已通过 `GET /v1/checkout-sessions/:sessionId/status`、`GET /v1/orders/by-session/:sessionId` 与 `/p/:productId/success` 自动反查履约，切勿在业务库重复发卡或重复发货；修改套餐或调试后用测试库、管理员手工签发（`license`）或 `POST /admin/api/fulfillments/:eventId/retry`（`digital`）验证。
4. **履约密钥轮换注意**：重新调用 `POST /admin/api/products/:id/fulfillment-secret` 会立即覆盖旧密文，旧密钥签名的历史重推会失效（Pull 查单用 API key，不受影响；轮换 API key 则旧 key 的 Pull/结账/status 鉴权立即失效），需同步更新下游密钥环境变量。
5. **本地测试不依赖线上账号**：项目自带基于 Node.js 24 内置 `node:sqlite` 的端到端测试套件。

## 验证清单

完成平台修改、建项或对接调试后，依次验证：

1. **静态检查与集成测试**（在 `stripe` 仓库目录执行）：
   ```bash
   pnpm run typecheck && pnpm run test
   ```
2. **线上健康与产品可达性探活**（无副作用只读探测）：
   ```bash
   curl -fsS https://billing.example.com/v1/health
   curl -fsSI https://billing.example.com/p/<productId>
   ```
3. **目录与公开套餐核验**：
   ```bash
   curl -fsS https://billing.example.com/v1/products/<productId>
   ```
4. **闭环冒烟**：
   - `license` 项目：用后台签发的测试 License Key 调用 `POST /v1/licenses/activate` 与 `POST /v1/licenses/verify`，确认 `valid: true` 且 `code: "OK"`。
   - `digital` 项目：用项目 API key 调 `GET /v1/orders/by-session/:sessionId`（或查看 `/admin`「订单与履约」Tab），确认订单状态与投递记录符合预期。
