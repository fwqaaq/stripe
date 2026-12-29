<div align="center">
  <img src="./assets/logo.svg" alt="Stripe 通用计费与授权平台图标" width="96" height="96" />
  <h1>Stripe 通用计费与授权平台 v2</h1>
  <p>基于 Cloudflare Workers 与 D1 构建的多项目支付、订阅、数字直付、赞赏与 License 授权中心</p>
  <p>
    <img src="https://img.shields.io/badge/Cloudflare-Workers-F38020?logo=cloudflare&logoColor=white" alt="Cloudflare Workers" />
    <img src="https://img.shields.io/badge/Hono-v4-E36002?logo=hono&logoColor=white" alt="Hono v4" />
    <img src="https://img.shields.io/badge/Cloudflare-D1%20SQLite-0051C3?logo=sqlite&logoColor=white" alt="Cloudflare D1" />
    <img src="https://img.shields.io/badge/Stripe-SDK%20v22-635BFF?logo=stripe&logoColor=white" alt="Stripe SDK v22" />
    <img src="https://img.shields.io/badge/TypeScript-5.5+-3178C6?logo=typescript&logoColor=white" alt="TypeScript" />
  </p>
</div>

## 简介

本项目是一套自托管的通用 Stripe 计费与履约授权平台。开发者只需部署一次，即可在同一个后台统一管理任意数量的新项目，并为授权软件、数字商品与赞助项目提供一致的收款、发卡或外部履约能力。

平台适用于 Web 应用、数字商品站、后端服务、Chrome 扩展、Apple 快捷指令、桌面端和移动端 App。除 Stripe 结算与 Resend 邮件外，服务端不依赖任何外部运行时组件，且管理后台与买家页面均由 Workers 直接输出，开箱即用。

### 核心特性

- **三类产品与多套餐模型**：支持同时接入任意数量的授权项目（`license`）、数字直付项目（`digital`）和赞赏项目（`donation`），每个项目可配置多个订阅或买断套餐。
- **统一订单与外部履约闭环**：所有结账订单统一落入 `orders` 表；`digital` 项目支持通过 `POST /v1/checkout-sessions` 透传业务商品信息与自定义元数据，并通过 **HMAC-SHA256 签名 Push Webhook** 与 **Bearer 鉴权 Pull 查单** 将履约与退款/订阅状态实时同步给下游业务系统。
- **开关式定价矩阵与自动生成 Price ID**：后台内置 5 档 Apple 风格开关矩阵（按月、按季、按年、按周和一次买断）。打开档位并填好金额后，系统直接调用 Stripe API（Application Programming Interface，应用程序编程接口）生成 `stripe_price_id` 并入库，改价时自动创建新价格无缝换绑。
- **双通道幂等履约**：同时支持 Stripe Webhook 异步通知与支付成功页 / Pull 查单同步反查兜底，并借助 `webhook_events` 与 `fulfillment_deliveries` 表防止重复发卡、重复发信和重复发货。
- **细粒度权限与设备席位管理**：`license` 项目支持套餐级权限标签（`entitlements`）校验，以及可选的最大设备激活数（`max_activations`）登记、校验、客户端解绑与后台强制踢出。
- **完整的订阅、退款与争议生命周期**：自动处理续费顺延、扣款逾期（`past_due`）、套餐升降级、订阅终止、部分退款（`partially_refunded`，保留权益）、全额退款（`refunded`）和争议拒付（`disputed` / `revoked`）。
- **多端安全隔离**：按项目维度配置 `allowed_origins` 白名单以控制 CORS（Cross-Origin Resource Sharing，跨域资源共享）和回调地址，内置 SSRF（Server-Side Request Forgery，服务端请求伪造）Webhook URL 防护、AES-256-GCM 履约密钥加密、登录与重发限流、常量时间密钥比对以及全量防 XSS（Cross-Site Scripting，跨站脚本攻击）转义。
- **原生质感托管页面与中文控制台**：面向买家的英文落地页、成功页、轮询等待页、找回密钥页和自助账单门户开箱即用；`/admin` 控制台采用简体中文界面，内置「订单与履约」面板，支持系统亮暗色自适应与手动切换。

### 适用场景对比

| 客户端 / 业务类型 | 产品类型 | 推荐接入模式 | 支付回跳体验 | 防绕过建议 |
| --- | --- | --- | --- | --- |
| 带有自有后端的 Web / 快捷指令 | `license` | 业务后端调用 `/v1/licenses/verify` 验权 | 支持 `activation_redirect_template` 一键回跳激活 | 在自有后端完成验权，未通过时返回 `402` 与结账链接 |
| Chrome 扩展 / 纯前端 Web | `license` | 打开 `/v1/checkout/:productId/:planCode` 并调用激活接口 | 支付成功页展示密钥并自动发信 | 在项目配置中填入精确的 `allowed_origins` |
| 桌面端 / 移动端 App | `license` | 配合 `instanceId` 调用 `/v1/licenses/activate` 绑定设备 | 支持自定义 URL Scheme 回跳写入本地配置 | 为项目或套餐配置 `max_activations` 限制共享 |
| 数字商品 / SaaS 直付平台（如 ShopAnything） | `digital` | 下游建单透传商品参数 + 签名 Push Webhook + Pull 查单兜底 | 支持 `fulfillment_redirect_url` 回跳业务成功页（可选关闭平台发信） | 下游验签并按 `planCode`、`externalItemId` 与折前价 `amountSubtotal` 校验防低价挡位绕过 |
| 开源项目 / 个人赞助 | `donation` | 将项目类型设为 `donation` | 展示赞助档位页并在支付后发送感谢邮件 | 无需发卡，自动记录赞助金额与状态 |

