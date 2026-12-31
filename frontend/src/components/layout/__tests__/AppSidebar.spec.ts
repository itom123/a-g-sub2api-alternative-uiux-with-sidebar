import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

const componentPath = resolve(dirname(fileURLToPath(import.meta.url)), '../AppSidebar.vue')
const componentSource = readFileSync(componentPath, 'utf8')
const stylePath = resolve(dirname(fileURLToPath(import.meta.url)), '../../../style.css')
const styleSource = readFileSync(stylePath, 'utf8')

describe('AppSidebar custom SVG styles', () => {
  it('does not override uploaded SVG fill or stroke colors', () => {
    expect(componentSource).toContain('.sidebar-svg-icon {')
    expect(componentSource).toContain('color: currentColor;')
    expect(componentSource).toContain('display: block;')
    expect(componentSource).not.toContain('stroke: currentColor;')
    expect(componentSource).not.toContain('fill: none;')
  })
})

describe('AppSidebar scroll position persistence', () => {
  it('binds a template ref to the sidebar nav element', () => {
    expect(componentSource).toContain('ref="sidebarNavRef"')
    expect(componentSource).toContain('sidebar-nav')
  })

  it('declares sidebarNavRef in script setup', () => {
    expect(componentSource).toContain("const sidebarNavRef = ref<HTMLElement | null>(null)")
  })

  it('saves scroll position on beforeUnmount', () => {
    expect(componentSource).toContain('onBeforeUnmount')
    expect(componentSource).toContain('appStore.sidebarScrollTop')
    expect(componentSource).toContain('sidebarNavRef.value.scrollTop')
  })

  it('restores scroll position on mount', () => {
    expect(componentSource).toContain('onMounted')
    expect(componentSource).toContain('appStore.sidebarScrollTop')
    expect(componentSource).toContain('nextTick')
  })
})

describe('AppSidebar collapsible groups', () => {
  it('lets the user collapse a group even while a child route is active', () => {
    // The expand state must come from the user's override first, falling back
    // to the active-route heuristic only when the user has not clicked yet.
    expect(componentSource).toContain('const groupExpandOverrides = ref<Map<string, boolean>>(new Map())')
    expect(componentSource).not.toContain('expandedGroups.value.has(item.path) || isGroupActive(item)')
  })
})

describe('AppSidebar header styles', () => {
  it('shows no version badge in the sidebar head: updates are automated (owner, 2026-12-04)', () => {
    expect(componentSource).not.toContain('<VersionBadge')
  })

  it('keeps the sidebar head unclipped', () => {
    const sidebarHeaderBlockMatch = styleSource.match(/\.sidebar-header\s*\{[\s\S]*?\n {2}\}/)
    const sidebarBrandBlockMatch = componentSource.match(/\.sidebar-brand\s*\{[\s\S]*?\n\}/)

    expect(sidebarHeaderBlockMatch).not.toBeNull()
    expect(sidebarBrandBlockMatch).not.toBeNull()
    expect(sidebarHeaderBlockMatch?.[0]).not.toContain('@apply overflow-hidden;')
    expect(sidebarBrandBlockMatch?.[0]).not.toContain('overflow: hidden;')
  })
})

describe('AppSidebar account usage entry', () => {
  it('shows 用量与余额 (/dashboard) to regular users and in the admin My Account section', () => {
    // 用量与余额 opens the purple 用量 section, before 使用记录 (owner, 6 December 2026).
    const entry = "...(withDashboard ? [{ path: '/dashboard', label: t('dashboard.title'), icon: DashboardIcon, section: 'usage' as const }] : []),"
    expect(componentSource).toContain(entry)
    expect(componentSource.indexOf(entry)).toBeLessThan(componentSource.indexOf("{ path: '/usage', label: t('nav.usage')"))
    expect(componentSource).toContain('const userNavItems = computed((): NavItem[] => finalizeNav(buildSelfNavItems(true)))')
    expect(componentSource).toContain('const personalNavItems = computed((): NavItem[] => finalizeNav(buildSelfNavItems(true)))')
  })
})

