---
name: stripe-v2-billing
description: >-
  Guide AI agents to deploy, configure, administer, and integrate the self-hosted
  Stripe v2 multi-project billing & licensing platform (Cloudflare Workers + Hono + D1).
  Use when integrating payments, subscriptions, one-time purchases, or donations with
  `/v1/licenses/verify`, `/v1/licenses/activate`, `/v1/checkout`, `/admin/api/*`,
  `activation_redirect_template`, or `allowed_origins`.
---

# Stripe v2 多项目计费与授权平台集成指南

本 Skill 指导 AI 正确使用基于 **Cloudflare Workers + Hono + Cloudflare D1** 构建的自托管 Stripe 计费与 License 授权平台（v2），覆盖平台部署、通过 `/admin/api/*` 初始化项目与定价矩阵，以及为各类客户端接入验权和回跳激活。

> [!NOTE]
> 先获取真实部署域名：在动手配置客户端之前，先询问或读取目标环境的 `wrangler.toml`（`[vars].BASE_URL`）或业务项目 `.dev.vars` 中的 `STRIPE_LICENSE_URL`。若无真实域名，示例统一用 `https://billing.example.com` 占位。

## 接入模式选择（先定架构再写代码）

| 客户端类型 | 核心验权方式 | 支付回跳与激活 | 关键安全要求 |
| --- | --- | --- | --- |
| **自有后端 Web / Apple 快捷指令** | 业务后端调用 `POST /v1/licenses/verify` | 配置 `activation_redirect_template`（如 `shortcuts://...{{key}}`） | 验权必须在后端完成；下游下载/资源 URL 用 HMAC 限时票据保护；未通过返回 `402` + `checkoutUrl` |
| **纯前端 SPA / Chrome 扩展** | 前端打开 `/v1/checkout/:productId/:planCode`，再调 `/v1/licenses/activate` 与 `verify` | 支付成功页展示密钥并邮件发放，或自定义 URL Scheme 回跳 | 必须在项目配置写入精确 `allowed_origins`（如 `chrome-extension://<id>`），否则 CORS 与自定义 `successUrl` 会被拒绝 |
| **桌面 / 移动端 App** | 绑定设备 `instanceId` 调用 `/v1/licenses/activate` + `verify` | 自定义 Scheme 回跳写入本地配置 | 在项目或套餐设置 `max_activations` 控制单码设备上限 |
| **开源赞赏（`donation`）** | 无需 License Key，打开 `/p/:productId` | 支付后自动入库 `donations` 并发感谢信 | 将项目 `kind` 设为 `'donation'` |

## 操作流程

### 1. 确认平台环境就绪

若当前任务包含从零部署或升级平台本身，按顺序执行：

1. 检查并修改 `wrangler.toml` 中的 `database_id` 与 `[vars]`（`BASE_URL`、`RESEND_FROM_EMAIL`、`RESEND_FROM_NAME`、`SUPPORT_EMAIL`）。
2. 按顺序执行 D1 迁移（本地或 `--remote`）：
   - `migrations/0001_v2_initial.sql`
   - `migrations/0002_plan_pricing.sql`
3. 通过 Wrangler 注入 4 个必需机密变量（禁止写入仓库）：`STRIPE_SECRET_KEY`、`STRIPE_WEBHOOK_SECRET`、`RESEND_API_KEY`、`ADMIN_SECRET`。
4. 在 Stripe Dashboard 启用 Customer Portal 并新增 `/webhook`（订阅 8 类生命周期事件）。

### 2. 创建项目与套餐（`/admin` 或 `/admin/api/*`）

优先指导用户通过 `/admin` 中文控制台完成；若由 AI 通过 API 自动化初始化（携带请求头 `X-Admin-Secret: <ADMIN_SECRET>`）：