## 系统架构与履约流程

平台运行在 Cloudflare 边缘节点上，使用 Hono 组织路由，通过 Cloudflare D1 持久化关系型数据，并分别与 Stripe、Resend 及外部履约接收端交互。

```mermaid
flowchart TD
    U["买家 / 客户端 / 下游业务端"] -->|"1. 打开定价页或 POST /v1/checkout-sessions"| W["Cloudflare Worker (Hono)"]
    W -->|"2. 创建 Checkout Session"| S["Stripe Checkout & Billing"]
    S -->|"3. 支付完成跳转 /p/:productId/success 或自定义回跳"| W
    S -.->|"3b. 异步推送 8 类 Webhook 事件"| W
    W -->|"4. 幂等记录 orders / licenses / donations"| D["Cloudflare D1 (SQLite)"]
    W -->|"5. 按开关异步发送邮件"| R["Resend 邮件服务"]
    W -.->|"5b. digital 项目签名 Push Webhook"| B["下游业务系统（如 ShopAnything）"]
    B -.->|"6. 成功页 Pull 查单兜底 / 业务验权"| W
```

当买家完成付款返回 `/p/:productId/success?session_id=...` 或下游业务端调用 `GET /v1/orders/by-session/:sessionId` 时，服务端按以下顺序确保体验流畅且绝不重复出卡或重复入账：

1. 优先查询 D1 中是否已存在该 `stripe_session_id` 对应的订单、授权或赞赏记录；若已存在则立即返回或渲染。
2. 若 Webhook 尚未到达，服务端主动向 Stripe 反查该 Checkout Session，在确认已支付后完成幂等入库（`orders` 与对应 `licenses`/`donations`），按配置发送邮件，并在配置了 `fulfillment_webhook_url` 时触发签名履约推送。
3. 若处于异步支付确认中，托管成功页展示等待状态并自动轮询 `/v1/checkout-sessions/:sessionId/status`，确认后自动刷新或展示回跳入口。
4. 后续 Stripe 推送的 Webhook 命中唯一约束和 `webhook_events` 记录时自动跳过；`fulfillment_deliveries` 则通过确定性 `event_id` 与租约锁保障每笔履约事件最多成功投递一次。

## 快速开始

### 前置条件

在开始部署前，请准备以下环境与账号：

- Node.js 24 及以上版本（测试套件依赖内置 `node:sqlite` 模块）
- pnpm 包管理器与 Cloudflare 账号（开通 Workers 与 D1）
- Stripe 账号（获取 Secret Key 与 Webhook Signing Secret）
- Resend 账号及已完成验证的发信域名

### 部署步骤

**（1）安装依赖**

```bash
pnpm install
```

**（2）创建 D1 数据库并更新配置**

```bash
pnpm run db:create
```

执行后，将控制台输出的 `database_id` 填入 [wrangler.toml](wrangler.toml)，并按实际情况修改 `[vars]` 中的域名与邮箱：

```toml
[[d1_databases]]
binding = "DB"
database_name = "stripe-v2"
database_id = "<your-d1-database-id>"

[vars]
BASE_URL = "https://billing.example.com"
RESEND_FROM_EMAIL = "noreply@example.com"
RESEND_FROM_NAME = "Billing"
SUPPORT_EMAIL = "support@example.com"
```

**（3）执行数据库迁移**

按顺序对远程 D1 执行全部迁移（0001–0008）：

```bash
npx wrangler d1 execute stripe-v2 --remote --file=migrations/0001_v2_initial.sql
npx wrangler d1 execute stripe-v2 --remote --file=migrations/0002_plan_pricing.sql
npx wrangler d1 execute stripe-v2 --remote --file=migrations/0003_orders_and_fulfillment.sql
npx wrangler d1 execute stripe-v2 --remote --file=migrations/0004_order_email_sent_at.sql
npx wrangler d1 execute stripe-v2 --remote --file=migrations/0005_checkout_visibility.sql
npx wrangler d1 execute stripe-v2 --remote --file=migrations/0006_checkout_branding.sql
npx wrangler d1 execute stripe-v2 --remote --file=migrations/0007_product_api_key.sql
npx wrangler d1 execute stripe-v2 --remote --file=migrations/0008_admin_audit_and_revocation.sql
```

> 迁移 `0003_orders_and_fulfillment.sql` 会重建 `products`（扩展 `kind` 至 `'license' | 'digital' | 'donation'` 并新增履约配置字段）及其关联表并保留既有数据，同时新增 `orders` 与 `fulfillment_deliveries` 两张表。

