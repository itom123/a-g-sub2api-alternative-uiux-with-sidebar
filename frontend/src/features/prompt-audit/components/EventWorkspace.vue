<template>
  <section ref="workspace" aria-labelledby="prompt-events-title" class="audit-events py-6">
    <div class="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h2 id="prompt-events-title" class="text-base font-semibold text-gray-950 dark:text-white">{{ t('admin.promptAudit.events.title') }}</h2>
        <p class="mt-1 text-sm text-gray-500 dark:text-dark-300">{{ t('admin.promptAudit.events.description') }}</p>
      </div>
      <div class="flex flex-wrap gap-2">
        <button type="button" class="btn btn-secondary btn-sm" :disabled="selectedIds.length === 0" @click="$emit('batch-delete')">
          {{ t('admin.promptAudit.events.deleteSelected', { count: selectedIds.length }) }}
        </button>
        <button type="button" class="btn btn-danger btn-sm" data-test="filter-delete" @click="$emit('preview-delete')">
          {{ t('admin.promptAudit.events.deleteByFilter') }}
        </button>
      </div>
    </div>

    <form class="event-filters mt-5" @submit.prevent="applyFilters">
      <label class="text-xs text-gray-600 dark:text-dark-200">
        <span>{{ t('admin.promptAudit.events.decision') }}</span>
        <select v-model="localFilters.decision" class="input mt-1 w-full" :aria-label="t('admin.promptAudit.events.decision')" @change="filtersChanged">
          <option value="">{{ t('common.all') }}</option>
          <option value="pass">{{ t('admin.promptAudit.decisions.pass') }}</option>
          <option value="flag">{{ t('admin.promptAudit.decisions.flag') }}</option>
          <option value="critical">{{ t('admin.promptAudit.decisions.critical') }}</option>
        </select>
      </label>
      <label class="text-xs text-gray-600 dark:text-dark-200">
        <span>{{ t('admin.promptAudit.events.risk') }}</span>
        <select v-model="localFilters.risk_level" class="input mt-1 w-full" :aria-label="t('admin.promptAudit.events.risk')" @change="filtersChanged">
          <option value="">{{ t('common.all') }}</option>
          <option value="low">{{ t('admin.promptAudit.riskLevels.low') }}</option>
          <option value="medium">{{ t('admin.promptAudit.riskLevels.medium') }}</option>
          <option value="high">{{ t('admin.promptAudit.riskLevels.high') }}</option>
          <option value="critical">{{ t('admin.promptAudit.riskLevels.critical') }}</option>
        </select>
      </label>
      <FilterInput v-model="localFilters.endpoint" :label="t('admin.promptAudit.events.endpoint')" @change="filtersChanged" />
      <FilterInput v-model="localFilters.group_id" :label="t('admin.promptAudit.events.groupId')" type="number" @change="filtersChanged" />
      <FilterInput v-model="localFilters.user_id" :label="t('admin.promptAudit.events.userId')" type="number" @change="filtersChanged" />
      <FilterInput v-model="localFilters.api_key_id" :label="t('admin.promptAudit.events.apiKeyId')" type="number" @change="filtersChanged" />
      <FilterInput v-model="localFilters.request_id" :label="t('admin.promptAudit.events.requestId')" @change="filtersChanged" />
      <FilterInput v-model="localFilters.prompt_hash" :label="t('admin.promptAudit.events.promptHash')" @change="filtersChanged" />
      <FilterInput v-model="localFilters.keyword" :label="t('admin.promptAudit.events.keyword')" @change="filtersChanged" />
      <label class="text-xs text-gray-600 dark:text-dark-200">
        <span>{{ t('admin.promptAudit.events.startAt') }}</span>
        <input v-model="localFilters.start_at" type="datetime-local" class="input mt-1 w-full" :aria-label="t('admin.promptAudit.events.startAt')" @change="filtersChanged" />
      </label>
      <label class="text-xs text-gray-600 dark:text-dark-200">
        <span>{{ t('admin.promptAudit.events.endAt') }}</span>
        <input v-model="localFilters.end_at" type="datetime-local" class="input mt-1 w-full" :aria-label="t('admin.promptAudit.events.endAt')" @change="filtersChanged" />
      </label>
      <div class="flex flex-wrap items-end gap-2">
        <button type="submit" class="btn btn-primary btn-sm">{{ t('common.search') }}</button>
        <button type="button" class="btn btn-ghost btn-sm" @click="resetFilters">{{ t('common.reset') }}</button>
      </div>
    </form>
    <div v-if="error" role="alert" class="mt-4 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700 dark:bg-red-950/30 dark:text-red-300">{{ error }}</div>
    <div class="event-list mt-5">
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
        <template #empty>
          <p class="px-4 py-8 text-center text-sm">{{ t('admin.promptAudit.events.empty') }}</p>
        </template>
        <template #cell-time="{ row }">
          <time :datetime="row.created_at" class="text-xs tabular-nums">{{ formatDate(row.created_at) }}</time>
        </template>
        <template #cell-identity="{ row, mobile }">
          <dl :data-test="`event-${row.id}`" class="event-identity-list grid gap-1 text-left">
            <div v-for="item in identity(row)" :key="item.label" class="event-identity">
              <dt :class="{ 'sr-only': !mobile }" class="text-xs text-gray-500 dark:text-dark-400">{{ item.label }}</dt>
              <dd class="flex min-w-0 items-center gap-2 text-xs">
                <span class="min-w-0 flex-1"><BreakableText :value="item.value" /></span>
                <button
                  v-if="item.value"
                  type="button"
                  class="ag-row-action"
                  :aria-label="`${t('common.copy')} ${item.label}`"
                  :title="`${t('common.copy')} ${item.label}`"
                  @click="copyToClipboard(item.value)"
                >
                  <Icon name="copy" size="sm" />
                </button>
              </dd>
            </div>
          </dl>
        </template>
        <template #cell-group="{ row }">
          <span>{{ row.snapshot.group_name || '—' }}</span>
        </template>
        <template #cell-route="{ row }">
          <p class="font-medium"><BreakableText :value="row.snapshot.endpoint" /></p>
          <p class="mt-1 text-xs text-gray-500"><BreakableText :value="row.snapshot.model" /> · <BreakableText :value="row.snapshot.protocol" /> · {{ row.snapshot.stage || 'http' }}</p>
        </template>
        <template #cell-result="{ row }">
          <span class="text-sm font-semibold" :class="decisionClass(row.decision)">{{ formatDecisionRisk(row.decision, row.risk_level) }}</span>
          <p class="mt-1 text-xs text-gray-500">{{ formatCategories(row.categories) }}</p>
        </template>
        <template #cell-preview="{ row }">
          <p class="line-clamp-3 text-gray-600 dark:text-dark-300">{{ row.snapshot.redacted_preview || '—' }}</p>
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
      <Pagination :total="total" :page="page" :page-size="pageSize" @update:page="$emit('page', $event)" @update:page-size="$emit('page-size', $event)" />
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, defineComponent, h, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useElementSize } from '@vueuse/core'
import DataTable from '@/components/common/DataTable.vue'
import RowActions from '@/components/common/RowActions.vue'
import Icon from '@/components/icons/Icon.vue'
import type { Column } from '@/components/common/types'
import { useClipboard } from '@/composables/useClipboard'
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
const { t, locale } = useI18n()
const localFilters = reactive<PromptEventFilters>(cloneData(props.filters))
watch(() => props.filters, (value) => Object.assign(localFilters, cloneData(value)), { deep: true })
const { copyToClipboard } = useClipboard()
const workspace = ref<HTMLElement>()
const { width } = useElementSize(workspace)
const columns = computed<Column[]>(() => [
  { key: 'time', label: t('admin.promptAudit.events.time'), width: 116, mobileRole: 'title' },
  { key: 'identity', label: t('admin.promptAudit.events.identity'), width: 222, mobileRole: 'block' },
  { key: 'group', label: t('admin.promptAudit.events.group'), width: 96, mobileRole: 'block' },
  { key: 'route', label: t('admin.promptAudit.events.route'), width: 151, mobileRole: 'block' },
  { key: 'result', label: t('admin.promptAudit.events.result'), width: 136, mobileRole: 'lead' },
  { key: 'preview', label: t('admin.promptAudit.events.preview'), width: 158, mobileRole: 'block' },
  { key: 'actions', label: t('admin.promptAudit.common.actions'), width: 98 },
])
// Also allow the table's 44 px selection column.
const compactCards = computed(() => width.value > 0 && width.value < columns.value.reduce((sum, column) => sum + (column.width || 0), 44))

