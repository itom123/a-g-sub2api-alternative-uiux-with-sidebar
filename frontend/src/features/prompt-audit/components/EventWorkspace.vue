<template>
  <!-- One list. Find by a word, a verdict or a level; eight more fields wait behind 更多条件. A row says who, what was
       found, what was asked, where and when, on two lines; everything else opens with it. The controls stand free over the
       list's frame, like those of every list. -->
  <section ref="workspace" class="ag-part audit-events" :aria-label="t('admin.promptAudit.events.title')">
    <form class="ag-part" @submit.prevent="applyFilters">
      <RecordToolbar>
        <!-- Every letter counts, also the cross that clears them: a deletion by filter takes over what stands here. -->
        <template #search><SearchInput v-model="localFilters.keyword" :placeholder="t('admin.promptAudit.events.keyword')" @update:model-value="filtersChanged" /></template>
        <template #primary><button type="submit" class="btn btn-primary">{{ t('common.search') }}</button></template>
        <template #tools>
          <button type="button" class="btn btn-secondary" :aria-expanded="moreOpen" :aria-controls="moreId" data-test="more-filters" @click="moreOpen = !moreOpen">
            {{ t('admin.promptAudit.events.moreFilters') }}<template v-if="moreCount && !moreOpen"> · {{ moreCount }}</template>
            <Icon :name="moreOpen ? 'chevronUp' : 'chevronDown'" size="sm" aria-hidden="true" />
          </button>
          <button type="button" class="btn btn-danger" data-test="filter-delete" @click="$emit('preview-delete')">{{ t('admin.promptAudit.events.deleteByFilter') }}</button>
        </template>
        <template #fields>
          <Select v-model="localFilters.decision" :options="decisionOptions" :searchable="false" :aria-label="t('admin.promptAudit.events.decision')" @update:model-value="filtersChanged" />
          <Select v-model="localFilters.risk_level" :options="riskOptions" :searchable="false" :aria-label="t('admin.promptAudit.events.risk')" @update:model-value="filtersChanged" />
        </template>
      </RecordToolbar>
      <div v-if="moreOpen" :id="moreId" class="ag-form">
        <div v-for="field in moreFields" :key="field.key">
          <label class="input-label" :for="`${moreId}-${field.key}`">{{ t(`admin.promptAudit.events.${field.label}`) }}</label>
          <input :id="`${moreId}-${field.key}`" v-model="localFilters[field.key]" :type="field.type" class="input" @change="filtersChanged" />
        </div>
      </div>
      <div v-if="filtered" class="ag-floor"><button type="button" class="btn btn-secondary" @click="resetFilters">{{ t('common.reset') }}</button></div>
    </form>

    <div v-if="selectedIds.length" class="ag-floor">
      <button type="button" class="btn btn-secondary" @click="$emit('selection', [])">{{ t('admin.promptAudit.events.clearSelection') }}</button>
      <button type="button" class="btn btn-secondary events-delete" @click="$emit('batch-delete')">{{ t('admin.promptAudit.events.deleteSelected', { count: selectedIds.length }) }}</button>
    </div>
    <div v-if="error">
      <EmptyState role="alert" :title="error">
        <template #action><button type="button" class="btn btn-secondary" data-test="retry-events" @click="applyFilters">{{ t('admin.promptAudit.actions.retry') }}</button></template>
      </EmptyState>
    </div>
    <!-- Cards are records of their own; a table and its foot share one frame. -->
    <div v-else class="event-list" :class="{ 'ag-frameless': cardsShown }">
      <DataTable
        :columns="columns"
        :data="events"
        :loading="loading"
        :cards="compactCards"
        :expandable-actions="false"
        row-key="id"
        selectable
        :selected-keys="selectedIds"
        :selection-label="(row: PromptAuditEvent) => t('admin.promptAudit.events.selectEvent', { id: row.id })"
        @update:selected-keys="keys => emit('selection', keys.map(Number))"
      >
        <template #empty><EmptyState :title="t('admin.promptAudit.events.empty')" /></template>
        <template #cell-identity="{ row, mobile }">
          <div class="ag-cell-lines event-lines" :data-test="`event-${row.id}`" :title="[row.snapshot.username, row.snapshot.user_email, row.snapshot.api_key_name].filter(Boolean).join(' · ')">
            <span><BreakableText :value="row.snapshot.user_email || row.snapshot.username" :whole="!mobile" /></span>
            <span><template v-if="row.snapshot.username && row.snapshot.user_email"><span><BreakableText :value="row.snapshot.username" :whole="!mobile" /></span> · </template><span><BreakableText :value="row.snapshot.api_key_name" :whole="!mobile" /></span></span>
          </div>
        </template>
        <template #cell-result="{ row }">
          <div class="ag-cell-lines event-lines" :title="row.categories.length ? formatCategories(row.categories) : undefined">
            <strong :data-tone="decisionTone(row.decision)">{{ formatDecisionRisk(row.decision, row.risk_level) }}</strong>
            <span v-if="row.categories.length">{{ formatCategories(row.categories) }}</span>
          </div>
        </template>
        <template #cell-preview="{ row }"><p class="event-preview" :title="row.snapshot.redacted_preview || undefined">{{ row.snapshot.redacted_preview || '—' }}</p></template>
        <template #cell-route="{ row, mobile }">
          <div class="ag-cell-lines event-lines" :title="`${row.snapshot.protocol} · ${row.snapshot.stage || 'http'}`">
            <span><BreakableText :value="row.snapshot.model" :whole="!mobile" /></span>
            <span><BreakableText :value="row.snapshot.endpoint" :whole="!mobile" /></span>
          </div>
        </template>
        <template #cell-group="{ row }"><span class="event-group" :title="row.snapshot.group_name || undefined"><BreakableText :value="row.snapshot.group_name" /></span></template>
        <template #cell-time="{ row }">
          <time :datetime="row.created_at" class="ag-cell-lines event-lines"><span v-for="part in timeParts(row.created_at)" :key="part">{{ part }}</span></time>
        </template>
        <template #cell-actions="{ row, mobile }">
          <RowActions
            :mobile="mobile"
            :label="t('common.actions')"
            :actions="[
              { key: 'view', icon: 'eye', label: t('common.view'), onSelect: () => emit('view', row.id) },
              { key: 'delete', icon: 'trash', label: t('common.delete'), tone: 'danger', onSelect: () => emit('delete', row.id) },
            ]"
          />
        </template>
      </DataTable>
      <div v-if="total > 0" class="event-foot"><Pagination :total="total" :page="page" :page-size="pageSize" @update:page="$emit('page', $event)" @update:page-size="$emit('page-size', $event)" /></div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, h, reactive, ref, useId, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useElementSize, useMediaQuery } from '@vueuse/core'
