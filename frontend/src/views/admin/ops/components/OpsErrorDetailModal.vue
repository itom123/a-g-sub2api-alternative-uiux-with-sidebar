<template>
  <BaseDialog :show="show" :title="title" width="extra-wide" :close-on-click-outside="true" @close="close">
    <div v-if="loading" class="ag-room-state"><LoadingSpinner size="md" /></div>
    <div v-else-if="!detail" class="ag-room-state">
      <EmptyState v-if="errorId" role="alert" compact retry :title="t('admin.ops.failedToLoadErrorDetail')" @retry="load(errorId)" />
      <EmptyState v-else compact :title="t('admin.ops.errorDetail.noErrorSelected')" />
    </div>
    <div v-else class="ag-sections">
      <!-- What went wrong, in the words nearest the cause; then where it happened. -->
      <p v-if="rootCauseMessage" class="ops-cause" data-testid="error-detail-cause">{{ readable(rootCauseMessage) }}</p>
      <dl class="ag-rooms ops-facts" data-pair style="--ag-rooms: 4">
        <div v-for="fact in facts" :key="fact.label"><dt>{{ fact.label }}</dt><dd v-for="line in fact.lines" :key="line" :title="line"><AddressText :value="line" /></dd></div>
      </dl>

      <!-- 身份上报请求头：账号请求头覆写变量实际发给上游的值 -->
      <SetSection v-if="reportedHeaderGroups.length" :title="t('admin.ops.errorDetail.reportedHeaders.title')" bare data-testid="error-detail-reported-headers">
        <dl v-for="group in reportedHeaderGroups" :key="group.key" class="ops-headers">
          <div v-if="group.accountName || group.accountId != null">
            <dt>{{ t('admin.ops.errorDetail.account') }}</dt>
            <dd>{{ group.accountName || '—' }}<template v-if="group.accountId != null"> #{{ group.accountId }}</template></dd>
          </div>
          <div v-for="header in group.headers" :key="header.name">
            <dt>{{ header.name }}</dt>
            <dd><span><AddressText :value="header.value" /></span>
              <button type="button" class="ag-row-action" :title="t('admin.ops.errorDetail.reportedHeaders.copy')" :aria-label="`${t('admin.ops.errorDetail.reportedHeaders.copy')} ${header.name}`" @click="copyReportedHeader(header.name, header.value)"><Icon name="copy" size="sm" aria-hidden="true" /></button>
            </dd>
          </div>
        </dl>
        <p class="ops-kept">{{ t('admin.ops.errorDetail.reportedHeaders.hint') }}</p>
      </SetSection>

      <SetSection v-if="diagnosticPayloadSections.length" :title="t('admin.ops.errorDetail.diagnosticPayloads')" bare>
        <div class="ag-rooms" style="--ag-rooms: 1">
          <ViewTabs v-if="diagnosticPayloadSections.length > 1" v-model="payload" id-base="ops-payload" :tabs="payloadTabs" :label="t('admin.ops.errorDetail.diagnosticPayloads')" />
          <div v-for="section in diagnosticPayloadSections" v-show="section.key === shownPayload" :id="`ops-payload-panel-${section.key}`" :key="section.key" :role="diagnosticPayloadSections.length > 1 ? 'tabpanel' : undefined" :aria-labelledby="diagnosticPayloadSections.length > 1 ? `ops-payload-tab-${section.key}` : undefined">
            <pre class="ops-payload"><code>{{ prettyJSON(section.value) }}</code></pre>
          </div>
        </div>
      </SetSection>

      <!-- Upstream errors list (only for request errors) -->
      <SetSection v-if="showUpstreamList && (correlatedUpstreamLoading || correlatedUpstreamErrors.length)" :title="t('admin.ops.errorDetails.upstreamErrors')" bare>
        <div v-if="correlatedUpstreamLoading" class="ag-room-state"><LoadingSpinner size="md" /></div>
        <ol v-else class="ops-attempts">
          <li v-for="ev in correlatedUpstreamErrors" :key="ev.id">
            <component :is="getUpstreamResponsePreview(ev) ? 'button' : 'div'" :type="getUpstreamResponsePreview(ev) ? 'button' : undefined" class="ops-attempt" :aria-expanded="getUpstreamResponsePreview(ev) ? expandedUpstreamDetailIds.has(ev.id) : undefined" @click="getUpstreamResponsePreview(ev) && toggleUpstreamDetail(ev.id)">
              <span class="ops-attempt-what"><strong>{{ ev.message || ev.type || '—' }}</strong><small>{{ [ev.type, ev.request_id || ev.client_request_id].filter(Boolean).join(' · ') }}</small></span>
              <b>{{ ev.status_code ?? '—' }}</b>
              <Icon v-if="getUpstreamResponsePreview(ev)" :name="expandedUpstreamDetailIds.has(ev.id) ? 'chevronUp' : 'chevronDown'" size="sm" aria-hidden="true" />
            </component>
            <pre v-if="expandedUpstreamDetailIds.has(ev.id)" class="ops-payload"><code>{{ prettyJSON(getUpstreamResponsePreview(ev)) }}</code></pre>
          </li>
        </ol>
      </SetSection>
    </div>
    <template v-if="backToList" #footer>
      <button type="button" class="btn btn-secondary" data-testid="error-detail-back-to-list" @click="goBack">{{ t('admin.ops.errorDetail.backToList') }}</button>
    </template>
  </BaseDialog>