1. 调用 `POST /admin/api/products` 创建项目，重点确认：
   - `id`：全小写 URL-safe slug（仅 `a-z`、`0-9`、`-`，最长 64 字符），即客户端请求的 `productId`；
   - `kind`：`'license'`（发卡授权）或 `'donation'`（赞赏）；
   - `key_prefix`：大写字母/数字前缀（最长 8 位，如 `BILI`、`APP`）；
   - `allowed_origins`：浏览器或前端自定义跳转所需的精确 Origin 列表（逗号分隔，不含末尾 `/`）；
   - `activation_redirect_template`：成功页一键激活链接模板（如 `shortcuts://run-shortcut?name=...&input=text&text=LICENSE:{{key}}`，服务端会自动 `encodeURIComponent`）。
2. 调用 `POST /admin/api/products/:productId/plans` 创建套餐：
   - **自动建价模式**：传 `code`、`name`、`mode`（`'payment'` 或 `'subscription'`）、`amount`（主币种金额，如 `9.9`）、`currency`（如 `'usd'`）、`billing_interval`（`'day'|'week'|'month'|'year'`）、`entitlements`（数组，如 `['pro']`），平台自动在 Stripe 创建 Product 与 Price 并入库。
   - **绑定已有 Price 模式**：传 `stripe_price_id`（`price_xxx`）与 `sync_from_stripe: true` 自动同步金额周期。
   - **改价机制**：调用 `PATCH /admin/api/plans/:planId` 修改价格时，平台会在 Stripe 自动新建 `Price` 并停用旧 `Price`，对外 `/v1/checkout/:productId/:planCode` 链接保持不变。

### 3. 接入客户端与验权闭环

1. **引导购买**：将用户跳转至托管落地页 `GET /p/:productId`，或直达套餐结账 `GET /v1/checkout/:productId/:planCode`（支持 `?email=`、`?ref=`）；若自建结账按钮，调用 `POST /v1/checkout-sessions`（需先把业务 Origin 加入 `allowed_origins`）。
2. **设备激活**：客户端生成并持久化唯一 `instanceId`，调用 `POST /v1/licenses/activate`（传 `productId`、`licenseKey`、`instanceId`、`instanceName`）；遇 HTTP `409`（`ACTIVATION_LIMIT_REACHED`）提示解绑旧设备。
3. **业务鉴权**：每次受保护请求调用 `POST /v1/licenses/verify`（传 `productId`、`licenseKey`，若配置了设备上限则必填 `instanceId`，需要按档位分权时传 `requiredEntitlement`）。
4. **账单门户**：引导订阅用户跳转 `GET /p/:productId/portal`，或后端调用 `POST /v1/portal` 获取 Stripe 自助管理 URL。

详细请求字段、错误码与 Webhook 处理规则见 [api-reference.md](./references/api-reference.md)；可直接复用的客户端与运维脚本模板见 [integration-patterns.md](./references/integration-patterns.md)。

## 高频排错与避坑原则

1. **国内服务器 / NAS 直连 `*.workers.dev` 超时或被重置**：中国大陆公共 DNS 对 `*.workers.dev` 存在污染与 TLS 阻断风险。**务必**为平台 Worker 绑定 Cloudflare Custom Domain（启用橙色云朵，例如 `https://stripe.example.com`），更新 `wrangler.toml` 中的 `BASE_URL` 并重新部署；业务客户端可同时配置主域名 + `*.workers.dev` 备用容灾。
2. **浏览器提示 CORS 错误或 `INVALID_REDIRECT_URL`**：检查目标项目的 `allowed_origins` 是否精确匹配请求 `Origin`（含协议与端口，不能带末尾斜杠或路径）。服务端与 Apple 快捷指令无 `Origin` 请求不受此限。
3. **测试时不要绕过 Webhook 幂等路径**：平台已通过 `GET /v1/checkout-sessions/:sessionId/status` 与 `/p/:productId/success` 自动反查履约，切勿在业务库重复发卡；修改套餐或发卡后用测试库或管理员手工签发端点 `POST /admin/api/licenses` 验证。
4. **本地测试不依赖线上账号**：项目自带基于 Node.js 24 内置 `node:sqlite` 的端到端测试套件。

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
4. **验权链路冒烟**：用后台签发的测试 License Key 调用 `POST /v1/licenses/activate` 与 `POST /v1/licenses/verify`，确认 `valid: true` 且 `code: "OK"`。
