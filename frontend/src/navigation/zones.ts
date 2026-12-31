/**
 * AG zone registry (fork-owned). One source of truth for where a page lives:
 * the sidebar groups, the header breadcrumb, the tabbed hubs and the
 * command palette all read it. See /DESIGN.md and docs/fork/AG-IDENTITY-NAVIGATION.md.
 *
 * Colour families, from the 1960s Showa palette: observe (purple), apps (orange), connect (teal), money (coral);
 * core pages carry ink. A section is the role-specific group label inside a family.
 */
export type ZoneId = 'core' | 'connect' | 'apps' | 'observe' | 'money'

export type CustomerSection = 'home' | 'connect' | 'apps' | 'usage' | 'wallet' | 'account'
export type AdminSection = 'monitor' | 'upstream' | 'apps' | 'revenue' | 'customers' | 'system'
export type NavSection = CustomerSection | AdminSection

export interface SectionInfo {
  zone: ZoneId
  /** i18n key of the group label; empty for the unlabelled home group. */
  labelKey: string
}

export const SECTIONS: Record<NavSection, SectionInfo> = {
  home: { zone: 'core', labelKey: '' },
  connect: { zone: 'connect', labelKey: 'nav.zones.connect' },
  apps: { zone: 'apps', labelKey: 'nav.zones.apps' },
  usage: { zone: 'observe', labelKey: 'nav.zones.usage' },
  wallet: { zone: 'money', labelKey: 'nav.zones.wallet' },
  account: { zone: 'core', labelKey: 'nav.zones.account' },
  monitor: { zone: 'observe', labelKey: 'nav.zones.monitor' },
  upstream: { zone: 'connect', labelKey: 'nav.zones.upstream' },
  revenue: { zone: 'money', labelKey: 'nav.zones.revenue' },
  customers: { zone: 'core', labelKey: 'nav.zones.customers' },
  system: { zone: 'core', labelKey: 'nav.zones.system' },
}

/** Ordered sidebar sections for each role. */
export const CUSTOMER_SECTIONS: CustomerSection[] = ['home', 'connect', 'apps', 'usage', 'wallet', 'account']
export const ADMIN_SECTIONS: AdminSection[] = ['monitor', 'upstream', 'apps', 'revenue', 'customers', 'system']

interface Rule {
  prefix: string
  section: NavSection
  exact?: boolean
}

// Longest prefix wins, so specific admin paths are listed alongside their parents.
const RULES: Rule[] = [
  // 用量与余额 opens the purple 用量 section (owner, 6 December 2026).
  { prefix: '/dashboard', section: 'usage', exact: true },
  { prefix: '/keys', section: 'connect' },
  { prefix: '/key-usage', section: 'connect' },
  { prefix: '/available-channels', section: 'connect' },
  { prefix: '/model-plaza', section: 'connect' },
  { prefix: '/settings/mcp', section: 'connect' },
  { prefix: '/oauth/mcp', section: 'connect' },
  { prefix: '/connections', section: 'apps' },
  { prefix: '/connect', section: 'apps', exact: true },
  { prefix: '/glaud', section: 'apps' },
  { prefix: '/harness', section: 'apps' },
  { prefix: '/batch-image', section: 'apps' },
  { prefix: '/usage', section: 'usage' },
  { prefix: '/monitor', section: 'usage' },
  { prefix: '/weekly-check', section: 'usage' },
  { prefix: '/purchase', section: 'wallet' },
  { prefix: '/subscription', section: 'wallet' },
  { prefix: '/subscriptions', section: 'wallet' },
  { prefix: '/orders', section: 'wallet' },
  { prefix: '/payment', section: 'wallet' },
  { prefix: '/redeem', section: 'wallet' },
  { prefix: '/affiliate', section: 'wallet' },
  { prefix: '/profile', section: 'account' },
  { prefix: '/telegram', section: 'account' },
  { prefix: '/custom', section: 'account' },
  { prefix: '/admin/dashboard', section: 'monitor' },
  { prefix: '/admin/ops', section: 'monitor' },
  { prefix: '/admin/channels/monitor', section: 'monitor' },
  { prefix: '/admin/usage', section: 'monitor' },
  { prefix: '/admin/accounts', section: 'upstream' },
  { prefix: '/admin/groups', section: 'upstream' },
  { prefix: '/admin/channels', section: 'upstream' },
  { prefix: '/admin/proxies', section: 'upstream' },
  { prefix: '/admin/plugins', section: 'upstream' },
  { prefix: '/admin/openclaw', section: 'apps' },
  { prefix: '/admin/glaud', section: 'apps' },
  { prefix: '/admin/harness-applications', section: 'apps' },
  { prefix: '/admin/telegram', section: 'apps' },
  { prefix: '/admin/orders', section: 'revenue' },
  { prefix: '/admin/subscriptions', section: 'revenue' },
  { prefix: '/admin/redeem', section: 'revenue' },
  { prefix: '/admin/promo-codes', section: 'revenue' },
  { prefix: '/admin/affiliates', section: 'revenue' },
  { prefix: '/admin/users', section: 'customers' },
  { prefix: '/admin/engagement', section: 'customers' },
  { prefix: '/admin/announcements', section: 'customers' },
  { prefix: '/admin/risk-control', section: 'system' },
  { prefix: '/admin/prompt-audit', section: 'system' },
  { prefix: '/admin/audit-logs', section: 'system' },
  { prefix: '/admin/settings', section: 'system' },
]