describe('AppSidebar Telegram entry', () => {
  it('gates the Applications section on the admin or user access switch', () => {
    expect(componentSource).toContain('const applicationsEnabled = computed(() => authStore.isAdmin || authStore.user?.applications_enabled === true)')
    expect(componentSource).toContain("...(applicationsEnabled.value ? [{ path: '/harness'")
  })

  it('shows the user Telegram page only while the site bot is on', () => {
    expect(componentSource).toContain('const flagTelegram = () => telegramAvailable.value')
    expect(componentSource).toMatch(/path: '\/telegram'[^\n]*featureFlag: flagTelegram/)
  })
})

describe('AppSidebar subscription feature flag', () => {
  it('gates the My Subscriptions entry behind the subscription public-settings flag', () => {
    expect(componentSource).toContain('const flagSubscription = makeSidebarFlag(FeatureFlags.subscription)')
    expect(componentSource).toMatch(/path: '\/subscriptions'[^\n]*featureFlag: flagSubscription/)
  })

  it('also hides the admin Subscription Management entry on recharge-only sites', () => {
    expect(componentSource).toMatch(/path: '\/admin\/subscriptions'[^\n]*featureFlag: flagSubscription/)
  })

  it('derives the purchase entry label from the site billing mode', () => {
    expect(componentSource).toContain("import { resolveSiteBillingMode } from '@/utils/siteBillingMode'")
    expect(componentSource).toMatch(/case 'recharge_only':\s*return t\('nav\.recharge'\)/)
    expect(componentSource).toMatch(/case 'subscription_only':\s*return t\('nav\.subscribe'\)/)
    expect(componentSource).toMatch(/path: '\/purchase'[^\n]*label: purchaseNavLabel\.value/)
  })
})

describe('AppSidebar weekly model check entry', () => {
  it('keeps one personal entry after monitor and excludes it from the command palette', () => {
    expect(componentSource.match(/\{ path: '\/weekly-check'/g)).toHaveLength(1)
    expect(componentSource).toContain("{ path: '/monitor', label: t('nav.channelStatus')")
    expect(componentSource.indexOf("{ path: '/monitor', label: t('nav.channelStatus')")).toBeLessThan(
      componentSource.indexOf("{ path: '/weekly-check', label: t('nav.modelCheck')"),
    )
    expect(componentSource).toContain('const flagModelCheckPage = () => isAdmin.value || isFeatureFlagEnabled(FeatureFlags.modelCheckPage)')
    expect(componentSource).toContain("if (item.path === '/weekly-check') continue")
    expect(componentSource).not.toContain("path: '/weekly-check', query:")
  })
})

describe('AppSidebar after the Usage Town', () => {
  it('offers no town entries (internal beta retired, 10 December 2026) and lists the engagement forecasts for administrators', () => {
    expect(componentSource).not.toMatch(/path: '\/town'|path: '\/admin\/town'|getTownState|townEnabled/)
    expect(componentSource).toMatch(/path: '\/admin\/engagement'[^\n]*section: 'customers'/)
    // Checked per signed-in customer with the other extensions, and forgotten when the customer changes.
    expect(componentSource).toMatch(/Promise\.allSettled\(\[glaudAPI\.state\(\),getOpenClawLifecycle\(\)\]\)/)
    // The same customer keeps what the last sidebar learnt, so a page change never blinks the entries (owner, 6 December).
    expect(componentSource).toMatch(/if\(extensionAccessCache\.value\?\.userId!==id\)\{extensionAccessCache\.value=null\}/)
    expect(componentSource).toContain("import { extensionAccessCache } from './extensionAccess'")
  })
})

describe('AppSidebar MCP entry', () => {
  it('uses the MCP logo and shows the entry only when the deployment enables MCP', () => {
    expect(componentSource).toContain("render: () => h(Icon, { name: 'mcp' })")
    expect(componentSource).toContain('const flagMCP = makeSidebarFlag(FeatureFlags.mcp)')
    expect(componentSource).toMatch(/path: '\/settings\/mcp'[^\n]*icon: MCPIcon, featureFlag: flagMCP/)
    expect(componentSource).toMatch(/if \(flagMCP\(\)\) filtered\.push\(\{ path: '\/settings\/mcp'[^\n]*icon: MCPIcon/)
    expect(componentSource).not.toMatch(/path: '\/settings\/mcp'[^\n]*PluginIcon/)
  })
})
