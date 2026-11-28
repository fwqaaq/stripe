export type ProductKind = 'license' | 'donation'
export type CheckoutMode = 'payment' | 'subscription'
export type BillingInterval = 'day' | 'week' | 'month' | 'year'
export type LicenseStatus = 'active' | 'past_due' | 'revoked' | 'refunded' | 'expired'
export type DonationStatus = 'active' | 'refunded' | 'cancelled'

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
