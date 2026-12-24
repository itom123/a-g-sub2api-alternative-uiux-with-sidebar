<template>
  <!-- What the provider lists against what this account maps: a state, one line of facts, and two folded lists. -->
  <section data-testid="grok-model-diagnostics" class="ag-sections min-w-0 max-w-full overflow-hidden" :aria-labelledby="titleId">
    <div class="ag-section">
    <TitleCard :level="4" plain :title="t('admin.accounts.grokModelDiagnostics.catalogTitle')" :title-id="titleId">
      <template #left>
        <p class="ag-title-word" data-testid="grok-diagnostics-state"><span :class="needsAttention && 'badge badge-warning'">{{ headline }}</span></p>
      </template>
      <template #right>
        <button
          v-if="canSync"
          type="button"
          data-testid="grok-diagnostics-sync"
          class="btn btn-secondary"
          :title="t('admin.accounts.grokModelDiagnostics.syncSavedConfig')"
          :aria-label="`${t('admin.accounts.grokModelDiagnostics.syncCatalog')} — ${t('admin.accounts.grokModelDiagnostics.syncSavedConfig')}`"
          :disabled="syncing || loading"
          @click="requestSync"
        >
          {{ syncing ? t('common.loading') : t('admin.accounts.grokModelDiagnostics.syncCatalog') }}
        </button>
      </template>
    </TitleCard>

    <!-- What is known about it, one fact a line, and what opens the two lists: one room. -->
    <div class="ag-form catalog-room">
    <p data-testid="grok-diagnostics-summary" class="catalog-line">
      <span v-if="modelCountLabel">{{ modelCountLabel }}</span>
      <span v-if="catalogHost">{{ catalogHost }}</span>
      <span data-testid="grok-diagnostics-last-success">{{ t('admin.accounts.grokModelDiagnostics.lastSuccessRelative', { time: lastSuccessRelative }) }}</span>
    </p>
    <p v-if="loading" class="catalog-line" role="status">{{ t('common.loading') }}</p>
    <p v-if="refreshFailed" data-testid="grok-diagnostics-refresh-failed" class="catalog-line" role="alert">
      <span class="badge badge-danger">{{ t('admin.accounts.grokModelDiagnostics.refreshFailed') }}</span>
    </p>

    <p v-if="showFailureNotice || showFallbackNotice || showStateNotice || showPreviousValid" class="catalog-line">
      <span v-if="showFailureNotice">{{ attemptErrorLabel }}</span>
      <span v-if="showFallbackNotice">{{ t('admin.accounts.grokModelDiagnostics.fallbackNotice') }}</span>
      <span v-if="showPreviousValid">{{ t('admin.accounts.grokModelDiagnostics.previousCatalogValid') }}</span>
      <span v-if="effectiveState === 'stale'">{{ t('admin.accounts.grokModelDiagnostics.staleNotice') }}</span>
      <span v-if="effectiveState === 'source_changed'">{{ t('admin.accounts.grokModelDiagnostics.changedNotice') }}</span>
      <span v-if="effectiveState === 'unknown'">{{ t('admin.accounts.grokModelDiagnostics.unknownNotice') }}</span>
    </p>
    <p v-if="missingMappings.length > 0" class="catalog-line">
      <span data-testid="grok-diagnostics-missing-summary">{{ t('admin.accounts.grokModelDiagnostics.missingSummary', { count: missingMappings.length }) }}</span>
      <span>{{ t('admin.accounts.grokModelDiagnostics.summaryNotice') }}</span>
    </p>
    <p v-if="dirty" data-testid="grok-diagnostics-dirty" class="catalog-line">{{ t('admin.accounts.grokModelDiagnostics.savedConfigHint') }}</p>

    <div class="ag-floor">
      <button
        v-if="missingMappings.length > 0"
        type="button"
        data-testid="grok-diagnostics-difference-toggle"
        class="btn btn-secondary"
        :aria-expanded="differencesOpen"
        :aria-controls="differencesId"
        @click="differencesOpen = !differencesOpen"
      >
        {{ differencesOpen ? t('admin.accounts.grokModelDiagnostics.hideDifferences') : t('admin.accounts.grokModelDiagnostics.viewDifferences') }}
        <Icon name="chevronDown" size="sm" aria-hidden="true" :class="differencesOpen && 'rotate-180'" />
      </button>
      <button
        type="button"
        data-testid="grok-diagnostics-details-toggle"
        class="btn btn-secondary"
        :aria-expanded="detailsOpen"
        :aria-controls="detailsId"
        @click="detailsOpen = !detailsOpen"
      >
        {{ t('admin.accounts.grokModelDiagnostics.details') }}
        <Icon name="chevronDown" size="sm" aria-hidden="true" :class="detailsOpen && 'rotate-180'" />
      </button>
    </div>
    </div>
    </div>

    <div v-if="missingMappings.length > 0 && differencesOpen" :id="differencesId" data-testid="grok-diagnostics-difference-list" class="ag-sections">
      <p class="catalog-line">
        <span>{{ t('admin.accounts.grokModelDiagnostics.notListed') }}</span>
        <span>{{ t('admin.accounts.grokModelDiagnostics.compatibilityNotice') }}</span>
        <span v-if="attemptStatus === 'configured_fallback'">{{ t('admin.accounts.grokModelDiagnostics.lastSuccessRelative', { time: lastSuccessRelative }) }}</span>
      </p>
      <ul class="ag-sections catalog-list">
        <li v-for="(item, index) in missingMappings" :key="`${item.requested}-${index}`" class="ag-rooms">
          <MappingRow :item="item" :status="''" />
        </li>
      </ul>
    </div>

    <div v-if="detailsOpen" :id="detailsId" data-testid="grok-diagnostics-details" class="ag-sections">
      <dl class="ag-rooms catalog-facts" data-stack style="--ag-rooms: 3">
        <div>
          <dt>{{ effectiveState !== 'fresh' ? t('admin.accounts.grokModelDiagnostics.historicalSource') : t('admin.accounts.grokModelDiagnostics.source') }}</dt>
          <dd data-testid="grok-diagnostics-endpoint" class="break-all">{{ diagnostics?.endpoint || t('admin.accounts.grokModelDiagnostics.unknown') }}</dd>
        </div>
        <div>
          <dt>{{ t('admin.accounts.grokModelDiagnostics.lastSuccess') }}</dt>
          <dd>{{ observedTime(diagnostics?.fetched_at) }}</dd>
        </div>
        <div>
          <dt>{{ t('admin.accounts.grokModelDiagnostics.lastAttempt') }}</dt>
          <dd data-testid="grok-diagnostics-last-attempt">
            <template v-if="diagnostics?.last_attempt">
              {{ attemptLabel }}<template v-if="attemptDetail"> · {{ attemptDetail }}</template><br />
              {{ observedTime(diagnostics.last_attempt.finished_at) }}
            </template>
            <template v-else>{{ t('admin.accounts.grokModelDiagnostics.unknown') }}</template>
          </dd>
        </div>
      </dl>

      <SetSection :level="4" bare :title="effectiveState !== 'fresh' ? t('admin.accounts.grokModelDiagnostics.historicalModels') : t('admin.accounts.grokModelDiagnostics.upstreamModels')">
        <ul v-if="diagnostics?.models?.length" class="ag-rooms catalog-list max-h-48 overflow-y-auto" data-full="3">
          <li v-for="model in diagnostics.models" :key="model" data-testid="grok-diagnostics-model" class="catalog-cell min-w-0 break-all font-mono text-xs">{{ model }}</li>
        </ul>
        <p v-else class="catalog-line">—</p>
      </SetSection>

      <SetSection :level="4" bare :title="t('admin.accounts.grokModelDiagnostics.savedMappings')" data-testid="grok-diagnostics-mappings">
        <div class="ag-sections">
          <p v-if="hasFreshGaps" class="catalog-line">{{ t('admin.accounts.grokModelDiagnostics.compatibilityNotice') }}</p>
          <ul v-if="diagnostics?.mappings?.length" class="ag-sections catalog-list">
            <li v-for="(item, index) in diagnostics.mappings" :key="`${item.requested}-${index}`" class="ag-rooms">
              <MappingRow :item="item" :status="mappingStatus(item)" />
            </li>
          </ul>
          <p v-else class="catalog-line">—</p>
        </div>
      </SetSection>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, defineComponent, h, onBeforeUnmount, onMounted, ref, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import type { GrokModelDiagnosticItem, GrokModelDiagnostics } from '@/types'
