<template>
  <!-- 模型状态 (owner's choice B2, 25 December 2026): a clock for each provider, a ring for each model. -->
  <AppLayout>
    <div class="ag-set" :aria-busy="live.loading.value && !live.matrix.value">
      <RecordToolbar>
        <template #search><SearchInput v-model="search" :placeholder="copy.search" /></template>
        <template #tools>
          <Select v-if="groups.length > 2" v-model="group" :options="groups" :aria-label="copy.group" />
          <button type="button" class="btn btn-secondary" :title="copy.refresh" :aria-label="copy.refresh" :aria-busy="live.loading.value || undefined" @click="live.refresh()"><Icon name="refresh" size="sm" :class="live.loading.value ? 'animate-spin' : ''" /></button>
        </template>
        <template #fields><div class="ag-segmented" role="group" :aria-label="copy.range"><button v-for="value in RANGES" :key="value" type="button" :aria-pressed="range === value" @click="range = value">{{ copy.ranges[value] }}</button></div></template>
      </RecordToolbar>
      <p v-if="live.old.value" role="alert" class="ins-detail-line"><StatusMark state="warn" />{{ copy.statusStale }}</p>
      <EmptyState v-if="live.failed.value && !live.matrix.value" role="alert" :title="copy.statusFailed" retry @retry="live.refresh()" />
      <template v-else>
        <ViewTabs v-model="state" :tabs="tabs" show-zero :label="copy.state" :id-base="uid" />
        <div :id="`${uid}-panel-${state}`" role="tabpanel" :aria-labelledby="`${uid}-tab-${state}`">
          <div v-if="!live.matrix.value" class="ins-waiting" role="status"><span class="sr-only">{{ copy.loadingStatus }}</span><div v-for="row in 8" :key="row" aria-hidden="true"><span v-for="cell in 3" :key="cell" class="ag-waiting" /></div></div>
          <EmptyState v-else-if="!shown.length" :title="narrowed ? copy.noMatch : copy.noStatus"><template v-if="narrowed" #action><button type="button" class="btn btn-secondary" @click="clear">{{ copy.clear }}</button></template></EmptyState>
          <StatusClock v-else :key="range" />
        </div>
      </template>
    </div>
  </AppLayout>
</template>
<script setup lang="ts">
import './instruments.css'
import { computed, onMounted, ref, useId } from 'vue'
import { getDimensions, type MonitorRange } from '@/api/channelMonitorV2'
import EmptyState from '@/components/common/EmptyState.vue'
import SearchInput from '@/components/common/SearchInput.vue'
import Select from '@/components/common/Select.vue'
import ViewTabs from '@/components/common/ViewTabs.vue'
import Icon from '@/components/icons/Icon.vue'
import AppLayout from '@/components/layout/AppLayout.vue'
import RecordToolbar from '@/components/layout/RecordToolbar.vue'
import StatusMark from '@/components/user/monitor/StatusMark.vue'
import { groupDisplayName } from '@/utils/groupDisplayName'
import { platformLabel } from '@/utils/platformColors'
import { useCopy } from './messages'
import { useModelStatuses } from './status'
import { provideStatusBoard } from './statusBoard'
import StatusClock from './views/StatusClock.vue'

const RANGES: MonitorRange[] = ['90m', '24h', '7d', '30d']
const copy = useCopy()
const uid = useId()
const range = ref<MonitorRange>('24h')
const group = ref('')
const search = ref('')
const state = ref<'all' | 'ok' | 'issue'>('all')
const live = useModelStatuses(range, () => group.value ? Number(group.value) : null)
const dimensions = ref<Array<{ id: number; name: string; platform?: string }>>([])
onMounted(async () => { try { dimensions.value = (await getDimensions({ range: '90m', platforms: [], groupIds: [], models: [] }, false)).groups } catch { /* The choice of a group is not drawn without its names. */ } })
const groups = computed(() => [{ value: '', label: copy.value.allGroups }, ...dimensions.value.map(entry => ({ value: String(entry.id), label: groupDisplayName(entry.name, entry.platform ?? '') }))])
const found = computed(() => { const text = search.value.trim().toLowerCase(); return [...live.statuses.value.values()].filter(entry => `${entry.model} ${platformLabel(entry.platform)}`.toLowerCase().includes(text)) })
const shown = computed(() => found.value.filter(entry => state.value === 'all' || entry.state === state.value))
const count = (value: 'ok' | 'issue') => found.value.filter(entry => entry.state === value).length
const tabs = computed(() => [{ value: 'all' as const, label: copy.value.all, count: live.matrix.value ? found.value.length : undefined }, { value: 'ok' as const, label: copy.value.available, count: live.matrix.value ? count('ok') : undefined }, { value: 'issue' as const, label: copy.value.issues, count: live.matrix.value ? count('issue') : undefined }])
const narrowed = computed(() => Boolean(search.value || group.value || state.value !== 'all'))
function clear() { search.value = ''; group.value = ''; state.value = 'all' }
provideStatusBoard({ range, shown, now: live.now, old: live.old })
</script>
