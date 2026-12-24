import { flushPromises, type VueWrapper } from '@vue/test-utils'
import { defineComponent } from 'vue'
import { routeLocationKey } from 'vue-router'

// Open the same pricing surface as the user. Keep unrelated API calls out of form tests.
export const channelRoute = (view?: 'custom') => ({
  [routeLocationKey]: { path: '/admin/channels/pricing', query: view ? { view } : {} }
})

export const channelRows = defineComponent({
  props: ['data'],
  template: `
    <div>
      <div v-for="row in data" :key="row.id"><slot name="cell-actions" :row="row" /></div>
    </div>
  `
})

/** A list page's frame: its first band holds the view tabs. */
export const channelFrame = defineComponent({
  template: '<section><slot name="actions" /><slot name="filters" /><slot name="table" /><slot name="pagination" /></section>'
})

/** Open the view of one enabled platform in the channel dialog. */
export async function openPlatform(wrapper: VueWrapper, platform: string) {
  await wrapper.get(`[role="tab"][data-value="${platform}"]`).trigger('click')
  await flushPromises()
}