import { formatDateTime, formatRelativeTime } from '@/utils/format'
import Icon from '@/components/icons/Icon.vue'
import SetSection from '@/components/common/SetSection.vue'
import TitleCard from '@/components/common/TitleCard.vue'

const props = withDefaults(defineProps<{
  diagnostics: GrokModelDiagnostics | null
  loading?: boolean
  dirty?: boolean
  refreshFailed?: boolean
  canSync?: boolean
  syncing?: boolean
}>(), {
  diagnostics: null,
  loading: false,
  dirty: false,
  refreshFailed: false,
  canSync: false,
  syncing: false
})

const emit = defineEmits<{
  sync: []
}>()

const { t } = useI18n()
const nowMs = ref(Date.now())
const detailsOpen = ref(false)
const differencesOpen = ref(false)
const instanceId = useId()
const titleId = 'grok-catalog-title-' + instanceId
const detailsId = 'grok-catalog-' + instanceId
const differencesId = 'grok-differences-' + instanceId
const RFC3339_RE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d+)?(?:Z|[+-](\d{2}):(\d{2}))$/
const ATTEMPT_LABEL_KEYS: Record<string, string> = {
  success: 'admin.accounts.grokModelDiagnostics.attemptSuccess',
  failed: 'admin.accounts.grokModelDiagnostics.syncFailed',
  configured_fallback: 'admin.accounts.grokModelDiagnostics.attemptFallback'
}
const ERROR_LABEL_KEYS: Record<string, string> = {
  configuration: 'admin.accounts.grokModelDiagnostics.errorConfiguration',
  http_error: 'admin.accounts.grokModelDiagnostics.errorHTTP',
  transport: 'admin.accounts.grokModelDiagnostics.errorTransport',
  invalid_response: 'admin.accounts.grokModelDiagnostics.errorInvalidResponse',
  empty_catalog: 'admin.accounts.grokModelDiagnostics.errorEmptyCatalog',
  too_large: 'admin.accounts.grokModelDiagnostics.errorTooLarge',
  persistence: 'admin.accounts.grokModelDiagnostics.errorPersistence'
}

