import type { Page } from '@playwright/test'

// Synthetic rows for the row-action and tenant layout checks (row-actions-standard.spec.ts). Nothing here reaches a real
// workspace: every write to a workspace is refused.
const ok = (data: unknown) => ({ json: { code: 0, data } })
const page1 = (items: unknown[]) => ({ items, total: items.length, page: 1, page_size: 20, pages: 1 })
const iso = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString()

function subscription(id: number, status: string, email: string) {
  return {
    id, user_id: 100 + id, group_id: 1, status,
    starts_at: iso(-10), expires_at: iso(30), weekly_usage_usd: 13.68 * id, daily_usage_usd: 0, monthly_usage_usd: 0,
    daily_window_start: null, weekly_window_start: iso(-2), monthly_window_start: null, created_at: iso(-10), updated_at: iso(-1),
    user: { id: 100 + id, email, username: email.split('@')[0] },
    group: { id: 1, name: 'openai-fixture', platform: 'openai', weekly_limit_usd: 242.59, daily_limit_usd: null, monthly_limit_usd: null, subscription_type: 'subscription' },
  }
}

function order(id: number, status: string) {
  return { id, user_id: 7, user_email: `buyer${id}@example.test`, amount: 50, pay_amount: 50, fee_rate: 0, payment_type: 'alipay', out_trade_no: `AG2026120700${id}`, status, order_type: 'balance', created_at: iso(-1), expires_at: iso(1), refund_amount: status === 'REFUND_REQUESTED' ? 20 : 0 }
}

function workspace(id: number, overrides: Record<string, unknown> = {}) {
  const models = ['gpt-5.6-sol', 'gpt-5.6-terra', 'gpt-5.6-luna', 'gpt-6.1-sol', 'gpt-6-sol', 'gpt-6-luna', 'gpt-5.6', 'gpt-6.2-sol', 'fixture-model-with-a-very-long-name-for-wrapping']
  return {
    id, tenant_slug: `u${id}-fixture`, name: `Fixture workspace ${id}`, status: 'running', worker_host: 'default', created_at: iso(-20), updated_at: iso(-1),
    user_id: 200 + id, user_email: `tenant${id}@example.test`, billing_group: 'openai-fixture', billing_rate: 0.225, api_key_status: 'active',
    available_models: models, allowed_models: models, default_model: 'gpt-5.6-terra', fleet_default_model: 'gpt-5.6-terra', models_read_at: iso(-1), agents: [], chats: [], mapping_enabled: true, model_sync: 'synced',
    connections: [{ kind: 'wechat', title: 'WeChat', status: 'connected', label: '', updated_at: iso(-1) }], connection_count: 1, connected_count: 1,
    request_count: 2063, usage_cost: 3.77, token_count: 150_400_000, requests_7d: 1, usage_cost_7d: 0.0003, last_request_at: iso(-1),
    ...overrides,
  }
}

export async function rowActionRoutes(page: Page) {
  await page.route('**/api/v1/admin/subscriptions?**', route => route.fulfill(ok(page1([
    subscription(1, 'active', 'alex.fixture@example.test'), subscription(2, 'expired', 'sam.fixture@example.test'), subscription(3, 'revoked', 'kim.fixture@example.test'),
  ]))))
  await page.route('**/api/v1/admin/payment/orders?**', route => route.fulfill(ok(page1(['PENDING', 'FAILED', 'COMPLETED', 'REFUND_REQUESTED', 'REFUND_PENDING'].map((status, index) => order(index + 1, status))))))
  await page.route('**/api/v1/admin/proxies?**', route => route.fulfill(ok(page1([{ id: 3, name: 'fixture-proxy', protocol: 'http', host: 'proxy.example.test', port: 8080, status: 'active', account_count: 2, created_at: iso(-5), updated_at: iso(-1) }]))))
  const at = (path: string) => (url: URL) => url.pathname === `/api/v1${path}`
  await page.route(at('/admin/openclaw/instances'), route => route.fulfill(ok({ items: [
    workspace(1),
    workspace(2, { allowed_models: ['gpt-5.6-sol', 'gpt-6.2-sol'], default_model: 'gpt-6.2-sol', models_customized: true, model_sync: 'failed' }),
    workspace(3, { deletion_scheduled_at: iso(5), connections: [] }),
  ] })))
  await page.route(at('/admin/openclaw/access-requests'), route => route.fulfill(ok({ items: [] })))
  await page.route(at('/admin/openclaw/models'), route => route.fulfill(ok({ default_model: 'gpt-5.6-terra', models: models.map(id => ({ id, on: true })), source: 'catalogue', group: 'openai-fixture' })))
  // UI checks never change a workspace: any write is refused here.
  await page.route(url => url.pathname.startsWith('/api/v1/admin/openclaw/instances/'), route => route.fulfill({ status: 500, json: { code: 500, message: 'fixture: writes are disabled' } }))
}