function identity(event: PromptAuditEvent) {
  return [
    { label: t('admin.promptAudit.events.user'), value: event.snapshot.username },
    { label: t('admin.promptAudit.events.email'), value: event.snapshot.user_email },
    { label: t('admin.promptAudit.events.apiKey'), value: event.snapshot.api_key_name },
  ]
}

// Add line break opportunities without inserting characters into copied text.
function BreakableText({ value }: { value?: string }) {
  return (value || '—').split(/([@./_-])/).map((part, index) => index % 2 ? [part, h('wbr')] : part)
}

const FilterInput = defineComponent({
  props: { modelValue: { type: String, required: true }, label: { type: String, required: true }, type: { type: String, default: 'text' } },
  emits: ['update:modelValue', 'change'],
  setup(componentProps, { emit: componentEmit }) {
    return () => h('label', { class: 'text-xs text-gray-600 dark:text-dark-200' }, [
      h('span', componentProps.label),
      h('input', {
        value: componentProps.modelValue, type: componentProps.type, class: 'input mt-1 w-full', 'aria-label': componentProps.label,
        onInput: (event: Event) => componentEmit('update:modelValue', (event.target as HTMLInputElement).value),
        onChange: () => componentEmit('change'),
      }),
    ])
  },
})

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
function formatDate(value: string): string {
  return new Intl.DateTimeFormat(locale.value, { dateStyle: 'short', timeStyle: 'medium' }).format(new Date(value))
}
function decisionClass(decision: string): string {
  if (decision === 'critical') return 'text-red-700 dark:text-red-300'
  if (decision === 'flag') return 'text-amber-700 dark:text-amber-300'
  return 'text-emerald-700 dark:text-emerald-300'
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
  return `${translateDecision(decision)} · ${translateRiskLevel(riskLevel)}`
}
function formatCategories(categories: string[]): string {
  if (!categories.length) return '—'
  return categories.map(translateCategory).join(', ')
}
</script>

