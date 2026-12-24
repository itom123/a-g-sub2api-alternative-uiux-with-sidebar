import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope, nextTick, type EffectScope } from 'vue'
import AgGlitchMark from '@/components/brand/AgGlitchMark.vue'
import { AG_MARK_A, AG_MARK_G } from '@/components/brand/agMark'
import { CHRISTMAS_END, CHRISTMAS_START, christmas, isChristmas, useChristmasTimer } from '../christmas'

describe('Christmas event', () => {
  let app: EffectScope
  const start = () => app.run(useChristmasTimer)
  beforeEach(() => { vi.useFakeTimers(); app = effectScope() })
  afterEach(() => { app.stop(); vi.useRealTimers() })

  it('lasts exactly seven days in China time, this year only', () => {
    expect(CHRISTMAS_END - CHRISTMAS_START).toBe(7 * 24 * 3600 * 1000)
    expect(isChristmas(Date.parse('2026-12-24T15:59:59.999Z'))).toBe(false)
    expect(isChristmas(Date.parse('2026-12-24T16:00:00Z'))).toBe(true)
    expect(isChristmas(Date.parse('2026-12-31T15:59:59.999Z'))).toBe(true)
    expect(isChristmas(Date.parse('2026-12-31T16:00:00Z'))).toBe(false)
    expect(isChristmas(Date.parse('2027-12-26T00:00:00Z'))).toBe(false)
  })

  it('puts the hats on and takes them off in a tab that stays open, and leaves the mark as it is', async () => {
    vi.setSystemTime(CHRISTMAS_START - 1000)
    start()
    const mark = mount(AgGlitchMark)
    expect(mark.find('.ag-hats').exists()).toBe(false)
    vi.advanceTimersByTime(1000)
    await nextTick()
    expect(mark.findAll('.ag-hat-cap')).toHaveLength(2)
    expect(mark.html()).toContain(AG_MARK_A)
    expect(mark.html()).toContain(AG_MARK_G)
    vi.setSystemTime(CHRISTMAS_END - 1000)
    document.dispatchEvent(new Event('visibilitychange'))
    vi.advanceTimersByTime(1000)
    await nextTick()
    expect(mark.find('.ag-hats').exists()).toBe(false)
    mark.unmount()
  })

  it('waits for an event more than one timer away', () => {
    vi.setSystemTime(Date.parse('2026-10-01T00:00:00Z'))
    start()
    expect(christmas.value).toBe(false)
    expect(vi.getTimerCount()).toBe(1)
    vi.advanceTimersByTime(1000)
    expect(vi.getTimerCount()).toBe(1)
    vi.advanceTimersByTime(CHRISTMAS_START - Date.now())
    expect(christmas.value).toBe(true)
    app.stop()
    expect(vi.getTimerCount()).toBe(0)
  })
})