**（4）注入机密变量**

所有密钥均通过 Wrangler CLI 注入，切勿提交到代码仓库：

```bash
npx wrangler secret put STRIPE_SECRET_KEY
npx wrangler secret put STRIPE_WEBHOOK_SECRET
npx wrangler secret put RESEND_API_KEY
npx wrangler secret put ADMIN_SECRET
# 若启用 digital 外部履约或生成项目履约密钥，需额外配置主加密密钥（建议 32 字节以上高熵随机字符串）：
npx wrangler secret put FULFILLMENT_MASTER_KEY
```

**（5）部署 Worker 并验证健康状态**

```bash
pnpm run deploy
curl -sS https://billing.example.com/v1/health
```

正常情况下接口返回 `{"ok":true,"version":"2.0.0"}`。

**（6）配置 Stripe Webhook 与账单门户**

1. 在 Stripe Dashboard 进入 **Developers → Webhooks**，新增端点 `https://billing.example.com/webhook`，订阅后文列出的 8 类事件，并将生成的签名密钥写入 `STRIPE_WEBHOOK_SECRET`。
2. 在 Stripe Dashboard 进入 **Billing → Customer portal** 并启用自助账单门户，以便买家自助取消订阅、更换银行卡或下载发票。

### 环境变量与机密配置

| 变量名 | 存储位置 | 必填 | 说明 |
| --- | --- | --- | --- |
| `BASE_URL` | `wrangler.toml` `[vars]` | 是 | 平台对外公开访问的根 URL（Uniform Resource Locator，统一资源定位符），末尾不带斜杠 |
| `RESEND_FROM_EMAIL` | `wrangler.toml` `[vars]` | 是 | Resend 已验证域名的发件邮箱地址 |
| `RESEND_FROM_NAME` | `wrangler.toml` `[vars]` | 否 | 全局默认发件人名称，可被各项目的 `from_name` 覆盖 |
| `SUPPORT_EMAIL` | `wrangler.toml` `[vars]` | 是 | 全局默认支持邮箱，可被各项目的 `support_email` 覆盖 |
| `STRIPE_SECRET_KEY` | Worker Secret | 是 | Stripe API 密钥（`sk_live_...` 或 `sk_test_...`） |
| `STRIPE_WEBHOOK_SECRET` | Worker Secret | 是 | Stripe Webhook 端点签名密钥（`whsec_...`） |
| `RESEND_API_KEY` | Worker Secret | 是 | Resend 发信 API 密钥（`re_...`） |
| `ADMIN_SECRET` | Worker Secret | 是 | 管理后台登录及 `/admin/api/*` 认证密钥，建议使用高熵随机字符串 |
| `FULFILLMENT_MASTER_KEY` | Worker Secret | 条件必填 | 用于以 AES-256-GCM 加密/解密各项目的履约签名密钥与 API key；生成/轮换两者、推送履约 Webhook 及 API 鉴权（Pull 查单、API-only 结账、status）时必需 |

## 管理后台使用指南

部署完成后，访问 `https://billing.example.com/admin`，使用 `ADMIN_SECRET` 登录即可管理全部项目与数据。后台登录态使用 `HttpOnly` 签名 JWT（JSON Web Token，JSON 网络令牌）Cookie 维护。

### 创建项目与配置定价矩阵

1. 点击左侧「+ 新建」，填写项目 ID（小写 URL-safe slug，如 `my-app`）、显示名称、项目类型（`license` 授权软件、`digital` 数字直付或 `donation` 赞赏支持）。`license` 类型可设置密钥前缀（`key_prefix`）、默认最大激活设备数与回跳激活模板（支持 `{{key}}` 占位符）。
2. 若项目类型为 `digital`，可在「项目设置」的「数字直付履约配置」区按需配置：
   - **履约 Webhook URL**：接收签名推送事件的 `https://` 地址（服务端内置 SSRF 防护，拒绝内网/保留地址）。
   - **成功回跳 URL**：买家在托管成功页可点击跳转的 `http://` / `https://` 模板（支持 `{{session_id}}`、`{{order_id}}`、`{{external_item_id}}` 占位符）。
   - **发送买家邮件**：可切换「启用」或「已停用」（若由下游业务系统统一发信，可关闭平台邮件）。
   - **履约签名密钥**：保存项目后点击「生成履约密钥」或「轮换履约密钥」（调用 `POST /admin/api/products/:id/fulfillment-secret`），**明文仅展示一次**，须立即复制到下游业务系统（如 ShopAnything）；仅用于 Push Webhook 的 HMAC 签名，不能作 API 鉴权。
   - **API key**：点击「生成 API key」或「轮换 API key」（调用 `POST /admin/api/products/:id/api-key`），明文仅展示一次；用于 Pull 查单、API-only 结账与 status 的 `Authorization: Bearer <api_key>` 鉴权，启用 API-only（`public_checkout=0`）前必须先生成。