function matches(path: string, rule: Rule): boolean {
  if (rule.exact) return path === rule.prefix
  return path === rule.prefix || path.startsWith(`${rule.prefix}/`)
}

/** The section a path belongs to, or null for public and auth pages. */
export function sectionForPath(path: string): NavSection | null {
  let best: Rule | null = null
  for (const rule of RULES) {
    if (matches(path, rule) && (!best || rule.prefix.length > best.prefix.length)) best = rule
  }
  return best?.section ?? null
}

/** The colour zone of a path; public and auth pages are core (ink). */
export function zoneForPath(path: string): ZoneId {
  const section = sectionForPath(path)
  return section ? SECTIONS[section].zone : 'core'
}

export interface HubTab {
  path: string
  labelKey: string
}

export interface Hub {
  key: string
  section: NavSection
  tabs: HubTab[]
}

/**
 * Sibling pages shown as one sidebar entry with tabs across the top of the page.
 * The pages and their routes are unchanged; only navigation is merged.
 */
export const HUBS: Hub[] = [
  {
    key: 'orders',
    section: 'revenue',
    tabs: [
      { path: '/admin/orders/dashboard', labelKey: 'nav.paymentDashboard' },
      { path: '/admin/orders', labelKey: 'nav.orderList' },
      { path: '/admin/orders/plans', labelKey: 'nav.paymentPlans' },
    ],
  },
  {
    key: 'codes',
    section: 'revenue',
    tabs: [
      { path: '/admin/redeem', labelKey: 'nav.redeemCodes' },
      { path: '/admin/promo-codes', labelKey: 'nav.promoCodes' },
    ],
  },
  {
    key: 'affiliates',
    section: 'revenue',
    tabs: [
      { path: '/admin/affiliates/invites', labelKey: 'nav.affiliateInviteRecords' },
      { path: '/admin/affiliates/rebates', labelKey: 'nav.affiliateRebateRecords' },
      { path: '/admin/affiliates/transfers', labelKey: 'nav.affiliateTransferRecords' },
    ],
  },
  {
    key: 'safety',
    section: 'system',
    tabs: [
      { path: '/admin/risk-control', labelKey: 'nav.contentModeration' },
      { path: '/admin/prompt-audit', labelKey: 'nav.promptAudit' },
    ],
  },
]

/** The hub whose tabs include this exact path. */
export function hubForPath(path: string): Hub | null {
  return HUBS.find((hub) => hub.tabs.some((tab) => tab.path === path)) ?? null
}
