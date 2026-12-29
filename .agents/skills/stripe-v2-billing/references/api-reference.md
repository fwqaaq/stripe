# Stripe v2 API 与数据模型参考

所有 `/v1/*` 接口无需管理员密钥（跨域由产品级 `allowed_origins` 控制）；所有 `/admin/api/*` 接口须在请求头携带 `X-Admin-Secret: <ADMIN_SECRET>` 或通过 `/admin/login` 获取 `HttpOnly` JWT Cookie（`stripe_admin_session`，有效期 8 小时）。

---

## 一、公开与客户端接口（`/v1/*`）

### 1. 健康检查与产品目录

- **`GET /v1/health`**
  - 响应：`200` `{"ok":true,"version":"2.0.0"}`
- **`GET /v1/products/:productId`**
  - 查询启用中产品（`active = 1`）及其启用套餐列表。
  - 成功响应（`200`）：
    ```json
    {
      "id": "my-app",
      "name": "My App Pro",
      "kind": "license",
      "maxActivations": 3,
      "plans": [
        {
          "code": "pro-monthly",
          "name": "Pro Monthly",
          "mode": "subscription",
          "unitAmount": 990,
          "currency": "usd",
          "billingInterval": "month",
          "billingIntervalCount": 1,
          "formattedPrice": "$9.90 / month",
          "entitlements": ["pro"],
          "maxActivations": null
        }
      ]
    }
    ```
  - 未找到或已停用返回 `404` `{"error":"Product not found.","code":"PRODUCT_NOT_FOUND"}`。

### 2. 结账与履约查询

- **`GET /v1/checkout/:productId`** / **`GET /v1/checkout/:productId/:planCode`**
  - 创建 Stripe Checkout Session 并返回 `303` 重定向。
  - 支持查询参数：`plan`（默认取排序第一的启用套餐）、`email`、`ref`（写入 `client_reference_id`）。
- **`POST /v1/checkout-sessions`**
  - 请求体：`{ productId, planCode?, customerEmail?, clientReferenceId?, successUrl?, cancelUrl?, externalItemId?, externalItemName?, quantity?, allowPromotionCodes?, metadata? }`。
  - 新增字段约束：
    - `externalItemId`：`string`（1–128 字符，trim 后非空）
    - `externalItemName`：`string`（1–200 字符，trim 后非空）
    - `quantity`：`integer`（`1`–`99`，默认 `1`）
    - `allowPromotionCodes`：`boolean`
    - `metadata`：`Record<string, string>`（最多 40 项，key 1–40 字符，value ≤ 500 字符；禁止平台保留键 `product_id`、`plan_id`、`plan_code`、`external_item_id`、`external_item_name`，命中返回 `400 RESERVED_METADATA_KEY`）。
  - 注意：`successUrl` 与 `cancelUrl` 必须命中当前项目的 `allowed_origins`（且为 `http:`/`https:`），否则返回 `400 INVALID_REDIRECT_URL`。
  - 成功返回 `201`：`{ sessionId, url, planCode }`。
- **`GET /v1/checkout-sessions/:sessionId/status`**
  - 用于支付后前端轮询：若数据库已落库则直接返回；若 Webhook 延迟则主动向 Stripe 反查并幂等履约。
  - 就绪响应：
    - `license`：`{ status: "ready", kind: "license", productId, planCode, planName, licenseKey, email, activationUrl }`
    - `digital`：`{ status: "ready", kind: "digital", productId, planCode, planName, orderId, orderStatus, fulfillmentStatus, externalItemId, externalItemName, quantity, amountSubtotal, amountTotal, amountRefunded, currency, redirectUrl }`
    - `donation`：`{ status: "ready", kind: "donation", productId, planCode, planName, email }`
  - 等待中或未支付：`{ status: "pending" }`。
