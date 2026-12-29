# Stripe v2 集成模板与运维实践

## 一、快速初始化新项目与套餐（`X-Admin-Secret`）

无需手工点击控制台时，可通过脚本调用 `/admin/api/*` 一次性完成建项、绑定开关定价套餐与签发测试密钥：

```bash
STRIPE_BASE="https://billing.example.com"
ADMIN_SECRET="your-admin-secret"

# 1. 创建项目（含 Apple 快捷指令回调模板与设备上限）
curl -fsS -X POST "$STRIPE_BASE/admin/api/products" \
  -H "Content-Type: application/json" \
  -H "X-Admin-Secret: $ADMIN_SECRET" \
  -d '{
    "id": "my-tool",
    "name": "我的工具 Pro",
    "kind": "license",
    "key_prefix": "TOOL",
    "allowed_origins": "https://tool.example.com",
    "max_activations": 3,
    "activation_redirect_template": "shortcuts://run-shortcut?name=%E6%88%91%E7%9A%84%E5%B7%A5%E5%85%B7%20Pro&input=text&text=LICENSE:{{key}}"
  }'

# 2. 创建月度订阅套餐（自动在 Stripe 生成 Product 与 Price）
curl -fsS -X POST "$STRIPE_BASE/admin/api/products/my-tool/plans" \
  -H "Content-Type: application/json" \
  -H "X-Admin-Secret: $ADMIN_SECRET" \
  -d '{
    "code": "pro-monthly",
    "name": "Pro 月度会员",
    "mode": "subscription",
    "amount": 4.9,
    "currency": "usd",
    "billing_interval": "month",
    "entitlements": ["pro"]
  }'

# 3. 手工签发一张测试授权码
curl -fsS -X POST "$STRIPE_BASE/admin/api/licenses" \
  -H "Content-Type: application/json" \
  -H "X-Admin-Secret: $ADMIN_SECRET" \
  -d '{
    "productId": "my-tool",
    "planCode": "pro-monthly",
    "email": "tester@example.com"
  }'
```

---

## 二、业务后端验权与主备容灾模式（Node / Cloudflare Workers）

当业务服务部署在中国大陆（如 NAS Docker）时，应支持主域名（Cloudflare Custom Domain）与备用域名（如 `*.workers.dev`）容灾切换，并在错误透传中保留网络错误码（如 `ETIMEDOUT`、`HTTP 502`）以便定位：

```ts
type VerifyResult = {
  valid: boolean
  code: string
  message?: string
  planCode?: string
  entitlements?: string[]
  activations?: { used: number; max: number | null }
}

export async function verifyLicenseWithFallback(
  endpoints: string[],
  payload: {
    productId: string
    licenseKey: string
    instanceId?: string
    requiredEntitlement?: string
  },
): Promise<VerifyResult> {
  let lastError = 'Stripe 授权服务不可达'

  for (const base of endpoints) {
    const cleanBase = base.trim().replace(/\/+$/, '')
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        const res = await fetch(`${cleanBase}/v1/licenses/verify`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
          signal: AbortSignal.timeout(12_000),
        })
        const text = await res.text()
        const json = JSON.parse(text) as VerifyResult
        if (res.status < 500 || json.code) return json
        lastError = `HTTP ${res.status}`
      } catch (err) {
        lastError = err instanceof Error ? err.message : String(err)
      }
    }
  }

  return { valid: false, code: 'STRIPE_UNAVAILABLE', message: lastError }
}
```

### 防绕过最佳实践

- **不要只在前端隐蔽按钮**：客户端传给后端的下载链接或处理结果接口必须再验证一次（例如由业务后端在验权通过后签发短期有效的 HMAC-SHA256 票据 `exp` + `sig`），避免恶意用户跳过入口接口直接请求资源地址。
- **使用已有启动模板**：如果要构建的是 Apple 快捷指令 + 网页控制台 + Stripe 商业化服务，优先直接使用 `shortcut-starter`（已内置完整 `stripe-guard.ts`、设备激活流、402 引导与 HMAC 票据签发）。

---

## 三、纯前端 Web / Chrome 扩展集成要点

