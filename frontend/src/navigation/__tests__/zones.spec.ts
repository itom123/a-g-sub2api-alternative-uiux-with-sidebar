import { describe, expect, it } from 'vitest'
import { ADMIN_SECTIONS, CUSTOMER_SECTIONS, HUBS, SECTIONS, hubForPath, sectionForPath, zoneForPath } from '../zones'

describe('zone registry', () => {
  it.each([
    ['/dashboard', 'usage'],
    ['/keys', 'connect'],
    ['/available-channels', 'connect'],
    ['/model-plaza', 'connect'],
    ['/settings/mcp', 'connect'],
    ['/connections', 'apps'],
    ['/glaud', 'apps'],
    ['/batch-image', 'apps'],
    ['/usage', 'usage'],
    ['/monitor', 'usage'],
    ['/weekly-check', 'usage'],
    ['/purchase', 'wallet'],
    ['/subscription', 'wallet'],
    ['/subscriptions', 'wallet'],
    ['/orders', 'wallet'],
    ['/payment/result', 'wallet'],
    ['/redeem', 'wallet'],
    ['/affiliate', 'wallet'],
    ['/profile', 'account'],
    ['/telegram', 'account'],
    ['/custom/theme-example', 'account'],
    ['/admin/dashboard', 'monitor'],
    ['/admin/ops', 'monitor'],
    ['/admin/channels/monitor', 'monitor'],
    ['/admin/channels/pricing', 'upstream'],
    ['/admin/accounts', 'upstream'],
    ['/admin/openclaw', 'apps'],
    ['/admin/orders/plans', 'revenue'],
    ['/admin/affiliates/rebates', 'revenue'],
    ['/admin/users', 'customers'],
    ['/admin/engagement', 'customers'],
    ['/admin/prompt-audit', 'system'],
    ['/admin/settings', 'system'],
  ])('places %s in %s', (path, section) => {
    expect(sectionForPath(path)).toBe(section)
  })

  it('keeps public and sign-in pages outside every zone, in ink', () => {
    for (const path of ['/login', '/register', '/home', '/legal/terms', '/', '/dashboardx', '/keysmith']) {
      expect(sectionForPath(path)).toBeNull()
      expect(zoneForPath(path)).toBe('core')
    }
  })

  it('gives every section a colour family and every labelled section a label key', () => {
    for (const section of [...CUSTOMER_SECTIONS, ...ADMIN_SECTIONS]) {
      expect(SECTIONS[section].zone).toMatch(/^(core|connect|apps|observe|money)$/)
      if (section !== 'home') expect(SECTIONS[section].labelKey).toMatch(/^nav\.zones\./)
    }
  })

  it('shares colour families between the customer and admin views', () => {
    expect(SECTIONS.usage.zone).toBe(SECTIONS.monitor.zone)
    expect(SECTIONS.connect.zone).toBe(SECTIONS.upstream.zone)
    expect(SECTIONS.wallet.zone).toBe(SECTIONS.revenue.zone)
    expect(zoneForPath('/purchase')).toBe('money')
    expect(zoneForPath('/admin/orders')).toBe('money')
  })

  it('finds the hub for each of its tabs and keeps the tabs in the hub section', () => {
    for (const hub of HUBS) {
      for (const tab of hub.tabs) {
        expect(hubForPath(tab.path)?.key).toBe(hub.key)
        expect(sectionForPath(tab.path)).toBe(hub.section)
      }
    }
    expect(hubForPath('/admin/users')).toBeNull()
    expect(hubForPath('/admin/orders/unknown')).toBeNull()
  })
})