</template>

<script setup lang="ts">
import EmptyState from '@/components/common/EmptyState.vue'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import AddressText from '@/components/keys/AddressText.vue'
import BaseDialog from '@/components/common/BaseDialog.vue'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import SetSection from '@/components/common/SetSection.vue'
import ViewTabs from '@/components/common/ViewTabs.vue'
import Icon from '@/components/icons/Icon.vue'
import { useAppStore } from '@/stores'
import { opsAPI, type OpsErrorDetail } from '@/api/admin/ops'
import { formatDateTime } from '@/utils/format'
import { useClipboard } from '@/composables/useClipboard'
import { extractReportedHeaderGroups, resolveUpstreamPayload } from '../utils/errorDetailResponse'

interface Props {
  show: boolean
  errorId: number | null
  errorType?: 'request' | 'upstream'
  backToList?: boolean
}

interface Emits {
  (e: 'update:show', value: boolean): void
  (e: 'back'): void
}

const props = defineProps<Props>()
const emit = defineEmits<Emits>()

const { t } = useI18n()
const appStore = useAppStore()

const loading = ref(false)
const detail = ref<OpsErrorDetail | null>(null)

const showUpstreamList = computed(() => props.errorType === 'request')

const requestId = computed(() => detail.value?.request_id || detail.value?.client_request_id || '')

type DiagnosticPayloadKey = 'client' | 'upstream_message' | 'upstream_detail' | 'upstream_events'

const rootCauseMessage = computed(() => {
  const current = detail.value
  if (!current) return ''
  for (const candidate of [current.upstream_error_message, current.upstream_error_detail, current.message, current.error_body]) {
    const value = meaningfulPayload(candidate)
    if (value) return value
  }
  return ''
})

const diagnosticPayloadSections = computed(() => {
  const current = detail.value
  if (!current) return []
  const candidates: Array<{ key: DiagnosticPayloadKey; value: string }> = [
    { key: 'client', value: meaningfulPayload(current.error_body) },
    { key: 'upstream_message', value: meaningfulPayload(current.upstream_error_message) },
    { key: 'upstream_detail', value: meaningfulPayload(current.upstream_error_detail) },
    { key: 'upstream_events', value: meaningfulPayload(current.upstream_errors) }
  ]
  return candidates.filter((section, index, all) => {
    return section.value && all.findIndex(candidate => candidate.value === section.value) === index
  })
})

const payload = ref<DiagnosticPayloadKey>('client')
const shownPayload = computed(() => (diagnosticPayloadSections.value.some((section) => section.key === payload.value) ? payload.value : diagnosticPayloadSections.value[0]?.key))
const payloadTabs = computed(() => diagnosticPayloadSections.value.map((section) => ({ value: section.key, label: diagnosticPayloadLabel(section.key) })))

/** The sentence inside an error body, when it has one. */
function readable(value: string): string {
  try {
    const body = JSON.parse(value)
    return String(body?.error?.message ?? body?.message ?? body?.detail ?? value)
  } catch {
    return value
  }
}

/** Twelve facts, three rows of four; one that is not known keeps its room. The key goes with its user, a mapped
 * model with the one it became. */
const facts = computed(() => {
  const d = detail.value
  if (!d) return []
  const name = (text: string | null | undefined, id: number | null | undefined) => text || (id != null ? String(id) : '')
  // An upstream record is about the account; who asked is said only where the request itself is on screen.
  const showUser = !isUpstreamError(d) || (props.errorType !== 'upstream' && Boolean(d.user_email || d.user_id != null))
  return ([
    ['time', formatDateTime(d.created_at)],
    ['status', String(d.status_code)],
    ['upstreamStatus', d.upstream_status_code != null ? String(d.upstream_status_code) : ''],
    ['requestType', formatRequestTypeLabel(d.request_type)],
    ['user', showUser ? name(d.user_email, d.user_id) : '', d.api_key_prefix],
    ['account', name(d.account_name, d.account_id)],
    ['platform', d.platform],
    ['group', name(d.group_name, d.group_id)],
    ['model', hasModelMapping(d) ? d.requested_model : displayModel(d), hasModelMapping(d) ? `→ ${d.upstream_model}` : ''],
    ['inboundEndpoint', d.inbound_endpoint],
    ['upstreamEndpoint', d.upstream_endpoint],
    ['requestId', requestId.value]
  ] as Array<[string, ...Array<string | null | undefined>]>).map(([key, ...lines]) => {
    const said = lines.filter((line): line is string => Boolean(line))
    return { label: t(`admin.ops.errorDetail.${key}`), lines: said.length ? said : ['—'] }
  })
})