1. **必须配置 `allowed_origins`**：
   - Web 前端：`https://app.example.com`
   - Chrome 扩展（MV3）：`chrome-extension://<your-extension-id>`
   - 本地开发按需临时追加：`http://localhost:5173`
2. **结账流程**：
   - 使用 `window.open('https://billing.example.com/v1/checkout/my-ext/pro-monthly', '_blank')`，或在前端调用 `POST /v1/checkout-sessions` 传入当前扩展/页面的 `successUrl` 与 `cancelUrl`。
3. **持久化本地凭据**：
   - 浏览器端在 `localStorage`（Chrome 扩展在 `chrome.storage.local`）同时持久化一个稳定随机生成的 `instanceId` 和用户激活成功的 `licenseKey`。
   - 启动或触发 Pro 功能前先调用 `/v1/licenses/activate`（首次）或 `/v1/licenses/verify`（日常校验）；建议在后台做 60 秒以内的短 TTL 缓存，但不要永久离线信任本地存储。

---

## 四、数字商品外部履约模式（以 ShopAnything 为例）

适用于不发放 License Key、由下游业务系统自行发放积分、充值、会员直充或数字资产的 `kind = "digital"` 项目。

### 1. 平台侧初始化（固定价档 + 履约签名密钥 + API key）

```bash
STRIPE_BASE="https://billing.example.com"
ADMIN_SECRET="your-admin-secret"

# 1. 创建 digital 项目（配置 Webhook、成功回跳模板与买家发信开关）
curl -fsS -X POST "$STRIPE_BASE/admin/api/products" \
  -H "Content-Type: application/json" \
  -H "X-Admin-Secret: $ADMIN_SECRET" \
  -d '{
    "id": "shopanything",
    "name": "ShopAnything",
    "kind": "digital",
    "allowed_origins": "https://shop.example.com",
    "send_buyer_email": 1,
    "fulfillment_webhook_url": "https://shop.example.com/api/billing/webhook",
    "fulfillment_redirect_url": "https://shop.example.com/checkout/success?session_id={{session_id}}&order_id={{order_id}}&item_id={{external_item_id}}"
  }'

# 2. 生成或轮换项目独立履约签名密钥（仅 Push Webhook HMAC 签名；需先配置 FULFILLMENT_MASTER_KEY；明文仅返回一次）
curl -fsS -X POST "$STRIPE_BASE/admin/api/products/shopanything/fulfillment-secret" \
  -H "X-Admin-Secret: $ADMIN_SECRET"

# 2b. 生成项目独立 API key（Pull 查单 / API-only 结账 / status 的 Bearer 鉴权；明文仅返回一次）
curl -fsS -X POST "$STRIPE_BASE/admin/api/products/shopanything/api-key" \
  -H "X-Admin-Secret: $ADMIN_SECRET"

# 3. 预建固定价档（下游商品按原价映射到对应固定 planCode）
curl -fsS -X POST "$STRIPE_BASE/admin/api/products/shopanything/plans" \
  -H "Content-Type: application/json" \
  -H "X-Admin-Secret: $ADMIN_SECRET" \
  -d '{
    "code": "tier_10",
    "name": "Standard $10",
    "mode": "payment",
    "amount": 10,
    "currency": "usd"
  }'
```

### 2. 下游建单：价档绑定与参数透传

下游服务端在发起结账前，根据自身商品 SKU 与原价映射到固定 `planCode`（不从前端信任价格或 `planCode`），再调用 `POST /v1/checkout-sessions`：