3. 展开「高级配置」可按需设置 `allowed_origins`、发件人名称与支持邮箱。
4. 保存项目后进入「套餐与定价」页。页面提供 5 档标准开关矩阵：**按月订阅**、**按季订阅**、**按年订阅**、**按周订阅**和**一次买断**。
5. 打开需要售卖档位右侧的开关并填入货币、金额、展示名称和权限标签；不需要的档位保持关闭即可，右侧实时预览区仅展示已开启档位。
6. 点击「保存定价方案」。系统自动执行差量同步：新开启档位调用 Stripe API 自动创建 Product（若未关联）与 Price 并存入 `stripe_price_id`；改价档位自动生成新 Price 无缝替换；关闭的档位自动设为停用并立即从买家页隐藏。
7. 若需额外扩展档位（如团队版、旗舰版，或 `digital` 商品的固定价档）或绑定已有 `price_xxx`，点击右上角「+ 自定义套餐 / 绑定 Price ID」弹窗配置即可，支持从 Stripe 一键同步已有价格的金额与计费周期。

### 管理订单与履约

- **订单与履约总览**：进入顶部「订单与履约」Tab，可按履约状态（`全部状态` / `无履约` / `待投递` / `已投递` / `投递失败`）筛选所有统一订单，查看折前/实付/退款金额、外部商品信息（`external_item_id` / `external_item_name`）及关联的 Webhook 投递明细。
- **失败投递一键重推**：若下游系统临时不可用导致 `fulfillment_deliveries` 记录处于 `failed` 状态，可在对应投递行点击重推（调用 `POST /admin/api/fulfillments/:eventId/retry`）立即重新签名投递。

### 管理授权与设备激活

- **手动签发密钥**：在「授权密钥」页选择 `license` 项目与套餐，输入接收邮箱和可选到期时间（留空表示终身有效）即可发卡并自动复制密钥（非 `license` 项目不允许签发密钥）。
- **撤销与恢复**：支持按项目、状态和邮箱筛选密钥，对单条授权执行撤销或恢复操作。
- **设备激活管理**：点击任意授权行的「设备 `x/y`」胶囊可打开设备激活面板，查看已绑定设备的名称、实例 ID 和最近活跃时间，并支持单设备强制解绑。

## API 与托管页面参考

### 公开与客户端 API

所有 `/v1/*` 接口无需管理员密钥，CORS 允许范围由目标项目的 `allowed_origins` 控制；无 `Origin` 请求头的服务端调用和快捷指令直接放行。

| 方法与路径 | 说明 |
| --- | --- |
| `GET /v1/health` | 健康检查，返回 `{"ok":true,"version":"2.0.0"}` |
| `GET /v1/products/:productId` | 查询启用中的产品及其可用套餐列表（包含 `unitAmount`、`currency`、`billingInterval`、`formattedPrice` 与 `entitlements`） |
| `GET /v1/checkout/:productId` | 直接跳转至排序第一的启用套餐的 Stripe Checkout 页面（`303` 重定向），支持 `plan`、`email`、`ref` 查询参数 |
| `GET /v1/checkout/:productId/:planCode` | 直接跳转至指定套餐的 Stripe Checkout 页面（`303` 重定向） |
| `POST /v1/checkout-sessions` | 编程式创建结账会话，返回 `{ sessionId, url, planCode }`；支持 `externalItemId`、`externalItemName`、`quantity`、`allowPromotionCodes`、`metadata` 以及在 `allowed_origins` 白名单内自定义 `successUrl` 和 `cancelUrl` |
| `GET /v1/checkout-sessions/:sessionId/status` | 查询结账履约状态；若尚未由 Webhook 落库则主动反查 Stripe 并幂等履约（`digital` 返回订单摘要，`license` 返回密钥与激活链接） |
| `GET /v1/orders/by-session/:sessionId` | 外部履约 Pull 查单接口，需 `Authorization: Bearer <api_key>`（项目 API key，非履约签名密钥）；按项目隔离，支持从 Stripe 反查兜底落库并返回完整订单结构 |
| `POST /v1/licenses/verify` | 校验授权有效性、可选 `requiredEntitlement` 权限与可选 `instanceId` 激活状态 |
| `POST /v1/licenses/activate` | 将设备 `instanceId` 绑定至授权密钥；超出 `max_activations` 时返回 `409`（`ACTIVATION_LIMIT_REACHED`） |
| `POST /v1/licenses/deactivate` | 解绑指定设备 `instanceId` 并释放激活席位 |
| `POST /v1/portal` | 为持有有效 Stripe 客户记录的 `license` 授权创建自助账单门户链接（内置接口限流） |

**校验接口（`POST /v1/licenses/verify`）错误码说明**：

| 状态码 `code` | 含义 |
| --- | --- |
| `OK` | 校验通过，返回套餐、权限列表、到期时间与当前设备激活统计 |
| `MISSING_PARAMETERS` | 缺少必填参数 `productId` 或 `licenseKey` |
| `PRODUCT_NOT_FOUND` / `NOT_A_LICENSE_PRODUCT` | 项目不存在、已停用或属于非授权类项目（如 `digital` 或 `donation`） |
| `LICENSE_NOT_FOUND` | 密钥不存在或不属于该项目 |
| `LICENSE_REVOKED` / `LICENSE_REFUNDED` | 密钥已被管理员撤销、发生拒付或已全额退款 |
| `SUBSCRIPTION_PAST_DUE` / `SUBSCRIPTION_EXPIRED` | 订阅扣款逾期或已超过有效期 |
| `ENTITLEMENT_MISSING` | 当前套餐不包含请求的 `requiredEntitlement` 权限 |
| `INSTANCE_REQUIRED` / `INSTANCE_NOT_ACTIVATED` | 启用设备上限的授权未传 `instanceId` 或当前设备尚未激活 |

