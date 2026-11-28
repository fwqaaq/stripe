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
  - 请求体：`{ productId, planCode?, customerEmail?, clientReferenceId?, successUrl?, cancelUrl? }`。
  - 注意：`successUrl` 与 `cancelUrl` 必须命中当前项目的 `allowed_origins`（且为 `http:`/`https:`），否则返回 `400 INVALID_REDIRECT_URL`。
  - 成功返回 `201`：`{ sessionId, url, planCode }`。
- **`GET /v1/checkout-sessions/:sessionId/status`**
  - 用于支付后前端轮询：若数据库已落库则直接返回；若 Webhook 延迟则主动向 Stripe 反查并幂等履约。
  - 就绪响应（授权项目）：`{ status: "ready", kind: "license", productId, planCode, planName, licenseKey, email, activationUrl }`。
  - 等待中：`{ status: "pending" }`。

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
| `NOT_A_LICENSE_PRODUCT` | `400` | 目标项目为 `donation` 类型，不发放 License Key |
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
| `GET /p/:productId/success` | 支付成功页；支持 `session_id` 同步反查 Stripe 兜底发卡、显示 License Key 与一键激活按钮 |
| `GET /p/:productId/cancel` | 支付取消返回页 |
| `GET / POST /p/:productId/resend-key` | 买家重发密钥页（按 IP 每 15 分钟 10 次、按 `productId+email` 每 15 分钟 3 次防刷限流，且统一响应不泄露邮箱存在性） |
| `GET / POST /p/:productId/portal` | 输入 `licenseKey` 重定向至 Stripe Customer Portal |
| `GET /p/:productId/privacy` | 按项目与支持邮箱动态生成的隐私说明页 |
| `GET /p/:productId/support` | 重定向至项目 `support_email` 或全局 `SUPPORT_EMAIL` |

---

## 四、管理控制台与自动化 API（`/admin/api/*`）

- **认证**：`POST /admin/login` `{ secret }`（IP 限流 15 分钟 10 次），或每次请求附带 `X-Admin-Secret: <ADMIN_SECRET>`。
- **产品管理**：
  - `GET /admin/api/products` · `GET /admin/api/products/:id`
  - `POST /admin/api/products`：`{ id, name, kind, key_prefix?, allowed_origins?, from_name?, support_email?, max_activations?, activation_redirect_template? }`
  - `PATCH /admin/api/products/:id` · `DELETE /admin/api/products/:id`（软停用）
- **套餐与 Stripe Price 同步**：
  - `GET / POST /admin/api/products/:productId/plans`
    - 直接传定价：`{ code, name, mode, amount, currency, billing_interval?, billing_interval_count?, entitlements?, max_activations?, sort_order? }`
    - 或传已有 Price：`{ code, name, mode, stripe_price_id, sync_from_stripe: true, entitlements? }`
  - `PATCH / DELETE /admin/api/plans/:planId`（改价会自动创建新 Stripe Price 并停用旧 Price）
  - `POST /admin/api/plans/:planId/sync-price`（从 Stripe 拉取最新金额与周期元数据）
- **授权与设备管理**：
  - `GET /admin/api/licenses?productId=&email=&status=&limit=`
  - `POST /admin/api/licenses`（手工发卡）：`{ productId, planCode?, email, entitlements?, maxActivations?, expiresAt? }`（返回 `201 { ok, key, ... }`）
  - `POST /admin/api/licenses/:key/revoke` · `POST /admin/api/licenses/:key/restore`
  - `GET /admin/api/licenses/:key/activations` · `DELETE /admin/api/activations/:id`（踢出指定设备）
  - `GET /admin/api/donations?productId=&email=&limit=`

---

## 五、Webhook 事件与 D1 表结构

- **`POST /webhook`** 校验 `stripe-signature` 后利用 `webhook_events` 去重，处理：
  - `checkout.session.completed`、`checkout.session.async_payment_succeeded`（幂等签发并发送邮件）
  - `invoice.payment_succeeded`（续费顺延 `expires_at`）、`invoice.payment_failed`（置为 `past_due`）
  - `customer.subscription.updated`（同步状态、到期时间、`cancel_at_period_end` 及升降级套餐权限/设备数）、`customer.subscription.deleted`（过期/取消）
  - `charge.refunded`（全额退款标为 `refunded`）、`charge.dispute.created`（拒付争议将授权标为 `revoked`）
- **D1 核心表**（见 `migrations/0001_v2_initial.sql` 与 `migrations/0002_plan_pricing.sql`）：
  `products`、`plans`、`licenses`、`license_activations`、`donations`、`webhook_events`、`rate_limits`。
