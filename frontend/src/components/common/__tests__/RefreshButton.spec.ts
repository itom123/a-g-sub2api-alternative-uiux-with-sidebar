import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import RefreshButton from '../RefreshButton.vue'

vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string, params?: Record<string, unknown>) => params ? `${key}:${JSON.stringify(params)}` : key }) }))

describe('RefreshButton', () => {
  it('says what it does, has no line when the page does not refresh itself, and emits on click', async () => {
    const w = mount(RefreshButton, { props: { label: 'Refresh now' } })
    expect(w.get('button').attributes('type')).toBe('button')
    expect(w.text()).toContain('Refresh now')
    expect(w.get('button').attributes('data-state')).toBe('idle')
    expect(w.find('.ag-refresh-fuse').exists()).toBe(false)
    await w.get('button').trigger('click')
    expect(w.emitted('refresh')).toHaveLength(1)
  })

  it('names the seconds in its title and draws nothing under the word while counting', () => {
    const w = mount(RefreshButton, { props: { countdown: 15, interval: 60 } })
    expect(w.get('button').attributes('data-state')).toBe('counting')
    // Owner, 6 December: no countdown line (it shrank to a dot under the icon).
    expect(w.findAll('button > :not(svg):not(.ag-refresh-word)')).toHaveLength(0)
    expect(w.get('button').attributes('title')).toBe('common.refreshButton.autoTitle:{"label":"common.refresh","seconds":15}')
    // The accessible name stays the visible word; the seconds live only in the tooltip.
    expect(w.get('button').attributes('aria-label')).toBeUndefined()
    expect(w.get('button').text()).toBe('common.refresh')
  })

  it('turns while loading, stays pressable so a parent can queue a click, and drops the line', async () => {
    const w = mount(RefreshButton, { props: { loading: true, countdown: 10, interval: 30 } })
    expect(w.get('button').attributes('data-state')).toBe('loading')
    expect(w.get('button').attributes('aria-busy')).toBe('true')
    expect(w.get('button').attributes('disabled')).toBeUndefined()
    expect(w.text()).toContain('common.refreshButton.refreshing')
    expect(w.find('.ag-refresh-fuse').exists()).toBe(false)
    await w.get('button').trigger('click')
    expect(w.emitted('refresh')).toHaveLength(1)
  })

  it('steps the line aside while paused and passes a disabled attribute through', () => {
    const paused = mount(RefreshButton, { props: { countdown: 10, interval: 30, paused: true } })
    expect(paused.get('button').attributes('data-state')).toBe('idle')
    expect(paused.find('.ag-refresh-fuse').exists()).toBe(false)
    const disabled = mount(RefreshButton, { props: { loading: true }, attrs: { disabled: true } })
    expect(disabled.get('button').attributes('disabled')).toBeDefined()
  })
})