### 客户托管页面

| 路径 | 说明 |
| --- | --- |
| `GET /p/:productId` | 面向买家的英文多套餐落地页，自动展示真实价格、权限清单与推荐档位 |
| `GET /p/:productId/success` | 支付成功页，含同步兜底履约与轮询；`license` 展示密钥与激活按钮，`digital` 展示订单确认与可选回跳按钮（`fulfillment_redirect_url`），`donation` 展示感谢回执 |
| `GET /p/:productId/cancel` | 支付取消提示页与返回套餐页入口 |
| `GET / POST /p/:productId/resend-key` | 买家自助重发授权邮件页（内置防枚举与限流保护；`digital` 与 `donation` 项目展示无密钥提示页） |
| `GET / POST /p/:productId/portal` | 自助账单门户入口：`license` 输入 License Key 跳转，`digital` 订阅项目通过「买家邮箱 + 订单号（Order ID）」跳转（无订阅套餐则提示无门户） |
| `GET /p/:productId/privacy` | 按项目类型动态生成的隐私说明页 |
| `GET /p/:productId/support` | 重定向至项目或全局 `mailto:` 支持邮箱 |

### 管理后台 API

所有 `/admin/api/*` 接口均支持通过请求头 `X-Admin-Secret: <ADMIN_SECRET>` 或 `/admin/login` 签发的 JWT Cookie 认证。

| 方法与路径 | 说明 |
| --- | --- |
| `POST /admin/login` · `POST /admin/logout` · `GET /admin/session` | 管理后台登录（内置限流）、登出与会话查询 |
| `GET / POST /admin/api/products` | 列出全部项目及套餐（含 `has_fulfillment_secret`）；创建新项目（支持 `digital` 及履约配置字段） |
| `GET / PATCH / DELETE /admin/api/products/:id` | 查询、更新（含 `fulfillment_webhook_url`、`fulfillment_redirect_url`、`send_buyer_email`）或软停用项目 |
| `POST /admin/api/products/:id/fulfillment-secret` | 生成或轮换项目的独立履约签名密钥（需已配置 `FULFILLMENT_MASTER_KEY`），明文仅返回一次，仅用于 Push Webhook HMAC 签名 |
| `POST /admin/api/products/:id/api-key` | 生成或轮换项目的独立 API key（需已配置 `FULFILLMENT_MASTER_KEY`），明文仅返回一次，用于 Pull 查单 / API-only 结账 / status 的 Bearer 鉴权 |
| `GET / POST /admin/api/products/:productId/plans` | 查询或创建套餐；省略 `stripe_price_id` 并传 `amount` 与 `currency` 时自动调用 Stripe 生成价格 |
| `PATCH / DELETE /admin/api/plans/:planId` | 更新或停用套餐；修改价格、货币或周期时自动创建新 Stripe Price 并停用旧 Price |
| `POST /admin/api/plans/:planId/sync-price` | 从 Stripe 重新同步指定套餐的真实金额与计费周期 |
| `GET / POST /admin/api/licenses` | 筛选查询授权列表；手动签发授权密钥（仅限 `license` 项目） |
| `POST /admin/api/licenses/:key/revoke` · `.../restore` | 撤销或恢复指定授权密钥 |
| `GET /admin/api/licenses/:key/activations` · `DELETE /admin/api/activations/:id` | 查询指定密钥的绑定设备列表；按激活 ID 强制解绑设备 |
| `GET /admin/api/orders` | 筛选查询统一订单列表（支持 `productId`、`email`、`status`、`fulfillmentStatus`、`limit`），并附带各订单的 `deliveries` 投递记录 |
| `GET /admin/api/fulfillments` | 筛选查询履约投递队列与历史记录（支持 `orderId`、`productId`、`status`、`limit`） |
| `POST /admin/api/fulfillments/:eventId/retry` | 手动重推指定 `eventId` 的履约 Webhook（当配置了 `fulfillment_webhook_url` 时重新签名投递） |
| `GET /admin/api/donations` | 查询赞赏与赞助入账记录 |

### Stripe Webhook 事件矩阵

`POST /webhook` 使用 Web Crypto 校验 `stripe-signature` 请求头，支持以下 8 类事件：

