<template>
  <!-- 模型与分组 (owner's choice C1, 25 December 2026): a patch bay. Which name of a group reaches which model, and what it costs. -->
  <AppLayout>
    <div class="ag-set" data-testid="models-groups-page" :aria-busy="live.loading && !live.catalog">
      <RecordToolbar>
        <template #search><SearchInput v-model="search" :placeholder="copy.search" /></template>
        <template #tools><button type="button" class="btn btn-secondary" :title="copy.refresh" :aria-label="copy.refresh" :aria-busy="live.loading || undefined" @click="live.refresh(true)"><Icon name="refresh" size="sm" :class="live.loading ? 'animate-spin' : ''" aria-hidden="true" /></button></template>
      </RecordToolbar>
      <p v-if="live.catalogError && live.catalog" role="alert" class="ins-detail-line"><StatusMark state="warn" />{{ copy.showingPrevious }}</p>
      <EmptyState v-if="live.catalogError && !live.catalog" role="alert" :title="copy.pricesFailed" retry @retry="live.refresh(true)" />
      <div v-else-if="!live.catalog" class="ins-waiting" role="status"><span class="sr-only">{{ copy.loadingPrices }}</span><div v-for="row in 8" :key="row" aria-hidden="true"><span v-for="cell in 3" :key="cell" class="ag-waiting" /></div></div>
      <EmptyState v-else-if="!groups.length && search" :title="copy.noMatch"><template #action><button type="button" class="btn btn-secondary" @click="search = ''">{{ copy.clear }}</button></template></EmptyState>
      <EmptyState v-else-if="!groups.length" :title="t('catalog.noGroups')" :description="t('catalog.confirmAccess')"><template #action><RouterLink to="/profile" class="btn btn-secondary">{{ t('catalog.account') }}</RouterLink></template></EmptyState>
      <GroupPatch v-else :groups="groups" />
    </div>
    <ModelSheet />
  </AppLayout>
</template>
<script setup lang="ts">
import '@/features/model-instruments/instruments.css'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import EmptyState from '@/components/common/EmptyState.vue'
import SearchInput from '@/components/common/SearchInput.vue'
import Icon from '@/components/icons/Icon.vue'
import AppLayout from '@/components/layout/AppLayout.vue'
import RecordToolbar from '@/components/layout/RecordToolbar.vue'
import StatusMark from '@/components/user/monitor/StatusMark.vue'
import { useLivePricingCatalog } from '@/composables/useLivePricingCatalog'
import { provideBoard } from '@/features/model-instruments/board'
import { buildSections, undrawnModels } from '@/features/model-instruments/instruments'
import { useCopy } from '@/features/model-instruments/messages'
import ModelSheet from '@/features/model-instruments/parts/ModelSheet.vue'
import GroupPatch from '@/features/model-instruments/views/GroupPatch.vue'

const { t } = useI18n()
const live = useLivePricingCatalog()
const copy = useCopy()
const search = ref('')
const groups = computed(() => {
  const text = search.value.trim().toLowerCase()
  return (live.catalog?.groups ?? []).map(group => ({ ...group, models: group.models.filter(model => model.name !== '__other__' && (!text || `${model.name} ${model.served_model ?? ''} ${group.name}`.toLowerCase().includes(text))) })).filter(group => group.models.length)
})
provideBoard(computed(() => buildSections(groups.value)), undefined, computed(() => undrawnModels(groups.value)))
</script>
