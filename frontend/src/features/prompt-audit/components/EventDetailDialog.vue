<template>
  <BaseDialog :show="show" :title="t('admin.promptAudit.events.detailTitle')" width="extra-wide" @close="$emit('close')">
    <div class="ag-sections">
      <p v-if="loading" class="ag-room-state" aria-busy="true" role="status">{{ t('common.loading') }}</p>
      <template v-else-if="event">
        <!-- The tabs stand on their own line over the view: one room, so no wall doubles it. -->
        <div>
        <ViewTabs v-model="activeTab" :tabs="views" :label="t('admin.promptAudit.events.detailTitle')" :id-base="panelId" />

        <!-- Fixed panel height so switching tabs does not resize the dialog -->
        <div ref="scroller" class="event-content h-[min(62vh,36rem)] overflow-y-auto" data-test="event-detail-tab-panel">
          <div v-if="activeTab === 'summary'" class="ag-rooms event-pair" data-stack role="tabpanel" :id="`${panelId}-panel-summary`" :aria-labelledby="`${panelId}-tab-summary`" tabindex="0">
            <SetSection bare :level="4" :title="t('admin.promptAudit.events.promptFull')">
              <pre tabindex="0" class="event-text" data-test="summary-prompt-full">{{ displayPrompt(event) }}</pre>
            </SetSection>
            <SetSection bare :level="4" class="event-verdict" :data-tone="decisionTone(event.decision)" :title="formatDecisionAction(event.decision, event.action)">
              <dl class="event-facts">
                <div v-for="fact in identityFacts" :key="fact.label">
                  <dt>{{ fact.label }}</dt>
                  <dd><span>{{ fact.value || '—' }}</span>
                    <button v-if="fact.copy && fact.value" type="button" class="ag-row-action" :aria-label="`${t('common.copy')} ${fact.label}`" :title="`${t('common.copy')} ${fact.label}`" @click="copyToClipboard(fact.value)"><Icon name="copy" size="sm" aria-hidden="true" /></button>
                  </dd>
                </div>
              </dl>
            </SetSection>
          </div>

          <div v-if="activeTab === 'risks'" class="ag-sections" role="tabpanel" :id="`${panelId}-panel-risks`" :aria-labelledby="`${panelId}-tab-risks`" tabindex="0">
            <article v-for="issue in event.issue_summaries" :key="`${issue.scanner_id}-${issue.code}`" class="ag-section" data-test="risk-issue">
              <TitleCard :level="4" :title="issueTitle(issue)">
                <template #left><span class="ag-title-word event-severity" :data-tone="['high', 'critical'].includes(issue.severity) ? 'crit' : issue.severity === 'medium' ? 'warn' : undefined">{{ issueSeverity(issue) }} · {{ issueAction(issue) }}</span></template>
                <template #right><span class="ag-title-word">{{ t('admin.promptAudit.events.score') }} {{ issue.score }}</span></template>
              </TitleCard>
              <FactList v-if="issueFacts(issue).length" :columns="1" :facts="issueFacts(issue)" />
            </article>
            <p v-if="event.issue_summaries.length === 0" class="ag-room-state">{{ t('admin.promptAudit.events.noRisks') }}</p>
            <div class="ag-rooms" data-stack>
              <SetSection bare :level="4" :title="t('admin.promptAudit.events.promptFull')" data-test="risk-prompt-preview">
                <pre tabindex="0" class="event-text overflow-auto" data-test="risk-prompt-full">{{ displayPrompt(event) }}</pre>
              </SetSection>
              <SetSection bare :level="4" :title="t('admin.promptAudit.events.guardReturn')" data-test="risk-guard-return">
                <pre tabindex="0" class="event-text" :title="t('admin.promptAudit.events.guardReturnHint')">{{ formatGuardReturn(event) }}</pre>
              </SetSection>
            </div>
          </div>

          <div v-if="activeTab === 'technical'" role="tabpanel" :id="`${panelId}-panel-technical`" :aria-labelledby="`${panelId}-tab-technical`" tabindex="0"><FactList :facts="technicalFacts" /></div>
        </div>
        </div>
        <p class="event-warning">{{ t('admin.promptAudit.events.promptFullHint') }}</p>
      </template>
    </div>
  </BaseDialog>
</template>

<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import BaseDialog from '@/components/common/BaseDialog.vue'
import SetSection from '@/components/common/SetSection.vue'
import TitleCard from '@/components/common/TitleCard.vue'
import ViewTabs from '@/components/common/ViewTabs.vue'
import Icon from '@/components/icons/Icon.vue'
import FactList, { type Fact } from '@/components/common/FactList.vue'
import { useClipboard } from '@/composables/useClipboard'
import type { PromptAuditEvent, PromptIssueSummary } from '../types'
import { SCANNER_CATALOG } from '../viewModel'