const { copyToClipboard } = useClipboard()

const reportedHeaderGroups = computed(() => extractReportedHeaderGroups(detail.value?.upstream_errors))

function copyReportedHeader(name: string, value: string) {
  void copyToClipboard(`${name}: ${value}`, t('admin.ops.errorDetail.reportedHeaders.copied'))
}

function meaningfulPayload(candidate: unknown): string {
  const value = String(candidate || '').trim()
  if (!value || value === '[]' || value === '{}' || value.toLowerCase() === 'null') return ''
  return value
}

function diagnosticPayloadLabel(key: DiagnosticPayloadKey): string {
  return t(`admin.ops.errorDetail.payloads.${key}`)
}

const title = computed(() => {
  if (!props.errorId) return t('admin.ops.errorDetail.title')
  return t('admin.ops.errorDetail.titleWithId', { id: String(props.errorId) })
})

function isUpstreamError(d: OpsErrorDetail | null): boolean {
  if (!d) return false
  const phase = String(d.phase || '').toLowerCase()
  const owner = String(d.error_owner || '').toLowerCase()
  return phase === 'upstream' && owner === 'provider'
}

function formatRequestTypeLabel(type: number | null | undefined): string {
  switch (type) {
    case 1: return t('admin.ops.errorDetail.requestTypeSync')
    case 2: return t('admin.ops.errorDetail.requestTypeStream')
    case 3: return t('admin.ops.errorDetail.requestTypeWs')
    default: return t('admin.ops.errorDetail.requestTypeUnknown')
  }
}

function hasModelMapping(d: OpsErrorDetail | null): boolean {
  if (!d) return false
  const requested = String(d.requested_model || '').trim()
  const upstream = String(d.upstream_model || '').trim()
  return !!requested && !!upstream && requested !== upstream
}

function displayModel(d: OpsErrorDetail | null): string {
  if (!d) return ''
  const upstream = String(d.upstream_model || '').trim()
  if (upstream) return upstream
  const requested = String(d.requested_model || '').trim()
  if (requested) return requested
  return String(d.model || '').trim()
}

const correlatedUpstream = ref<OpsErrorDetail[]>([])
const correlatedUpstreamLoading = ref(false)

const correlatedUpstreamErrors = computed<OpsErrorDetail[]>(() => correlatedUpstream.value)

const expandedUpstreamDetailIds = ref(new Set<number>())

function getUpstreamResponsePreview(ev: OpsErrorDetail): string {
  const upstreamPayload = resolveUpstreamPayload(ev)
  if (upstreamPayload) return upstreamPayload
  return String(ev.error_body || '').trim()
}

function toggleUpstreamDetail(id: number) {
  const next = new Set(expandedUpstreamDetailIds.value)
  if (next.has(id)) next.delete(id)
  else next.add(id)
  expandedUpstreamDetailIds.value = next
}

async function fetchCorrelatedUpstreamErrors(requestErrorId: number) {
  correlatedUpstreamLoading.value = true
  try {
    const res = await opsAPI.listRequestErrorUpstreamErrors(
      requestErrorId,
      { page: 1, page_size: 100, view: 'all' },
      { include_detail: true }
    )
    correlatedUpstream.value = res.items || []
  } catch (err) {
    console.error('[OpsErrorDetailModal] Failed to load correlated upstream errors', err)
    correlatedUpstream.value = []
  } finally {
    correlatedUpstreamLoading.value = false
  }
}

function close() {
  emit('update:show', false)
}

function goBack() {
  emit('update:show', false)
  emit('back')
}

function prettyJSON(raw?: string): string {
  if (!raw) return 'N/A'
  try {
    return JSON.stringify(JSON.parse(raw), null, 2)
  } catch {
    return raw
  }
}

function load(id: number) {
  expandedUpstreamDetailIds.value = new Set()
  fetchDetail(id)
  if (props.errorType === 'request') {
    fetchCorrelatedUpstreamErrors(id)
  } else {
    correlatedUpstream.value = []
  }
}

