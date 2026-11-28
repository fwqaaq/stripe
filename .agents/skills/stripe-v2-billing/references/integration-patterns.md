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

## 四、Cloudflare D1 部署与自定义域名Checklist

1. **D1 迁移顺序**：
   ```bash
   npx wrangler d1 execute stripe-v2 --remote --file=migrations/0001_v2_initial.sql
   npx wrangler d1 execute stripe-v2 --remote --file=migrations/0002_plan_pricing.sql
   ```
2. **必须配置的 4 个 Secrets**：
   `STRIPE_SECRET_KEY`、`STRIPE_WEBHOOK_SECRET`、`RESEND_API_KEY`、`ADMIN_SECRET`。
3. **绑定自定义域名避免国内网络阻断（强烈建议）**：
   - 在 Cloudflare Dashboard 打开 `stripe-v2` Worker → **Settings → Domains & Routes → `+ Add` → Custom Domain**，绑定托管于 Cloudflare DNS 的自定义子域（例如 `stripe.example.com`）。
   - 切勿仅从第三方 DNS 做普通 CNAME 指向 `*.workers.dev`，否则 Cloudflare 边缘会拒收不匹配的 Host 请求。
   - 绑定后同步更新本仓库 `wrangler.toml` 中的 `BASE_URL = "https://stripe.example.com"` 并执行 `pnpm run deploy`，确保邮件中的成功页、门户页与 Webhook 回跳 URL 一致生效。