| Stripe 事件 | 服务端处理行为 |
| --- | --- |
| `checkout.session.completed` | 支付完成时幂等创建 `orders` 记录与对应 `license` / `donation`，按开关发信，并在配置后推送 `order.fulfilled` |
| `checkout.session.async_payment_succeeded` | 异步支付到账后执行上述入库、发信与 `order.fulfilled` 推送 |
| `invoice.payment_succeeded` | 订阅续费成功，顺延 `current_period_end` / `expires_at` 并维持 `active` / `paid` 状态；非首次建单的续费同步推送 `subscription.renewed` |
| `invoice.payment_failed` | 订阅扣款失败，将授权与订单标记为 `past_due`，并推送 `subscription.past_due` |
| `customer.subscription.updated` | 同步订阅状态、`cancel_at_period_end`、到期时间及套餐升降级后的权限与设备上限，并推送 `subscription.updated` |
| `customer.subscription.deleted` | 订阅终止，将授权与订单标记为 `expired`（赞赏标记为 `cancelled`），并推送 `subscription.expired` |
| `charge.refunded` | 区分**部分退款**与**全额退款**：部分退款更新订单为 `partially_refunded` 并累计 `amount_refunded`（**保留**用户权益、`license` 与 `donation` 状态），推送 `order.partially_refunded`；全额退款将订单、授权与赞赏均标记为 `refunded`，推送 `order.refunded` |
| `charge.dispute.created` | 收到争议拒付后立即将订单标为 `disputed`、授权标为 `revoked`、赞赏标为 `refunded`，并推送 `order.disputed` |

## 外部履约接入（`digital`）

`digital` 项目面向自有数字商品平台、API 积分充值、SaaS 直付等无需发放 License Key 的业务场景（如 ShopAnything）。平台负责统一结算与订单生命周期同步，下游业务系统通过 **建单透传 + 签名 Push Webhook + Pull 查单兜底** 完成闭环履约。

### 1. 建单透传参数（`POST /v1/checkout-sessions`）

下游服务端在创建 Stripe Checkout Session 时，除 `productId`、`planCode`、`customerEmail`、`clientReferenceId`、`successUrl`、`cancelUrl` 外，可额外传入以下字段：

| 字段 | 类型与约束 | 说明 |
| --- | --- | --- |
| `externalItemId` | `string`（1–128 字符，可选） | 下游业务系统的商品 / SKU ID，透传至订单及 Webhook `items[0].externalItemId` |
| `externalItemName` | `string`（1–200 字符，可选） | 下游商品展示名称，透传至订单、买家成功页及邮件回执 |
| `quantity` | `integer`（1–99，默认 `1`） | 购买数量 |
| `allowPromotionCodes` | `boolean`（可选） | 是否允许买家在 Stripe Checkout 页输入优惠码 |
| `metadata` | `Record<string, string>`（最多 40 个键值，key 1–40 字符，value 最多 500 字符） | 业务自定义扩展字段（如业务订单号、用户 ID）；禁止使用平台保留键（`product_id`、`plan_id`、`plan_code`、`external_item_id`、`external_item_name`），否则返回 `400 RESERVED_METADATA_KEY` |

### 2. 履约事件列表

当项目配置了 `fulfillment_webhook_url` 且已生成履约密钥后，平台会在关键节点向该 URL 推送以下 8 类事件：

| 事件名 `eventType` | 触发时机 | 下游建议动作 |
| --- | --- | --- |
| `order.fulfilled` | 结账完成（含同步/异步支付成功与兜底落库） | 核对价档与金额后幂等发货 / 开通权益 |
| `order.partially_refunded` | 发生部分退款（`amount_refunded < amount_total`） | 更新退款金额记录，**默认保留买家权益** |
| `order.refunded` | 发生全额退款（`amount_refunded >= amount_total`） | 吊销对应订单已发放的数字权益 |
| `order.disputed` | 买家发起银行卡拒付争议（`charge.dispute.created`） | 立即冻结或吊销对应订单权益 |
| `subscription.renewed` | 订阅续费扣款成功（排除首次建单 `subscription_create`） | 顺延订阅有效期 / 发放新一期权益 |
| `subscription.past_due` | 订阅续费扣款失败 | 标记逾期并引导客户通过门户更新支付方式 |
| `subscription.updated` | 订阅状态、周期或升降级方案变更 | 同步最新 `planCode`、`entitlements` 与 `currentPeriodEnd` |
| `subscription.expired` | 订阅终止或到期关闭 | 回收到期订阅权限 |

### 3. Push Webhook 签名验证与重试语义

每次履约投递均采用 `POST` 发送 JSON 请求体（超时 10 秒，不跟随 HTTP 重定向），并附带以下请求头：

- `Content-Type: application/json`
- `X-Stripe-V2-Event-Id: <eventId>`（确定性事件 ID，如 `ord_fulfilled_<orderId>`、`ord_refunded_<orderId>`、`sub_renew_<orderId>_<qualifier>`）
- `X-Stripe-V2-Signature: t=<unix_seconds>,v1=<hex_hmac_sha256>`

**验签与处理要点**：

