import { beforeEach, describe, it, expect, vi } from 'vitest'
import { mount } from '@vue/test-utils'

// t() 回显 key，便于断言文案键
vi.mock('vue-i18n', async () => {
  const actual = await vi.importActual<typeof import('vue-i18n')>('vue-i18n')
  return {
    ...actual,
    useI18n: () => ({ t: (key: string) => key }),
  }
})

import UserPlatformQuotaCell from '../UserPlatformQuotaCell.vue'
import type { PlatformQuotaItem } from '@/api/admin/users'
import { currencyRate } from '@/utils/currency'

beforeEach(() => {
  currencyRate.value = { cnyPerUsd: 7, source: 'test', rateDate: '', updatedAt: '', nextRefreshAt: '' }
})

function item(over: Partial<PlatformQuotaItem> & { platform: PlatformQuotaItem['platform'] }): PlatformQuotaItem {
  return {
    daily_limit_usd: null, weekly_limit_usd: null, monthly_limit_usd: null,
    daily_usage_usd: 0, weekly_usage_usd: 0, monthly_usage_usd: 0,
    ...over,
  } as PlatformQuotaItem
}

describe('UserPlatformQuotaCell', () => {
  it('quotas 为 undefined 时渲染加载占位 …', () => {
    const w = mount(UserPlatformQuotaCell, { props: { quotas: undefined } })
    expect(w.text()).toContain('…')
    expect(w.html()).not.toContain('admin.users.platformQuota.cellNotConfigured')
  })

  it('空数组渲染「未配置」', () => {
    const w = mount(UserPlatformQuotaCell, { props: { quotas: [] } })
    expect(w.html()).toContain('admin.users.platformQuota.cellNotConfigured')
  })

  it('平台有记录但全部 limit 为 null 时视为未配置', () => {
    const w = mount(UserPlatformQuotaCell, {
      props: { quotas: [item({ platform: 'openai', daily_usage_usd: 5 })] },
    })
    expect(w.html()).toContain('admin.users.platformQuota.cellNotConfigured')
  })

  it('converts usage and limits to whole CNY and preserves unlimited windows', () => {
    const w = mount(UserPlatformQuotaCell, {
      props: {
        all: true,
        quotas: [
          item({ platform: 'anthropic', daily_limit_usd: 100, daily_usage_usd: 30,
                 weekly_limit_usd: null, weekly_usage_usd: 0,
                 monthly_limit_usd: 2000, monthly_usage_usd: 90.5 }),
        ],
      },
    })
    const html = w.html()
    expect(html).toContain('anthropic')
    expect(html).toContain('210/700')
    expect(html).toContain('0/—')
    expect(html).toContain('634/14000')
  })

  it('多平台按固定顺序展示 TypeSafe，且仅展示有限额的平台', () => {
    const w = mount(UserPlatformQuotaCell, {
      props: {
        all: true,
        quotas: [
          item({ platform: 'gemini', monthly_limit_usd: 50 }),
          item({ platform: 'typesafe', daily_limit_usd: 5 }),
          item({ platform: 'anthropic', daily_limit_usd: 10 }),
          item({ platform: 'openai', daily_usage_usd: 9 }),
        ],
      },
    })
    const text = w.text()
    expect(text.indexOf('anthropic')).toBeLessThan(text.indexOf('gemini'))
    expect(text.indexOf('gemini')).toBeLessThan(text.indexOf('typesafe'))
    expect(text).not.toContain('openai')
  })

  it('a table row names the window that stops the user first and keeps every platform in its title', () => {
    const w = mount(UserPlatformQuotaCell, {
      props: {
        quotas: [
          item({ platform: 'gemini', monthly_limit_usd: 50, monthly_usage_usd: 5 }),
          item({ platform: 'openai', daily_limit_usd: 10, daily_usage_usd: 8.5, weekly_limit_usd: 50, weekly_usage_usd: 20 }),
        ],
      },
    })
    expect(w.text()).toContain('openai +1')
    expect(w.text()).toContain('admin.users.platformQuota.windowDaily 60/70')
    expect(w.text()).not.toContain('gemini')
    const title = w.get('.ag-cell-lines').attributes('title')!
    expect(title.split('\n')).toHaveLength(2)
    expect(title).toContain('openai: admin.users.platformQuota.windowDaily 60/70 · admin.users.platformQuota.windowWeekly 140/350 · admin.users.platformQuota.windowMonthly 0/—')
    expect(title).toContain('gemini')
  })
})