function ownedLabelKey(table: Record<string, string>, value: string | undefined): string | undefined {
  if (!value || !Object.prototype.hasOwnProperty.call(table, value)) return undefined
  return table[value]
}

let timer: ReturnType<typeof setInterval> | undefined

onMounted(() => {
  timer = setInterval(() => {
    nowMs.value = Date.now()
  }, 1000)
})

onBeforeUnmount(() => {
  if (timer !== undefined) clearInterval(timer)
})

function daysInMonth(year: number, month: number): number {
  if (month === 2) {
    const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0
    return leap ? 29 : 28
  }
  return [31, 0, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1] ?? 0
}

function parseCatalogTime(value: string | undefined): number | null {
  if (!value) return null
  const match = RFC3339_RE.exec(value.trim())
  if (!match) return null
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const hour = Number(match[4])
  const minute = Number(match[5])
  const second = Number(match[6])
  const offsetHour = match[7] === undefined ? 0 : Number(match[7])
  const offsetMinute = match[8] === undefined ? 0 : Number(match[8])
  if (
    month < 1 || month > 12 ||
    day < 1 || day > daysInMonth(year, month) ||
    hour > 23 || minute > 59 || second > 59 ||
    offsetHour > 23 || offsetMinute > 59
  ) {
    return null
  }
  const parsed = Date.parse(match[0])
  return Number.isFinite(parsed) ? parsed : null
}