const props = defineProps<{ show: boolean; event: PromptAuditEvent | null; loading: boolean }>()
defineEmits<{ (event: 'close'): void }>()
const { t } = useI18n()
const panelId = useId()
const scroller = ref<HTMLElement>()
const tabs = ['summary', 'risks', 'technical'] as const
const activeTab = ref<(typeof tabs)[number]>('summary')
const views = computed(() => tabs.map((value) => ({ value, label: t(`admin.promptAudit.events.tabs.${value}`), count: value === 'risks' ? props.event?.issue_summaries.length : undefined })))
const { copyToClipboard } = useClipboard()
const identityFacts = computed(() => {
  const event = props.event
  if (!event) return []
  const { snapshot } = event
  return [
    { label: t('admin.promptAudit.events.user'), value: snapshot.username, copy: true },
    { label: t('admin.promptAudit.events.email'), value: snapshot.user_email, copy: true },
    { label: t('admin.promptAudit.events.apiKey'), value: snapshot.api_key_name, copy: true },
    { label: t('admin.promptAudit.events.group'), value: snapshot.group_name },
    { label: t('admin.promptAudit.events.model'), value: snapshot.model },
    { label: t('admin.promptAudit.events.categories'), value: formatCategories(event.categories) },
  ]
})
const technicalFacts = computed<Fact[]>(() => {
  const event = props.event
  if (!event) return []
  const { snapshot } = event
  return [
    { label: t('admin.promptAudit.events.requestId'), value: snapshot.request_id, wide: true },
    { label: t('admin.promptAudit.events.promptHash'), value: snapshot.prompt_hash, wide: true },
    { label: t('admin.promptAudit.events.technical.scanner'), value: `${event.scanner_backend} · ${event.scanner_version}`, wide: true },
    { label: t('admin.promptAudit.events.technical.policy'), value: `${event.policy_id} · v${event.policy_version}`, wide: true },
    { label: t('admin.promptAudit.events.technical.guardEndpoint'), value: event.guard_endpoint_id, wide: true },
    { label: t('admin.promptAudit.events.technical.protocol'), value: `${snapshot.protocol} · ${snapshot.endpoint}`, wide: true },
    { label: t('admin.promptAudit.events.technical.config'), value: `v${event.config_version}` },
    { label: t('admin.promptAudit.events.stage'), value: snapshot.stage || 'http' },
    { label: t('admin.promptAudit.events.technical.chunks'), value: event.chunk_total },
    { label: t('admin.promptAudit.events.technical.latency'), value: `${event.latency_ms} ms` },
  ]
})
watch(() => props.event?.id, () => { activeTab.value = 'summary' })
watch(activeTab, () => {
  if (scroller.value) scroller.value.scrollTop = 0
})

const DECISIONS = new Set(['pass', 'flag', 'critical'])
const ACTIONS = new Set(['Allow', 'Warn', 'Block'])
const RISK_LEVELS = new Set(['low', 'medium', 'high', 'critical'])

function displayPrompt(event: PromptAuditEvent): string {
  return event.snapshot.full_prompt || event.snapshot.redacted_preview || '—'
}

function decisionTone(decision: string): 'warn' | 'crit' | undefined {
  return decision === 'critical' ? 'crit' : decision === 'flag' ? 'warn' : undefined
}
function formatDecisionAction(decision: string, action: string): string {
  const decisionLabel = DECISIONS.has(decision) ? t(`admin.promptAudit.decisions.${decision}`) : decision
  const actionLabel = ACTIONS.has(action) ? t(`admin.promptAudit.actions.${action}`) : action
  return [...new Set([decisionLabel, actionLabel])].join(' · ')
}
function translateCategory(category: string): string {
  return SCANNER_CATALOG.some((scanner) => scanner.id === category)
    ? t(`admin.promptAudit.scanners.${category}`)
    : category
}
function formatCategories(categories: string[]): string {
  if (!categories.length) return '—'
  return categories.map(translateCategory).join(', ')
}
function translateEvidence(value: string): string {
  const byId = SCANNER_CATALOG.find((scanner) => scanner.id === value)
  if (byId) return t(`admin.promptAudit.scanners.${byId.id}`)
  const byLabel = SCANNER_CATALOG.find((scanner) => scanner.label === value)
  if (byLabel) return t(`admin.promptAudit.scanners.${byLabel.id}`)
  return value
}
function formatGuardReturn(event: PromptAuditEvent): string {
  const evidence: Record<string, string> = {}
  for (const [key, value] of Object.entries(event.scanner_evidence || {})) {
    evidence[key] = translateEvidence(value)
  }
  return JSON.stringify({
    decision: DECISIONS.has(event.decision) ? t(`admin.promptAudit.decisions.${event.decision}`) : event.decision,
    risk_level: RISK_LEVELS.has(event.risk_level) ? t(`admin.promptAudit.riskLevels.${event.risk_level}`) : event.risk_level,
    action: ACTIONS.has(event.action) ? t(`admin.promptAudit.actions.${event.action}`) : event.action,
    categories: event.categories.map(translateCategory),
    matched_scanners: event.matched_scanners.map(translateCategory),
    scanner_scores: event.scanner_scores,
    scanner_evidence: evidence,
    scanner_backend: event.scanner_backend,
    scanner_version: event.scanner_version,
    guard_endpoint_id: event.guard_endpoint_id,
    chunk_total: event.chunk_total,
    latency_ms: event.latency_ms,
  }, null, 2)
}
function issueTitle(issue: PromptIssueSummary): string {
  return translateCategory(issue.category || issue.scanner_id) || issue.title
}
function issueDescription(issue: PromptIssueSummary): string {
  const category = issue.category || issue.scanner_id
  const key = `admin.promptAudit.scannerDescriptions.${category}`
  const label = t(key)
  return label === key ? issue.description : label
}
/** What the rule looks for, unless its name already says it, and the words that set it off. */
function issueFacts(issue: PromptIssueSummary): Fact[] {
  const description = issueDescription(issue)
  return [
    ...(description && description !== issueTitle(issue) ? [{ label: t('admin.promptAudit.events.finding'), value: description }] : []),
    ...(issue.evidence ? [{ label: t('admin.promptAudit.events.evidence'), value: translateEvidence(issue.evidence), wide: true }] : []),
  ]
}
function issueSeverity(issue: PromptIssueSummary): string {
  return RISK_LEVELS.has(issue.severity) ? t(`admin.promptAudit.riskLevels.${issue.severity}`) : issue.severity_label || issue.severity
}
function issueAction(issue: PromptIssueSummary): string {
  return ACTIONS.has(issue.action) ? t(`admin.promptAudit.actions.${issue.action}`) : issue.action_label || issue.action
}
</script>