import DataTable from '@/components/common/DataTable.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import Select from '@/components/common/Select.vue'
import RecordToolbar from '@/components/layout/RecordToolbar.vue'
import RowActions from '@/components/common/RowActions.vue'
import SearchInput from '@/components/common/SearchInput.vue'
import { timeParts } from '@/components/admin/settings/timeParts'
import Icon from '@/components/icons/Icon.vue'
import type { Column } from '@/components/common/types'
import Pagination from '@/components/common/Pagination.vue'
import type { PromptAuditEvent, PromptEventFilters } from '../types'
import { cloneData, emptyEventFilters, SCANNER_CATALOG } from '../viewModel'

const props = defineProps<{
  events: PromptAuditEvent[]; total: number; page: number; pageSize: number
  filters: PromptEventFilters; selectedIds: number[]; loading: boolean; error: string
}>()
const emit = defineEmits<{
  (event: 'filters-change', value: PromptEventFilters): void
  (event: 'search', value: PromptEventFilters): void
  (event: 'selection', value: number[]): void
  (event: 'page', value: number): void
  (event: 'page-size', value: number): void
  (event: 'view', id: number): void
  (event: 'delete', id: number): void
  (event: 'batch-delete'): void
  (event: 'preview-delete'): void
}>()
const { t } = useI18n()
const localFilters = reactive<PromptEventFilters>(cloneData(props.filters))
watch(() => props.filters, (value) => Object.assign(localFilters, cloneData(value)), { deep: true })