- **`GET /v1/orders/by-session/:sessionId`**（外部履约 Pull 查单）
  - 鉴权：请求头必须携带 `Authorization: Bearer <per_product_api_key>`（项目 API key；履约签名密钥仅用于 Push Webhook 验签）（未提供、无效或未配置 `FULFILLMENT_MASTER_KEY` 返回 `401 UNAUTHORIZED`）。
  - 行为：按 API key 所属 `productId` 严格隔离；若 `orders` 表尚无该 `sessionId`，自动反查 Stripe Checkout Session 并在确认已支付后幂等入库（跨项目或未支付均返回 `404 ORDER_NOT_FOUND`）。
  - 成功返回 `200`（与履约 Webhook 中的 `order` 对象完全同构）：
    ```json
    {
      "id": "ord_...",
      "productId": "shopanything",
      "planId": "plan_...",
      "planCode": "tier_10",
      "planName": "Tier $10",
      "kind": "digital",
      "mode": "payment",
      "status": "paid",
      "fulfillmentStatus": "delivered",
      "email": "buyer@example.com",
      "clientReferenceId": "biz_order_123",
      "externalItemId": "sku_42",
      "externalItemName": "Digital Pack",
      "quantity": 1,
      "amountSubtotal": 1000,
      "amountTotal": 1000,
      "amountRefunded": 0,
      "currency": "usd",
      "entitlements": [],
      "metadata": { "biz_order_id": "biz_order_123" },
      "items": [
        {
          "externalItemId": "sku_42",
          "externalItemName": "Digital Pack",
          "planCode": "tier_10",
          "quantity": 1,
          "amountSubtotal": 1000,
          "amountTotal": 1000
        }
      ],
      "stripeSessionId": "cs_...",
      "stripePaymentIntentId": "pi_...",
      "stripeCustomerId": "cus_...",
      "stripeSubId": null,
      "licenseKey": null,
      "currentPeriodEnd": null,
      "cancelAtPeriodEnd": false,
      "fulfilledAt": "2026-01-01T00:00:00.000Z",
      "createdAt": "2026-01-01T00:00:00.000Z",
      "updatedAt": "2026-01-01T00:00:00.000Z"
    }
    ```

### 3. 授权校验、设备激活与自助门户

- **`POST /v1/licenses/verify`**
  - 请求体：`{ productId, licenseKey, instanceId?, requiredEntitlement? }`（`licenseKey` 会自动 `trim().toUpperCase()`）。
  - 校验通过返回 `200`：
    ```json
    {
      "valid": true,
      "code": "OK",
      "productId": "my-app",
      "planCode": "pro-monthly",
      "entitlements": ["pro"],
      "status": "active",
      "mode": "subscription",
      "email": "user@example.com",
      "expiresAt": "2027-01-01T00:00:00.000Z",
      "cancelAtPeriodEnd": false,
      "activations": { "used": 1, "max": 3 }
    }
    ```
- **`POST /v1/licenses/activate`**
  - 请求体：`{ productId, licenseKey, instanceId, instanceName? }`（`instanceName` 最长截取 80 字符）。
  - 成功返回 `200` 与上述一致的授权结构（`activations.used` 自动递增）。
  - 当该授权已绑定设备且未激活新设备，超出 `max_activations` 时返回 `409`：
    `{"valid":false,"code":"ACTIVATION_LIMIT_REACHED","message":"...","activations":{"used":3,"max":3}}`。
- **`POST /v1/licenses/deactivate`**
  - 请求体：`{ productId, licenseKey, instanceId }`，解绑设备并释放席位；返回 `{ ok: true, deactivated: boolean, activations }`。
- **`POST /v1/portal`**
  - 请求体：`{ productId, licenseKey, returnUrl? }`，返回 `{ url }` 跳转 Stripe 自助账单门户；基于 `portal:<ip>` 每 15 分钟限流 10 次（超限返回 `429 RATE_LIMITED`）。

---

## 二、`verify` / `activate` 错误码全集

| 错误码 `code` | 默认 HTTP | 含义与建议处理方式 |
| --- | --- | --- |
| `MISSING_PARAMETERS` | `400` | 缺少必填字段（`productId`、`licenseKey` 或激活时的 `instanceId`） |
| `PRODUCT_NOT_FOUND` | `404` | 产品不存在或已停用（`active = 0`） |
| `NOT_A_LICENSE_PRODUCT` | `400` | 目标项目为 `digital` 或 `donation` 类型，不发放 License Key |
| `LICENSE_NOT_FOUND` | `200`（解绑时 `404`） | 未找到该授权码，提示检查输入 |
| `LICENSE_REVOKED` | `200` | 授权已被后台撤销或发生拒付争议（`charge.dispute.created`） |
| `LICENSE_REFUNDED` | `200` | 订单已全额退款 |
| `SUBSCRIPTION_PAST_DUE` | `200` | 订阅扣款逾期，引导进入自助门户更新支付方式 |
| `SUBSCRIPTION_EXPIRED` | `200` | 订阅终止或 `expires_at <= now` |
| `ENTITLEMENT_MISSING` | `200` | 当前套餐未包含 `requiredEntitlement` |
| `INSTANCE_REQUIRED` | `400` | 该授权设置了 `max_activations` 上限，校验时必须传 `instanceId` |
| `INSTANCE_NOT_ACTIVATED` | `200` | 当前 `instanceId` 尚未激活，引导前端或客户端先调用 `/v1/licenses/activate` |
| `ACTIVATION_LIMIT_REACHED` | `409` | 激活设备数已达上限，引导解绑旧设备或购买新授权 |

