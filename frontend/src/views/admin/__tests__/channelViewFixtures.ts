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