const fetchedMs = computed(() => parseCatalogTime(props.diagnostics?.fetched_at))
const expiresMs = computed(() => parseCatalogTime(props.diagnostics?.expires_at))
const fetchedUsable = computed(() => fetchedMs.value !== null && fetchedMs.value <= nowMs.value)

const effectiveState = computed(() => {
  const diagnostics = props.diagnostics
  if (!diagnostics) return 'unknown'
  if (diagnostics.state === 'fresh') {
    if (!fetchedUsable.value || expiresMs.value === null) return 'unknown'
    if (nowMs.value >= expiresMs.value) return 'stale'
    return 'fresh'
  }
  if (diagnostics.state === 'stale' || diagnostics.state === 'source_changed') {
    if (!fetchedUsable.value) return 'unknown'
    return diagnostics.state
  }
  return 'unknown'
})

const attemptStatus = computed(() => props.diagnostics?.last_attempt?.status ?? '')

const missingMappings = computed(() => effectiveState.value === 'fresh'
  ? (props.diagnostics?.mappings ?? []).filter(item => item.status === 'not_listed')
  : [])

const catalogHost = computed(() => {
  try { return new URL(props.diagnostics?.endpoint ?? '').host }
  catch { return '' }
})

const lastSuccessRelative = computed(() => {
  const time = fetchedMs.value
  const current = nowMs.value
  if (time === null || time > current) return t('admin.accounts.grokModelDiagnostics.unknown')
  return formatRelativeTime(props.diagnostics?.fetched_at)
})

const modelCountLabel = computed(() => {
  const count = props.diagnostics?.models?.length ?? 0
  if (effectiveState.value === 'fresh') {
    return t('admin.accounts.grokModelDiagnostics.modelCount', { count })
  }
  if (effectiveState.value === 'stale' || effectiveState.value === 'source_changed') {
    return t('admin.accounts.grokModelDiagnostics.historicalModelCount', { count })
  }
  return ''
})

const headline = computed(() => {
  if (effectiveState.value === 'stale') return t('admin.accounts.grokModelDiagnostics.stale')
  if (effectiveState.value === 'source_changed') return t('admin.accounts.grokModelDiagnostics.sourceChanged')
  if (effectiveState.value === 'unknown') return t('admin.accounts.grokModelDiagnostics.unknown')
  if (attemptStatus.value === 'failed') return t('admin.accounts.grokModelDiagnostics.syncFailed')
  if (attemptStatus.value === 'configured_fallback') return t('admin.accounts.grokModelDiagnostics.attemptFallback')
  return t('admin.accounts.grokModelDiagnostics.fresh')
})

// A state that asks for something carries the mark; "unknown" alone asks for nothing.
const needsAttention = computed(() => attemptStatus.value === 'failed'
  || attemptStatus.value === 'configured_fallback'
  || effectiveState.value === 'stale'
  || effectiveState.value === 'source_changed')

const attemptLabel = computed(() => {
  const status = props.diagnostics?.last_attempt?.status
  if (!status) return ''
  return t(ownedLabelKey(ATTEMPT_LABEL_KEYS, status) ?? 'admin.accounts.grokModelDiagnostics.attemptUnknown')
})

const attemptErrorLabel = computed(() => {
  const attempt = props.diagnostics?.last_attempt
  if (!attempt || attempt.status !== 'failed') return ''
  return t(ownedLabelKey(ERROR_LABEL_KEYS, attempt.error_code) ?? 'admin.accounts.grokModelDiagnostics.attemptUnavailable')
})