---

## 三、买家托管页面（`/p/:productId/*`）

| 路径 | 职责说明 |
| --- | --- |
| `GET /p/:productId` | 英文多套餐落地页（自动展示价格、周期、权限标签与结账按钮） |
| `GET /p/:productId/success` | 支付成功页；支持 `session_id` 同步反查 Stripe 兜底履约：`license` 展示密钥与激活按钮，`digital` 展示订单确认与 `fulfillment_redirect_url` 回跳按钮，`donation` 展示感谢页 |
| `GET /p/:productId/cancel` | 支付取消返回页 |
| `GET / POST /p/:productId/resend-key` | 买家重发密钥页（按 IP 每 15 分钟 10 次、按 `productId+email` 每 15 分钟 3 次防刷限流；`digital`/`donation` 返回无密钥提示页） |
| `GET / POST /p/:productId/portal` | `license` 通过 `licenseKey`、`digital` 订阅项目通过 `email + orderId` 重定向至 Stripe Customer Portal（无订阅套餐的 `digital` 项目展示无门户提示页） |
| `GET /p/:productId/privacy` | 按项目与支持邮箱动态生成的隐私说明页 |
| `GET /p/:productId/support` | 重定向至项目 `support_email` 或全局 `SUPPORT_EMAIL` |

---

## 四、管理控制台与自动化 API（`/admin/api/*`）

- **认证**：`POST /admin/login` `{ secret }`（IP 限流 15 分钟 10 次），或每次请求附带 `X-Admin-Secret: <ADMIN_SECRET>`。
- **产品与履约密钥管理**：
  - `GET /admin/api/products` · `GET /admin/api/products/:id`（返回字段含 `has_fulfillment_secret` 布尔标记，不暴露密文）
  - `POST /admin/api/products`：`{ id, name, kind, key_prefix?, allowed_origins?, from_name?, support_email?, max_activations?, activation_redirect_template?, send_buyer_email?, fulfillment_webhook_url?, fulfillment_redirect_url? }`（`kind` 支持 `'license' | 'digital' | 'donation'`）
  - `PATCH /admin/api/products/:id` · `DELETE /admin/api/products/:id`（软停用；`fulfillment_webhook_url` 须为通过 SSRF 校验的 HTTPS URL）
  - `POST /admin/api/products/:id/fulfillment-secret`：生成或轮换项目独立履约签名密钥（需已配置 `FULFILLMENT_MASTER_KEY`），返回 `200 { ok: true, productId, secret }`（明文仅返回一次，仅用于 Push Webhook HMAC 签名）
  - `POST /admin/api/products/:id/api-key`：生成或轮换项目独立 API key（需已配置 `FULFILLMENT_MASTER_KEY`），返回 `200 { ok: true, productId, apiKey, prefix }`（明文仅返回一次，用于 Pull 查单 / API-only 结账 / status 的 Bearer 鉴权）
- **套餐与 Stripe Price 同步**：
  - `GET / POST /admin/api/products/:productId/plans`
    - 直接传定价：`{ code, name, mode, amount, currency, billing_interval?, billing_interval_count?, entitlements?, max_activations?, sort_order? }`
    - 或传已有 Price：`{ code, name, mode, stripe_price_id, sync_from_stripe: true, entitlements? }`
  - `PATCH / DELETE /admin/api/plans/:planId`（改价会自动创建新 Stripe Price 并停用旧 Price）
  - `POST /admin/api/plans/:planId/sync-price`（从 Stripe 拉取最新金额与周期元数据）
