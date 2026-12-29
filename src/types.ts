export type ProductKind = 'license' | 'digital' | 'donation'
export type CheckoutMode = 'payment' | 'subscription'
export type BillingInterval = 'day' | 'week' | 'month' | 'year'
export type LicenseStatus = 'active' | 'past_due' | 'revoked' | 'refunded' | 'expired'
export type DonationStatus = 'active' | 'refunded' | 'cancelled'
export type OrderStatus =
  | 'paid'
  | 'past_due'
  | 'partially_refunded'
  | 'refunded'
  | 'disputed'
  | 'expired'
export type FulfillmentStatus = 'not_applicable' | 'pending' | 'delivered' | 'failed'
export type FulfillmentDeliveryStatus = 'pending' | 'delivered' | 'failed'
export type FulfillmentEventType =
  | 'order.fulfilled'
  | 'order.partially_refunded'
  | 'order.refunded'
  | 'order.disputed'
  | 'subscription.renewed'
  | 'subscription.past_due'
  | 'subscription.updated'
  | 'subscription.expired'

export type LicenseVerifyCode =
  | 'OK'
  | 'MISSING_PARAMETERS'
  | 'PRODUCT_NOT_FOUND'
  | 'NOT_A_LICENSE_PRODUCT'
  | 'LICENSE_NOT_FOUND'
  | 'LICENSE_REVOKED'
  | 'LICENSE_REFUNDED'
  | 'SUBSCRIPTION_PAST_DUE'
  | 'SUBSCRIPTION_EXPIRED'
  | 'ENTITLEMENT_MISSING'
  | 'INSTANCE_REQUIRED'
  | 'INSTANCE_NOT_ACTIVATED'
  | 'ACTIVATION_LIMIT_REACHED'

export type Bindings = {
  DB: D1Database
  STRIPE_SECRET_KEY: string
  STRIPE_WEBHOOK_SECRET: string
  BASE_URL: string
  RESEND_API_KEY: string
  RESEND_FROM_EMAIL: string
  RESEND_FROM_NAME?: string
  RESEND_FROM?: string
  ADMIN_SECRET: string
  SUPPORT_EMAIL: string
  FULFILLMENT_MASTER_KEY?: string
  ALLOW_FULFILLMENT_SECRET_API_AUTH?: string
}

export interface Product {
  id: string
  name: string
  kind: ProductKind
  key_prefix: string
  allowed_origins: string
  from_name: string | null
  support_email: string | null
  max_activations: number | null
  activation_redirect_template: string | null
  stripe_product_id: string | null
  send_buyer_email: 0 | 1
  fulfillment_webhook_url: string | null
  fulfillment_secret_enc: string | null
  api_key_enc: string | null
  api_key_prefix: string | null
  fulfillment_redirect_url: string | null
  public_checkout: 0 | 1
  checkout_display_name: string | null
  statement_descriptor: string | null
  active: 0 | 1
  created_at: string
  updated_at: string
}

export interface Plan {
  id: string
  product_id: string
  code: string
  name: string
  mode: CheckoutMode
  stripe_price_id: string
  unit_amount: number | null
  currency: string | null
  billing_interval: BillingInterval | null
  billing_interval_count: number
  entitlements: string
  max_activations: number | null
  sort_order: number
  is_public: 0 | 1
  active: 0 | 1
  created_at: string
}

export interface License {
  key: string
  product_id: string
  plan_id: string | null
  plan_code: string
  entitlements: string
  email: string
  status: LicenseStatus
  mode: CheckoutMode
  max_activations: number | null
  stripe_session_id: string | null
  stripe_payment_intent_id: string | null
  stripe_customer_id: string | null
  stripe_sub_id: string | null
  cancel_at_period_end: 0 | 1
  expires_at: string | null
  created_at: string
  updated_at: string
}

export interface LicenseActivation {
  id: string
  license_key: string
  instance_id: string
  instance_name: string
  created_at: string
  last_seen_at: string
}

export interface Donation {
  stripe_session_id: string
  product_id: string
  plan_code: string
  email: string
  stripe_payment_intent_id: string | null
  stripe_customer_id: string | null
  stripe_sub_id: string | null
  mode: CheckoutMode
  amount_total: number | null
  currency: string | null
  status: DonationStatus
  created_at: string
}

export type AppEnv = {
  Bindings: Bindings
}

export type CreateProductInput = {
  id: string
  name: string
  kind: ProductKind
  key_prefix?: string
  allowed_origins?: string
  from_name?: string | null
  support_email?: string | null
  max_activations?: number | null
  activation_redirect_template?: string | null
  stripe_product_id?: string | null
  send_buyer_email?: 0 | 1
  fulfillment_webhook_url?: string | null
  fulfillment_secret_enc?: string | null
  api_key_enc?: string | null
  api_key_prefix?: string | null
  fulfillment_redirect_url?: string | null
  public_checkout?: 0 | 1
  checkout_display_name?: string | null
  statement_descriptor?: string | null
}