<style scoped>
.event-content { container-type: inline-size; scroll-padding-block: 8px; overflow-wrap: anywhere; }
.event-pair { min-height: 100%; }
/* What was said stands as it was said; it scrolls in its own room. */
/* Its first line stands on the line of the first fact beside it. */
:root body .event-text:not(#ag) { height: 100%; min-height: 240px; max-height: min(54vh, 32rem); margin: 0; padding: calc((var(--ag-row-list) - var(--ag-lead-reading)) / 2) var(--ag-pad-room) var(--ag-pad-room); overflow: auto; border: 0 !important; background: transparent !important; font-size: var(--ag-type-reading); line-height: var(--ag-lead-reading); white-space: pre-wrap; overflow-wrap: anywhere; }
.event-facts { margin: 0; padding: 0 var(--ag-pad-room) var(--ag-space-03); }
:root body .event-facts > div:not(#ag) { display: grid; grid-template-columns: minmax(0, max-content) minmax(0, 1fr); align-items: center; column-gap: var(--ag-space-05); min-height: var(--ag-row-list); }
:root body .event-facts > div + div:not(#ag) { border-top: 1px solid color-mix(in srgb, var(--ag-ink) var(--ag-rule-soft-share), transparent) !important; }
:root body .event-facts dt:not(#ag) { font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-2-share), transparent) !important; }
:root body .event-facts dd:not(#ag) { display: flex; align-items: center; justify-content: flex-end; gap: var(--ag-space-03); min-width: 0; margin: 0; font-weight: 600; text-align: right; }
.event-facts dd > span { min-width: 0; overflow-wrap: anywhere; }
.event-facts dd > button { flex: none; }
/* The copy mark ends on the wall of the values under it: its cell, not the mark, reaches past the wall. */
:root body .event-facts dd:has(> button):not(#ag) { margin-inline-end: calc(var(--ag-space-03) * -1); }
/* The verdict wears the mark and the ink it has in the list. */
:root body .event-verdict[data-tone='warn'] :deep(h4):not(#ag) { color: var(--ag-warn-ink) !important; }
:root body .event-verdict[data-tone='crit'] :deep(h4):not(#ag) { color: var(--ag-crit-ink) !important; }
.event-verdict[data-tone] :deep(h4)::before { content: '▲'; margin-inline-end: calc(var(--ag-space-03) * -1); }
:root body .event-severity[data-tone='crit']:not(#ag) { color: var(--ag-crit-ink) !important; }
:root body .event-severity[data-tone='warn']:not(#ag) { color: var(--ag-warn-ink) !important; }
.event-severity[data-tone]::before { content: '▲'; margin-inline-end: var(--ag-space-03); }
:root body .event-warning:not(#ag) { margin: 0; padding: var(--ag-space-04) var(--ag-pad-room); font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); text-align: center; text-wrap: balance; }
@media (max-width: 767px) { :root body .event-warning:not(#ag) { font-size: var(--ag-type-reading); line-height: var(--ag-lead-reading); } }
/* Balanced lines must not cut a Chinese word. */
@media (min-width: 768px) { :root:lang(zh) body .event-warning:not(#ag) { word-break: keep-all; overflow-wrap: anywhere; } }
</style>
