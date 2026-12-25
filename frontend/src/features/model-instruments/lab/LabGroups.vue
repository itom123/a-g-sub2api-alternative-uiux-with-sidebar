<template>
  <AppLayout>
    <div class="ag-set" :aria-busy="live.loading && !live.catalog">
      <RecordToolbar>
        <template #search><SearchInput v-model="search" :placeholder="copy.search" /></template>
        <template #tools><button type="button" class="btn btn-secondary" :title="copy.refresh" :aria-label="copy.refresh" @click="live.refresh(true)"><Icon name="refresh" size="sm" :class="live.loading ? 'animate-spin' : ''" /></button></template>
      </RecordToolbar>
      <div v-if="!live.catalog && !live.catalogError" class="ins-waiting" role="status"><div v-for="row in 8" :key="row" aria-hidden="true"><span v-for="cell in 3" :key="cell" class="ag-waiting" /></div></div>
      <EmptyState v-else-if="!live.catalog" role="alert" :title="copy.statusFailed" retry @retry="live.refresh(true)" />
      <EmptyState v-else-if="!groups.length" :title="copy.noMatch"><template #action><button type="button" class="btn btn-secondary" @click="search = ''">{{ copy.clear }}</button></template></EmptyState>
      <component :is="design === 'C1' ? GroupPatch : GroupGates" v-else :key="design" :groups="groups" />
    </div>
    <ModelSheet /><DesignChooser page="groups" />
  </AppLayout>
</template>
<script setup lang="ts">
import '../instruments.css'
import { computed, ref } from 'vue'
import EmptyState from '@/components/common/EmptyState.vue'
import SearchInput from '@/components/common/SearchInput.vue'
import Icon from '@/components/icons/Icon.vue'
import AppLayout from '@/components/layout/AppLayout.vue'
import RecordToolbar from '@/components/layout/RecordToolbar.vue'
import { useLivePricingCatalog } from '@/composables/useLivePricingCatalog'
import { provideBoard } from '../board'
import { buildSections, undrawnModels } from '../instruments'
import { useCopy } from '../messages'
import ModelSheet from '../parts/ModelSheet.vue'
import { useModelStatuses } from '../status'
import GroupGates from '../views/GroupGates.vue'
import GroupPatch from '../views/GroupPatch.vue'
import DesignChooser from './DesignChooser.vue'
import { useDesign } from './designs'

const live = useLivePricingCatalog()
const copy = useCopy()
const { design } = useDesign('groups')
const search = ref('')
const groups = computed(() => {
  const text = search.value.trim().toLowerCase()
  return (live.catalog?.groups ?? []).map(group => ({ ...group, models: group.models.filter(model => !text || `${model.name} ${model.served_model ?? ''} ${group.name}`.toLowerCase().includes(text)) })).filter(group => group.models.length)
})
const { statuses } = useModelStatuses('24h')
provideBoard(computed(() => buildSections(groups.value)), statuses, computed(() => undrawnModels(groups.value)))
</script>