1. 解析 `X-Stripe-V2-Signature` 中的时间戳 `t` 与签名 `v1`（支持多段逗号分隔），检查 `|now - t|` 在允许时间窗（建议 `300` 秒）内以防重放攻击。
2. 按 `${t}.${rawBody}` 构造签名原文，使用项目独立的明文履约密钥（在 `/admin` 生成）计算 `HMAC-SHA256` 十六进制摘要，并与 `v1` 做常量时间比对。
3. 基于 `eventId`（及业务侧 `orderId`）做幂等去重后处理业务状态。
4. **HTTP 响应语义**：返回任意 `2xx` 表示接收成功；返回 `429` 或 `5xx`（或网络超时）会触发平台在 `/webhook` 侧返回 `502` 且不写入 `webhook_events`，由 Stripe 按指数退避自动重推（也可在后台手动重推）；其他 `4xx`（如 `400`/`401`/`404`）视为永久失败，需人工排查后在后台重推。

### 4. Pull 主动查单（`GET /v1/orders/by-session/:sessionId`）

当用户通过 `fulfillment_redirect_url` 回跳到业务成功页而异步 Webhook 尚未抵达时，业务后端可主动发起 Pull 查单作为同步兜底：

- **鉴权方式**：请求头携带 `Authorization: Bearer <per_product_api_key>`（在 `/admin` 生成的项目 API key；履约签名密钥仅用于 Push Webhook 验签，不能作 Bearer 鉴权）。服务端会自动定位该 API key 所属的项目（严格按项目隔离，跨项目查询返回 `404 ORDER_NOT_FOUND`）。
- **行为说明**：若 D1 中尚无该 `sessionId` 的订单，接口会主动向 Stripe 拉取该 Checkout Session，在确认已支付后完成幂等入库并返回订单 JSON（字段与 Webhook 中的 `order` 对象一致）；若尚未支付则返回 `404 ORDER_NOT_FOUND`。

### 5. 退款、争议与部分退款保留权益语义

- **全额退款与争议吊销**：发生 `charge.refunded`（全额）或 `charge.dispute.created` 时，平台将订单状态置为 `refunded` / `disputed`（若为 `license` 项目同时吊销授权），并推送 `order.refunded` / `order.disputed`，下游应回收已发货权益。
- **部分退款保留权益**：当 Stripe 上操作部分退款（如退还运费或部分差价）时，平台仅将订单 `status` 更新为 `partially_refunded` 并累计 `amount_refunded`，**不会吊销**用户的既有数字权益、`license` 或 `donation` 状态，并向外部系统推送 `order.partially_refunded`。下游业务系统接收该事件时应仅记账或留痕，保留买家正常使用权限。

## 多端接入示例

### 服务端与 Apple 快捷指令接入

对于拥有自有后端的项目，应在业务后端调用校验接口，避免在可被查看源码的客户端侧直接放行：

```ts
const verifyRes = await fetch('https://billing.example.com/v1/licenses/verify', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    productId: 'my-app',
    licenseKey,
    requiredEntitlement: 'pro',
  }),
})

const data = await verifyRes.json()
if (!data.valid) {
  return Response.json(
    {
      ok: false,
      code: 'PAYMENT_REQUIRED',
      checkoutUrl: 'https://billing.example.com/v1/checkout/my-app/pro-monthly',
    },
    { status: 402 },
  )
}
```

### Chrome 扩展与 Web 前端接入

在项目设置中将前端 Origin（例如 `https://app.example.com` 或 `chrome-extension://<id>`）加入 `allowed_origins` 后，即可直接发起结账与设备绑定：