- **授权、订单、履约投递与赞赏管理**：
  - `GET /admin/api/licenses?productId=&email=&status=&limit=`
  - `POST /admin/api/licenses`（仅限 `license` 项目手工发卡）：`{ productId, planCode?, email, entitlements?, maxActivations?, expiresAt? }`（返回 `201 { ok, key, ... }`）
  - `POST /admin/api/licenses/:key/revoke` · `POST /admin/api/licenses/:key/restore`
  - `GET /admin/api/licenses/:key/activations` · `DELETE /admin/api/activations/:id`（踢出指定设备）
  - `GET /admin/api/orders?productId=&email=&status=&fulfillmentStatus=&limit=`：查询统一订单列表并附带每笔订单的 `deliveries` 投递历史（`status`：`paid | past_due | partially_refunded | refunded | disputed | expired`；`fulfillmentStatus`：`not_applicable | pending | delivered | failed`）
  - `GET /admin/api/fulfillments?orderId=&productId=&status=&limit=`：查询履约 Webhook 投递记录（`status`：`pending | delivered | failed`）
  - `POST /admin/api/fulfillments/:eventId/retry`：手动重推指定 `eventId` 的履约 Webhook，成功返回 `200 { ok: true, result }`，失败返回 `502 { ok: false, result }`
  - `GET /admin/api/donations?productId=&email=&limit=`

---

## 五、Stripe Webhook、外部履约推送与 D1 表结构

### 1. Stripe 入站 Webhook（`POST /webhook`）

校验 `stripe-signature` 后利用 `webhook_events` 去重（若外部履约推送遭遇 `429`/`5xx`/超时等可重试故障，`/webhook` 返回 `502` 且不写入 `webhook_events` 以便 Stripe 重试），处理以下 8 类事件：

- `checkout.session.completed`、`checkout.session.async_payment_succeeded`（幂等写入 `orders` 与对应 `license`/`donation`，按 `send_buyer_email` 发信，并在配置后推送 `order.fulfilled`）
- `invoice.payment_succeeded`（续费顺延 `current_period_end` / `expires_at`；非首次建单时推送 `subscription.renewed`）、`invoice.payment_failed`（置为 `past_due`，推送 `subscription.past_due`）
- `customer.subscription.updated`（同步状态、到期时间、`cancel_at_period_end` 及升降级套餐权限/设备数，推送 `subscription.updated`）、`customer.subscription.deleted`（订单与授权标为 `expired`，赞赏标为 `cancelled`，推送 `subscription.expired`）
- `charge.refunded`（**部分退款**将订单标为 `partially_refunded` 并累计 `amount_refunded`，保留权益与 `license`/`donation` 状态，推送 `order.partially_refunded`；**全额退款**将订单、授权、赞赏均标为 `refunded`，推送 `order.refunded`）
- `charge.dispute.created`（拒付争议将订单标为 `disputed`、授权标为 `revoked`、赞赏标为 `refunded`，推送 `order.disputed`）

### 2. 外部履约 Push Webhook 契约

- **请求方法与超时**：`POST <fulfillment_webhook_url>`，超时 `10000ms`，禁止跟随重定向（`redirect: 'error'`）。
- **请求头**：
  - `Content-Type: application/json`
  - `X-Stripe-V2-Event-Id: <eventId>`（如 `ord_fulfilled_<orderId>`、`ord_part_refund_<orderId>`、`ord_refunded_<orderId>`、`ord_disputed_<orderId>`、`sub_renew_<orderId>_<qualifier>`、`sub_past_due_<orderId>_<qualifier>`、`sub_updated_<orderId>_<qualifier>`、`sub_expired_<orderId>`）
  - `X-Stripe-V2-Signature: t=<unix_seconds>,v1=<hex_hmac_sha256>`（签名原文为 `${t}.${rawBody}`，密钥为项目独立履约密钥明文）
- **请求体结构（`FulfillmentWebhookPayload`）**：
  ```json
  {
    "eventId": "ord_fulfilled_ord_...",
    "eventType": "order.fulfilled",
    "occurredAt": "2026-01-01T00:00:00.000Z",
    "order": { "...同 GET /v1/orders/by-session/:sessionId 返回结构..." }
  }
  ```
  - `eventType` 枚举：`order.fulfilled`、`order.partially_refunded`、`order.refunded`、`order.disputed`、`subscription.renewed`、`subscription.past_due`、`subscription.updated`、`subscription.expired`。
- **响应语义**：`2xx` 记为 `delivered`；`429`、`5xx` 或网络错误视为 `retryable`（触发 Stripe `/webhook` `502` 重试）；其他 `4xx` 视为 `permanent` 失败。

### 3. D1 核心表（9 张）

见 `migrations/0001_v2_initial.sql` 至 `0008_admin_audit_and_revocation.sql`（含 0004 订单邮件时间、0005 结账可见性、0006 Checkout 品牌、0007 独立 API key、0008 管理员审计/吊销）：
`products`、`plans`、`orders`、`fulfillment_deliveries`、`licenses`、`license_activations`、`donations`、`webhook_events`、`rate_limits`。