```ts
const res = await fetch(`${STRIPE_BASE}/v1/checkout-sessions`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    productId: 'shopanything',
    planCode: resolvedPlanCode, // 由下游服务端根据商品原价查表决定
    customerEmail: buyerEmail,
    clientReferenceId: localOrderId,
    externalItemId: sku.id,
    externalItemName: sku.title,
    quantity: itemQuantity,
    allowPromotionCodes: true,
    metadata: {
      biz_order_id: localOrderId,
      user_id: currentUserId,
    }, // 禁止包含 product_id / plan_id / plan_code / external_item_id / external_item_name
    successUrl: `https://shop.example.com/checkout/success?session_id={CHECKOUT_SESSION_ID}`,
    cancelUrl: `https://shop.example.com/items/${sku.id}`,
  }),
})
```

### 3. Push Webhook 验签、防篡改校验与幂等发货

1. **验签与防重放**：从请求头提取 `X-Stripe-V2-Signature: t=<unix_seconds>,v1=<hex>`，校验 `Math.abs(now - t) <= 300`，用项目履约密钥对 `${t}.${rawBody}` 计算 `HMAC-SHA256` 并做常量时间比对。
2. **严格价档与折前原价校验（防低价档买高价商品）**：
   - 先用 `order.externalItemId`（或 `order.metadata.biz_order_id`）查出下游待履约商品；
   - 核对 `order.planCode`（与 `order.items[0].planCode`）**必须等于**该商品绑定的固定价档；
   - 核对 `order.amountSubtotal`（**折前原价**，而非允许优惠码折后的 `amountTotal`）、`order.currency`、`order.quantity` 不低于预期商品原价总额；
   - 上述任一不匹配应拒绝自动发货并告警，返回 `422`（平台视为永久失败不无限重试，人工介入核查）。
3. **幂等与重试语义**：
   - 使用 `X-Stripe-V2-Event-Id` 与 `order.id` 做数据库唯一约束去重，同一 `order.fulfilled` 重复投递直接返回 `200`；
   - 下游临时异常（数据库连接抖动等）返回 `500` 或 `429`，平台会在 Stripe `/webhook` 侧返回 `502` 且不落库 `webhook_events`，由 Stripe 自动指数退避重试（也可在 `/admin`「订单与履约」或 `POST /admin/api/fulfillments/:eventId/retry` 手动重推）。

### 4. 成功页 Pull 查单兜底

买家支付后通过 `fulfillment_redirect_url` 跳转回 `https://shop.example.com/checkout/success?session_id=...` 时，若 Webhook 尚未到达，下游后端可主动 Pull 一次（与 Webhook 共用同一套校验与幂等入库函数）：

```ts
const pullRes = await fetch(
  `${STRIPE_BASE}/v1/orders/by-session/${encodeURIComponent(sessionId)}`,
  {
    headers: {
      Authorization: `Bearer ${SHOPANYTHING_API_KEY}`,
    },
  },
)
if (pullRes.ok) {
  const order = await pullRes.json()
  // 执行与 order.fulfilled 相同的价档/折前价校验与幂等发货逻辑
}
```

### 5. 退款与争议处理语义

- **`order.refunded`（全额退款）与 `order.disputed`（拒付争议）**：立即吊销或回滚该 `order.id` 对应的数字权益/积分/权限，并更新本地订单状态。
- **`order.partially_refunded`（部分退款，如退运费/部分差价）**：仅记录 `order.amountRefunded` 与 `partially_refunded` 状态，**保留买家既有权益**，不得自动回收商品权限。

---

## 五、Cloudflare D1 部署与自定义域名 Checklist

1. **D1 迁移顺序**：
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
2. **必须配置的 Secrets**：
   `STRIPE_SECRET_KEY`、`STRIPE_WEBHOOK_SECRET`、`RESEND_API_KEY`、`ADMIN_SECRET`；启用外部履约 / `digital` 项目时必须额外配置 `FULFILLMENT_MASTER_KEY`（32 字节以上高熵随机字符串）。
3. **绑定自定义域名避免国内网络阻断（强烈建议）**：
   - 在 Cloudflare Dashboard 打开 `stripe-v2` Worker → **Settings → Domains & Routes → `+ Add` → Custom Domain**，绑定托管于 Cloudflare DNS 的自定义子域（例如 `stripe.example.com`）。
   - 切勿仅从第三方 DNS 做普通 CNAME 指向 `*.workers.dev`，否则 Cloudflare 边缘会拒收不匹配的 Host 请求。
   - 绑定后同步更新本仓库 `wrangler.toml` 中的 `BASE_URL = "https://stripe.example.com"` 并执行 `pnpm run deploy`，确保邮件中的成功页、门户页与 Webhook 回跳 URL 一致生效。
