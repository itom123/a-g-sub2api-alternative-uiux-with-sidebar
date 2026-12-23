import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'

import AccountBulkActionsBar from '../AccountBulkActionsBar.vue'

vi.mock('vue-i18n', () => ({
  useI18n: () => ({
    t: (key: string) => key
  })
}))

describe('AccountBulkActionsBar', () => {
  it('keeps editing all results separate from the current selection', async () => {
    const wrapper = mount(AccountBulkActionsBar, {
      props: { selectedIds: [5], totalResults: 23, selectingAll: false, allResultsSelected: false }
    })
    const button = (name: string) => wrapper.findAll('button').find(item => item.text() === 'admin.accounts.bulkActions.' + name)!
    await button('edit').trigger('click')
    expect(wrapper.emitted('edit-selected')).toHaveLength(1)
    expect(wrapper.emitted('edit-filtered')).toBeUndefined()
    await button('editResults').trigger('click')
    expect(wrapper.emitted('edit-filtered')).toHaveLength(1)
    await wrapper.setProps({ selectedIds: [], totalResults: 0 })
    expect(button('editResults').element.disabled).toBe(true)
  })

  it('allows selecting all results before any row is selected', async () => {
    const wrapper = mount(AccountBulkActionsBar, {
      props: {
        selectedIds: [],
        totalResults: 45,
        selectingAll: false,
        allResultsSelected: false
      }
    })

    const button = wrapper.findAll('button').find(item =>
      item.text().includes('admin.accounts.bulkActions.selectAllResults')
    )

    expect(button).toBeDefined()
    await button!.trigger('click')
    expect(wrapper.emitted('select-all-results')).toHaveLength(1)
  })

  it('preserves the upstream billing probe action from v0.1.166', async () => {
    const wrapper = mount(AccountBulkActionsBar, {
      props: {
        selectedIds: [1],
        totalResults: 45,
        selectingAll: false,
        allResultsSelected: false
      }
    })

    const button = wrapper.findAll('button').find(item =>
      item.text().includes('admin.accounts.bulkActions.probeUpstreamBilling')
    )

    expect(button).toBeDefined()
    await button!.trigger('click')
    expect(wrapper.emitted('probe-upstream-billing')).toHaveLength(1)
  })
})