```ts
const BILLING_BASE = 'https://billing.example.com'
const PRODUCT_ID = 'my-extension'

export function openCheckout(planCode = 'pro-monthly') {
  window.open(`${BILLING_BASE}/v1/checkout/${PRODUCT_ID}/${planCode}`, '_blank')
}

export async function activateDevice(licenseKey: string, instanceId: string) {
  const res = await fetch(`${BILLING_BASE}/v1/licenses/activate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      productId: PRODUCT_ID,
      licenseKey,
      instanceId,
      instanceName: 'Chrome Desktop',
    }),
  })
  return res.json()
}
```

## 项目结构与数据模型

### 目录结构

```text
stripe/
├── assets/
│   └── logo.svg                 # 项目品牌图标
├── migrations/
│   ├── 0001_v2_initial.sql             # 核心 7 张表与索引初始 DDL
│   ├── 0002_plan_pricing.sql           # Stripe Product 关联与套餐价格元数据增量迁移
│   ├── 0003_orders_and_fulfillment.sql # 扩展 digital 产品与履约配置，新增 orders 与 fulfillment_deliveries 表
│   ├── 0004_order_email_sent_at.sql # 订单买家邮件发送时间
│   ├── 0005_checkout_visibility.sql # API-only 结账可见性（public_checkout/is_public）
│   ├── 0006_checkout_branding.sql # 项目级 Checkout 展示名与账单描述符
│   ├── 0007_product_api_key.sql # 独立项目 API key（与履约签名密钥拆分）
│   └── 0008_admin_audit_and_revocation.sql # 管理员 JWT 吊销表与审计日志
├── src/
│   ├── index.ts                        # 应用入口与按产品隔离的 CORS 中间件
│   ├── types.ts                        # 全量 TypeScript 领域类型与环境变量定义
│   ├── db.ts                           # D1 SQL 查询与写入封装层
│   ├── admin-page.ts                   # /admin 简体中文控制台（定价矩阵、订单与履约面板）
│   ├── pages.ts                        # /p/:productId/* 买家英文托管页面套件
│   ├── routes/
│   │   ├── v1.ts                       # /v1/* 公开目录、结账、Pull 查单、验权、激活与门户路由
│   │   ├── public.ts                   # /p/:productId/* 买家页面与兜底履约路由
│   │   ├── webhook.ts                  # /webhook Stripe 签名校验与 8 类事件处理
│   │   └── admin.ts                    # /admin 与 /admin/api/* 管理接口
│   └── services/
│       ├── admin-auth.ts               # HttpOnly JWT 会话签发与校验
│       ├── email.ts                    # Resend 品牌化邮件发送服务（支持 license/digital/donation）
│       ├── fulfillment.ts              # 外部履约事件构造、租约锁投递与失败重试逻辑
│       ├── license-keys.ts             # 加密随机授权码生成器
│       ├── license-service.ts          # 验权、设备激活与解绑核心领域逻辑
│       ├── pricing.ts                  # 精确十进制金额换算（含零小数货币）与格式化
│       ├── security.ts                 # HTML 转义、常量时间比对、AES-GCM 加密、HMAC 履约签名、SSRF 防护与 D1 限流
│       └── stripe.ts                   # Stripe Product/Price 自动创建、同步与幂等履约
├── tests/
│   └── platform.test.ts                # 基于 node:sqlite 的全流程端到端集成测试
├── package.json
├── tsconfig.json
└── wrangler.toml
```

### 数据库表职责

平台在 Cloudflare D1 中维护 9 张核心表（使用 SQLite 外键与唯一索引保证数据一致性）：

| 表名 | 职责说明 |
| --- | --- |
| `products` | 存储多项目基础配置（`license`/`digital`/`donation`）、`allowed_origins`、邮件开关与署名、设备上限、回跳模板、`stripe_product_id` 及外部履约配置（`fulfillment_webhook_url`、`fulfillment_secret_enc`、`fulfillment_redirect_url`） |
| `plans` | 存储项目下的多套餐定义、`stripe_price_id`、金额/货币/周期元数据、`entitlements` 与排序权重 |
| `orders` | 统一订单主表，记录所有结账的金额（`amount_subtotal`/`amount_total`/`amount_refunded`）、外部商品参数（`external_item_id`/`external_item_name`/`quantity`/`metadata_json`）、订单状态与履约状态 |
| `fulfillment_deliveries` | 外部履约 Webhook 投递表，通过确定性 `event_id`、租约锁（`locked_until`）、尝试次数与最近响应状态实现幂等投递与重推 |
| `licenses` | 存储授权密钥、持有邮箱、状态、订阅到期时间、`cancel_at_period_end` 及 Stripe 关联 ID |
| `license_activations` | 记录每张授权绑定的设备实例（`instance_id`、`instance_name`、首次激活与最近活跃时间） |
| `donations` | 记录赞赏与赞助订单金额、币种及状态 |
| `webhook_events` | 记录已成功处理的 Stripe 事件 ID，实现幂等去重 |
| `rate_limits` | 基于 D1 的固定窗口限流计数表，保护登录、重发邮件与门户接口 |

## 本地开发与测试

项目自带完整的端到端集成测试套件 [tests/platform.test.ts](tests/platform.test.ts)。测试使用 Node.js 24 内置的 `node:sqlite` 直接执行真实迁移 SQL（Structured Query Language，结构化查询语言）并模拟 Stripe 与邮件发送，无需连接线上账号即可验证全链路逻辑。

```bash
# TypeScript 静态类型检查
pnpm run typecheck

# 运行全量端到端集成测试（涵盖 CRUD、CORS、XSS、Webhook、设备激活、直接定价与脚本语法校验）
pnpm run test

# 启动本地 Wrangler 调试服务
pnpm run dev
```

## 常见问题

### 修改套餐价格时为何会生成新的 `stripe_price_id`

Stripe 的 `Price` 对象在创建后不允许原地修改金额和计费周期，以保证历史账单与既有订阅记录准确无误。在后台改价时，平台自动调用 Stripe API 创建新的 `Price` 替换当前套餐，并尝试将旧 `Price` 设为停用；对外结账链接 `/v1/checkout/:productId/:planCode` 保持不变，老用户的订阅不受影响。

### 为什么买家支付完成瞬间就能在成功页看到密钥

支付完成后，Stripe 会将买家重定向至 `/p/:productId/success?session_id=...`。即便此时异步 Webhook 尚未送达，成功页路由也会主动向 Stripe 反查该会话并执行幂等签发；随后抵达的 Webhook 会识别出已有记录并自动跳过，兼顾实时体验与数据一致性。

### 不想提供按周或按季订阅时如何关闭

进入 `/admin` 选中目标项目，在「套餐与定价」页的 5 档开关矩阵中保持「按周订阅」和「按季订阅」处于关闭状态（或将已开启的开关拨至关闭），再点击「保存定价方案」。未创建的关闭档位不会写入数据库或调用 Stripe；已上线的档位关闭后会立即从买家落地页与公开目录接口隐藏。