export type CreatePlanInput = {
  id: string
  product_id: string
  code: string
  name: string
  mode: CheckoutMode
  stripe_price_id: string
  unit_amount?: number | null
  currency?: string | null
  billing_interval?: BillingInterval | null
  billing_interval_count?: number
  entitlements: string[]
  max_activations?: number | null
  sort_order?: number
  is_public?: 0 | 1
}

export type NewLicense = {
  key: string
  productId: string
  planId: string | null
  planCode: string
  entitlements: string[]
  email: string
  status?: LicenseStatus
  mode: CheckoutMode
  maxActivations: number | null
  stripeSessionId: string | null
  stripePaymentIntentId: string | null
  stripeCustomerId: string | null
  stripeSubId: string | null
  cancelAtPeriodEnd?: 0 | 1
  expiresAt: string | null
}

export type NewDonation = {
  stripeSessionId: string
  productId: string
  planCode: string
  email: string
  stripePaymentIntentId: string | null
  stripeCustomerId: string | null
  stripeSubId: string | null
  mode: CheckoutMode
  amountTotal: number | null
  currency: string | null
}

export interface Order {
  id: string
  product_id: string
  plan_id: string | null
  plan_code: string
  kind: ProductKind
  mode: CheckoutMode
  status: OrderStatus
  fulfillment_status: FulfillmentStatus
  email: string
  client_reference_id: string | null
  external_item_id: string | null
  external_item_name: string | null
  quantity: number
  amount_subtotal: number | null
  amount_total: number | null
  amount_refunded: number
  currency: string | null
  entitlements: string
  metadata_json: string
  stripe_session_id: string | null
  stripe_payment_intent_id: string | null
  stripe_customer_id: string | null
  stripe_sub_id: string | null
  license_key: string | null
  current_period_end: string | null
  cancel_at_period_end: 0 | 1
  fulfilled_at: string | null
  email_sent_at: string | null
  created_at: string
  updated_at: string
}

export type NewOrder = {
  id?: string
  productId: string
  planId: string | null
  planCode: string
  kind: ProductKind
  mode: CheckoutMode
  status?: OrderStatus
  fulfillmentStatus?: FulfillmentStatus
  email: string
  clientReferenceId?: string | null
  externalItemId?: string | null
  externalItemName?: string | null
  quantity?: number
  amountSubtotal?: number | null
  amountTotal?: number | null
  amountRefunded?: number
  currency?: string | null
  entitlements: string[]
  metadata?: Record<string, unknown>
  stripeSessionId: string | null
  stripePaymentIntentId?: string | null
  stripeCustomerId?: string | null
  stripeSubId?: string | null
  licenseKey?: string | null
  currentPeriodEnd?: string | null
  cancelAtPeriodEnd?: 0 | 1
  fulfilledAt?: string | null
}

export interface FulfillmentDelivery {
  event_id: string
  order_id: string
  product_id: string
  event_type: FulfillmentEventType
  target_url: string
  payload_json: string
  status: FulfillmentDeliveryStatus
  attempt_count: number
  last_http_status: number | null
  last_error: string | null
  locked_until: number | null
  delivered_at: string | null
  created_at: string
  updated_at: string
}

export type NewFulfillmentDelivery = {
  eventId: string
  orderId: string
  productId: string
  eventType: FulfillmentEventType
  targetUrl: string
  payloadJson: string
  status?: FulfillmentDeliveryStatus
}

export interface FulfillmentOrderItem {
  externalItemId: string | null
  externalItemName: string | null
  planCode: string
  quantity: number
  amountSubtotal: number | null
}

export interface FulfillmentOrderPayload {
  id: string
  sessionId: string | null
  productId: string
  planCode: string
  planName: string | null
  kind: ProductKind
  mode: CheckoutMode
  status: OrderStatus
  email: string
  clientReferenceId: string | null
  externalItemId: string | null
  externalItemName: string | null
  quantity: number
  amountSubtotal: number | null
  amountTotal: number | null
  amountRefunded: number
  currency: string | null
  entitlements: string[]
  metadata: Record<string, unknown>
  items: FulfillmentOrderItem[]
  stripeSubId: string | null
  currentPeriodEnd: string | null
  cancelAtPeriodEnd: boolean
  fulfilledAt: string | null
}

export interface FulfillmentWebhookPayload {
  eventId: string
  event: FulfillmentEventType
  occurredAt: string
  order: FulfillmentOrderPayload
}