/** Conditions few searches need; the button that folds them says how many are set. */
const moreFields = [
  { key: 'start_at', label: 'startAt', type: 'datetime-local' },
  { key: 'end_at', label: 'endAt', type: 'datetime-local' },
  { key: 'endpoint', label: 'endpoint', type: 'text' },
  { key: 'group_id', label: 'groupId', type: 'number' },
  { key: 'user_id', label: 'userId', type: 'number' },
  { key: 'api_key_id', label: 'apiKeyId', type: 'number' },
  { key: 'request_id', label: 'requestId', type: 'text' },
  { key: 'prompt_hash', label: 'promptHash', type: 'text' },
] as const
const moreId = useId()
const moreOpen = ref(false)
/** Something narrows the list, so there is something to reset. */
const filtered = computed(() => Object.values(localFilters).some((value) => String(value ?? '').trim()))
const moreCount = computed(() => moreFields.filter((field) => String(localFilters[field.key] ?? '').trim()).length)
const decisionOptions = computed(() => [
  { value: '', label: t('admin.promptAudit.events.allDecisions') },
  ...[...DECISIONS].map((value) => ({ value, label: translateDecision(value) })),
])
const riskOptions = computed(() => [
  { value: '', label: t('admin.promptAudit.events.allRisks') },
  ...[...RISK_LEVELS].map((value) => ({ value, label: translateRiskLevel(value) })),
])
const workspace = ref<HTMLElement>()
const { width } = useElementSize(workspace)
const columns = computed<Column[]>(() => [
  { key: 'identity', label: t('admin.promptAudit.events.account'), fullLabel: t('admin.promptAudit.events.identity'), width: 228, mobileRole: 'title' },
  { key: 'result', label: t('admin.promptAudit.events.result'), width: 156, mobileRole: 'lead' },
  { key: 'preview', label: t('admin.promptAudit.events.preview'), width: 176, mobileRole: 'block' },
  { key: 'route', label: t('admin.promptAudit.events.route'), width: 160, mobileRole: 'pair' }, // /v1/chat/completions on one line
  { key: 'group', label: t('admin.promptAudit.events.group'), width: 104, mobileRole: 'pair' },
  { key: 'time', label: t('admin.promptAudit.events.time'), width: 104, mobileRole: 'corner' },
  { key: 'actions', label: t('admin.promptAudit.common.actions'), width: 96 },
])
// Also allow the table's 44 px selection column.
const compactCards = computed(() => width.value > 0 && width.value < columns.value.reduce((sum, column) => sum + (column.width || 0), 44))
// DataTable also draws cards on a window under 1024 px.
const narrowWindow = useMediaQuery('(max-width: 1023px)')
const cardsShown = computed(() => compactCards.value || narrowWindow.value)

// Add line break opportunities without inserting characters into copied text. A table cell keeps its one line `whole`.
function BreakableText({ value, whole }: { value?: string; whole?: boolean }) {
  return whole ? value || '—' : (value || '—').split(/([@./_-])/).map((part, index) => index % 2 ? [part, h('wbr')] : part)
}
BreakableText.props = { value: String, whole: Boolean }

function filtersChanged() {
  emit('filters-change', cloneData(localFilters))
}
function applyFilters() {
  const value = cloneData(localFilters)
  emit('filters-change', value)
  emit('search', value)
}
function resetFilters() {
  Object.assign(localFilters, emptyEventFilters())
  applyFilters()
}
function decisionTone(decision: string): 'warn' | 'crit' | undefined {
  return decision === 'critical' ? 'crit' : decision === 'flag' ? 'warn' : undefined
}
const DECISIONS = new Set(['pass', 'flag', 'critical'])
const RISK_LEVELS = new Set(['low', 'medium', 'high', 'critical'])

function translateDecision(decision: string): string {
  return DECISIONS.has(decision) ? t(`admin.promptAudit.decisions.${decision}`) : decision
}
function translateRiskLevel(riskLevel: string): string {
  return RISK_LEVELS.has(riskLevel) ? t(`admin.promptAudit.riskLevels.${riskLevel}`) : riskLevel
}
function translateCategory(category: string): string {
  return SCANNER_CATALOG.some((scanner) => scanner.id === category)
    ? t(`admin.promptAudit.scanners.${category}`)
    : category
}
function formatDecisionRisk(decision: string, riskLevel: string): string {
  // The verdict and the level can be the same word: it is said once.
  return [...new Set([translateDecision(decision), translateRiskLevel(riskLevel)])].join(' · ')
}
function formatCategories(categories: string[]): string {
  return categories.map(translateCategory).join(', ')
}
</script>

<style scoped>
/* The word comes before the button that looks for it, on a narrow frame too. */
.audit-events :deep(.ag-record-primary) { order: 0; }
.event-foot { border-top: var(--ag-line) solid var(--ag-wall) !important; }
.ag-frameless > .event-foot { border-top: 0 !important; }
:root body .events-delete:not(#ag) { color: var(--ag-crit-ink) !important; }
/* Two lines a cell, each on one line of its own; the whole of a long name is its hint and opens with the row. */
.event-lines { width: 100%; }
:root body .event-list :deep(.table-wrapper) .event-lines > :is(span, strong):not(#ag):not(#ag) { display: block; overflow: hidden; max-width: 100%; text-overflow: ellipsis; white-space: nowrap; }
/* The words asked and the group's name have two lines, as high as the cells beside them; a name turns after its dash. */
.event-preview, .event-list :deep(.table-wrapper) .event-group { display: -webkit-box; overflow: hidden; margin: 0; -webkit-box-orient: vertical; -webkit-line-clamp: 2; }
.event-list :deep(.data-card) .event-lines { overflow-wrap: anywhere; }
.event-list :deep(.data-card) .event-group { white-space: normal; overflow-wrap: anywhere; }
:root body .event-lines strong[data-tone='warn']:not(#ag):not(#ag) { color: var(--ag-warn-ink) !important; }
:root body .event-lines strong[data-tone='crit']:not(#ag):not(#ag) { color: var(--ag-crit-ink) !important; }
.event-lines strong[data-tone]::before { content: '▲ '; }
</style>