<style scoped>
.audit-events { container-type: inline-size; }
.event-filters {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  align-items: end;
  gap: var(--ag-g-12);
}
.event-filters > * { min-width: 0; }
.event-list { overflow-wrap: anywhere; }
.event-list :deep(.data-card-list) { padding-inline: 0 !important; }
.event-list :deep([data-field="identity"] > .data-card-label) { display: none; }
.event-identity-list { container-type: inline-size; }
.event-identity {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  align-items: center;
}
@container (min-width: 20rem) {
  .event-identity:has(dt:not(.sr-only)) {
    grid-template-columns: 6rem minmax(0, 1fr);
    gap: var(--ag-g-7);
  }
}
.event-list :deep(td) { white-space: normal; overflow-wrap: anywhere; }
@container (min-width: 22rem) {
  .event-filters { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .event-filters label:has([type="datetime-local"]), .event-filters > div { grid-column: span 2; }
}
@container (min-width: 32rem) {
  .event-filters label:has([type="datetime-local"]), .event-filters > div { grid-column: auto; }
}
@container (min-width: 48rem) {
  .event-filters { grid-template-columns: repeat(3, minmax(0, 1fr)); }
}
@container (min-width: 64rem) {
  .event-filters { grid-template-columns: repeat(4, minmax(0, 1fr)); }
}
@container (min-width: 96rem) {
  .event-filters { grid-template-columns: repeat(6, minmax(0, 1fr)); }
}
</style>
