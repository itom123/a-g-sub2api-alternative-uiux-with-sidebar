<template>
  <component :is="design === 'D1' ? PricingZero : PricingRecord" v-if="live.catalog && channels" :key="design" :channels="design === 'D2' ? channels : undefined" />
  <EmptyState v-else-if="failed || live.catalogError" role="alert" :title="copy.statusFailed" retry @retry="load" />
  <div v-else class="ins-waiting" role="status"><div v-for="row in 8" :key="row" aria-hidden="true"><span v-for="cell in 3" :key="cell" class="ag-waiting" /></div></div>
  <ModelSheet /><DesignChooser page="pricing" />
</template>
<script setup lang="ts">
import '../instruments.css'
import { computed, onMounted, ref } from 'vue'
import { adminAPI } from '@/api/admin'
import type { Channel } from '@/api/admin/channels'
import EmptyState from '@/components/common/EmptyState.vue'
import { useLivePricingCatalog } from '@/composables/useLivePricingCatalog'
import { provideBoard } from '../board'
import { buildSections, undrawnModels } from '../instruments'
import { useCopy } from '../messages'
import ModelSheet from '../parts/ModelSheet.vue'
import { useModelStatuses } from '../status'
import PricingRecord from '../views/PricingRecord.vue'
import PricingZero from '../views/PricingZero.vue'
import DesignChooser from './DesignChooser.vue'
import { useDesign } from './designs'

const live = useLivePricingCatalog()
const copy = useCopy()
const { design } = useDesign('pricing')
const channels = ref<Channel[] | null>(null)
const failed = ref(false)
async function load() {
  failed.value = false
  try { channels.value = (await adminAPI.channels.list(1, 100)).items } catch { failed.value = true }
}
onMounted(load)
const { statuses } = useModelStatuses('24h')
provideBoard(computed(() => buildSections(live.catalog?.groups ?? [])), statuses, computed(() => undrawnModels(live.catalog?.groups ?? [])))
</script>