async function fetchDetail(id: number) {
  loading.value = true
  try {
    const kind = props.errorType || (detail.value?.phase === 'upstream' ? 'upstream' : 'request')
    const d = kind === 'upstream' ? await opsAPI.getUpstreamErrorDetail(id) : await opsAPI.getRequestErrorDetail(id)
    detail.value = d
  } catch (err: any) {
    detail.value = null
    appStore.showError(err?.message || t('admin.ops.failedToLoadErrorDetail'))
  } finally {
    loading.value = false
  }
}

watch(
  () => [props.show, props.errorId] as const,
  ([show, id]) => {
    if (!show) {
      detail.value = null
      return
    }
    if (typeof id === 'number' && id > 0) load(id)
  },
  { immediate: true }
)
</script>

<style scoped>
:root body .ops-cause:not(#ag) { margin: 0; padding: var(--ag-space-06); font-size: var(--ag-type-title); font-weight: 600; line-height: var(--ag-lead-title); text-align: center; text-wrap: balance; overflow-wrap: anywhere; }
.ops-facts { margin: 0; }
:root body .ops-facts > div:not(#ag) { display: grid; align-content: center; justify-items: center; min-width: 0; min-height: var(--ag-space-11); padding: var(--ag-space-04) var(--ag-space-05); text-align: center; }
:root body .ops-facts dt:not(#ag), :root body .ops-headers dt:not(#ag) { font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-2-share), transparent) !important; }
:root body .ops-facts dd:not(#ag) { max-width: 100%; margin: var(--ag-space-02) 0 0; font-size: var(--ag-type-body); font-weight: 600; line-height: var(--ag-lead-body); overflow-wrap: anywhere; }
:root body .ops-kept:not(#ag) { margin: 0; padding: var(--ag-space-04) var(--ag-space-06); border-top: 1px solid color-mix(in srgb, var(--ag-ink) var(--ag-rule-soft-share), transparent) !important; font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); text-align: center; color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-2-share), transparent) !important; }
:root body .ops-facts dd + dd:not(#ag) { margin: 0; font-size: var(--ag-type-caption); font-weight: 400; line-height: var(--ag-lead-caption); color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-2-share), transparent) !important; }
.ops-headers { margin: 0; }
.ops-headers + .ops-headers { border-top: 1px solid var(--ag-rule); }
.ops-headers > div { display: flex; align-items: center; justify-content: space-between; gap: var(--ag-space-05); min-height: var(--ag-band); padding: 0 var(--ag-space-06); }
:root body .ops-headers > div + div:not(#ag) { border-top: 1px solid color-mix(in srgb, var(--ag-ink) var(--ag-rule-soft-share), transparent) !important; }
:root body .ops-headers dd:not(#ag) { display: flex; align-items: center; gap: var(--ag-space-03); margin: 0; font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); overflow-wrap: anywhere; }
:root body .ops-headers dd > span:not(#ag) { min-width: 0; text-align: right; }
/* The mark, not the edge of its square, ends on the line of the values above it. */
:root body .ops-headers .ag-row-action:not(#ag) { flex: none; margin-inline-end: calc(var(--ag-space-03) * -1); }
:root body .ops-payload:not(#ag) { max-height: 360px; margin: 0; padding: var(--ag-space-05) var(--ag-space-06); overflow: auto; border: 0 !important; background: var(--ag-paper) !important; font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); white-space: pre-wrap; overflow-wrap: anywhere; }
.ops-attempts { margin: 0; padding: 0; list-style: none; }
:root body .ops-attempts > li + li:not(#ag) { border-top: 1px solid color-mix(in srgb, var(--ag-ink) var(--ag-rule-soft-share), transparent) !important; }
:root body .ops-attempt:not(#ag) { display: grid; grid-template-columns: minmax(0, 1fr) auto var(--ag-icon-control); align-items: center; gap: var(--ag-space-05); width: 100%; min-height: var(--ag-row-list-tall); padding: var(--ag-space-03) var(--ag-space-06); border: 0 !important; background: transparent !important; text-align: left; font-variant-numeric: tabular-nums; }
.ops-attempt-what { display: grid; min-width: 0; }
:root body .ops-attempt strong:not(#ag) { font-size: var(--ag-type-body); font-weight: 600; line-height: var(--ag-lead-body); overflow-wrap: anywhere; }
:root body .ops-attempt small:not(#ag) { font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); overflow-wrap: anywhere; color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-2-share), transparent) !important; }
@media (max-width: 767px) {
  .ops-headers > div { padding-inline: var(--ag-space-05); }
  :root body .ops-payload:not(#ag), :root body .ops-attempt:not(#ag), :root body .ops-kept:not(#ag), :root body .ops-cause:not(#ag) { padding-inline: var(--ag-space-05); }
}
</style>