const attemptDetail = computed(() => {
  if (attemptStatus.value === 'configured_fallback') {
    return t('admin.accounts.grokModelDiagnostics.fallbackNotice')
  }
  return attemptErrorLabel.value
})

const showFailureNotice = computed(() => attemptStatus.value === 'failed')
const showFallbackNotice = computed(() => attemptStatus.value === 'configured_fallback')
const showPreviousValid = computed(() => effectiveState.value === 'fresh'
  && (attemptStatus.value === 'failed' || attemptStatus.value === 'configured_fallback'))
const showStateNotice = computed(() => effectiveState.value === 'stale'
  || effectiveState.value === 'source_changed'
  || effectiveState.value === 'unknown')
const hasFreshGaps = computed(() => missingMappings.value.length > 0)

function observedTime(value: string | undefined): string {
  const parsed = parseCatalogTime(value)
  if (parsed === null || parsed > nowMs.value) return t('admin.accounts.grokModelDiagnostics.unknown')
  return formatDateTime(value)
}

function mappingStatus(item: GrokModelDiagnosticItem): string {
  if (item.status === 'out_of_scope') return t('admin.accounts.grokModelDiagnostics.outOfScope')
  if (item.status === 'unverifiable') return t('admin.accounts.grokModelDiagnostics.unverifiable')
  if (item.status === 'not_listed') {
    return effectiveState.value === 'fresh'
      ? t('admin.accounts.grokModelDiagnostics.notListed')
      : t('admin.accounts.grokModelDiagnostics.historicalComparison')
  }
  if (item.status === 'listed') {
    return effectiveState.value === 'fresh'
      ? t('admin.accounts.grokModelDiagnostics.currentListed')
      : t('admin.accounts.grokModelDiagnostics.historicalComparison')
  }
  return ''
}

function requestSync() {
  if (props.syncing || props.loading) return
  emit('sync')
}

const MappingRow = defineComponent({
  name: 'GrokDiagnosticsMappingRow',
  props: {
    item: { type: Object as () => GrokModelDiagnosticItem, required: true },
    status: { type: String, default: '' }
  },
  setup(rowProps) {
    return () => [
      h('span', { class: 'catalog-cell min-w-0 break-all font-mono text-xs' }, rowProps.item.requested),
      h('span', { class: 'catalog-cell min-w-0 break-all font-mono text-xs' }, [
        rowProps.item.upstream ? h('span', ['→ ', rowProps.item.upstream]) : null,
        rowProps.status ? h('span', { class: 'catalog-status' }, rowProps.status) : null
      ])
    ]
  }
})
</script>

<style scoped>
.ag-form.catalog-room { grid-template-columns: minmax(0, 1fr); gap: var(--ag-space-02); }
.catalog-room > .catalog-line { min-height: 0; padding: 0; }
:root body .catalog-room > .ag-floor:not(#ag):not(#ag) { padding: var(--ag-space-04) 0 0; }
.catalog-line { display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 0 var(--ag-space-05); min-height: var(--ag-control); margin: 0; padding: var(--ag-space-03) var(--ag-pad-room); font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); text-align: center; }
.catalog-list { margin: 0; padding: 0; list-style: none; }
:deep(.catalog-cell), .catalog-cell { display: flex; flex-direction: column; align-items: center; justify-content: center; min-height: var(--ag-control); padding: var(--ag-space-02) var(--ag-space-04); background: var(--ag-paper); text-align: center; }
:deep(.catalog-status) { word-break: normal; overflow-wrap: anywhere; text-wrap: balance; color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-2-share), transparent) !important; }
.catalog-facts { margin: 0; }
.catalog-facts > div { display: grid; align-content: center; padding: var(--ag-space-04); font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); text-align: center; }
.catalog-facts dt { color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-2-share), transparent) !important; }
.catalog-facts dd { margin: 0; overflow-wrap: anywhere; }
</style>
