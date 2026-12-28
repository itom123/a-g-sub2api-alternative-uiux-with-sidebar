<template>
  <BaseDialog :show="!!apiKey" :title="t('keys.workBuddySetup.title')" width="wide" @close="$emit('close')">
    <!-- Four numbered steps in the order WorkBuddy asks for them. The connection is a form of the same shape as a title
         card: the field's name at the left wall, its value on the axis, copy at the right wall. -->
    <div class="ag-sections">
      <SetSection class="wb-open" :title="`1 · ${t('keys.workBuddySetup.stepOpen')}`" />

      <SetSection :title="`2 · ${t('keys.workBuddySetup.stepConnect')}`" bare>
        <template #left><SetupRouteSelect v-model="chosenRoute" :routes="routes ?? []" /></template>
        <template #right><span class="ag-title-word">{{ t('keys.group') }} · {{ apiKey?.group?.name || '—' }}</span></template>
        <p v-if="!effectiveBaseUrl" class="wb-note wb-caution" role="alert">{{ t('keys.workBuddySetup.invalidRoute') }}</p>
        <div v-else-if="unavailable" class="wb-note wb-caution" role="alert">{{ t('keys.workBuddySetup.keyUnavailable') }}</div>
        <div v-else class="ag-sections">
          <div v-for="field in connectionFields" :key="field.label" class="ag-title-card">
            <div class="ag-title-side"><component :is="field.key === 'model' ? 'label' : 'span'" class="ag-title-word" :for="field.key === 'model' ? modelId : undefined">{{ field.label }}</component></div>
            <template v-if="field.key === 'model'">
              <NativeSelect v-if="models.length" :id="modelId" v-model="model" fill>
                <option v-for="id in models" :key="id" :value="id">{{ id }}</option>
              </NativeSelect>
              <input v-else :id="modelId" v-model="model" class="wb-value wb-room" :disabled="loading" :placeholder="loading ? t('common.loading') : ''" />
            </template>
            <code v-else class="wb-value wb-room"><span><AddressText :value="field.display" /></span></code>
            <div class="ag-title-side">
              <button type="button" class="btn btn-secondary" :disabled="!field.value" :aria-label="`${t('keys.workBuddySetup.copy')} ${field.label}`" @click="copyToClipboard(field.value)">{{ t('keys.workBuddySetup.copy') }}</button>
            </div>
          </div>
          <div class="wb-note">
            <p>{{ t('keys.workBuddySetup.exactId') }}</p>
            <p v-if="discoveryFallback" role="status" class="wb-caution">{{ t('keys.workBuddySetup.catalogFallback') }}</p>
            <p v-if="discoveryError" role="alert" class="wb-caution">{{ t('keys.workBuddySetup.discoveryError') }}</p>
          </div>
        </div>
      </SetSection>

      <SetSection v-if="effectiveBaseUrl && !unavailable" :title="`3 · ${t('keys.workBuddySetup.advanced')}`" bare>
        <!-- Which model these settings are for: a typed ID too is named here -->
        <template #left><span class="ag-title-word">{{ model || '—' }}</span></template>
        <template #right><span class="ag-title-word" :title="t('keys.workBuddySetup.catalogHint')">{{ t('keys.workBuddySetup.unknownNote') }}</span></template>
        <div class="ag-sections">
          <!-- The group's own limits on reasoning, only when it has any -->
          <div v-if="apiKey?.group?.max_reasoning_effort || capabilities.changes.length" class="wb-note">
            <p v-if="apiKey?.group?.max_reasoning_effort">
              <strong>{{ t('keys.workBuddySetup.groupCeiling', { limit: effortLabels[apiKey.group.max_reasoning_effort] || apiKey.group.max_reasoning_effort }) }}</strong>
              {{ t(apiKey.group.max_reasoning_effort_over_limit === 'deny' ? 'keys.workBuddySetup.ceilingDeny' : 'keys.workBuddySetup.ceilingDowngrade') }}
            </p>
            <ul v-if="capabilities.changes.length">
              <li v-for="change in capabilities.changes" :key="change.from">{{ effortLabels[change.from] || change.from }} → {{ change.to === 'deny' ? t('keys.workBuddySetup.denied') : effortLabels[change.to] || change.to }}</li>
            </ul>
          </div>
          <dl class="ag-rooms wb-settings" data-stack>
            <div v-for="setting in settings" :key="setting.label">
              <dt>{{ setting.label }}</dt>
              <dd>{{ setting.value }}</dd>
            </div>
          </dl>
        </div>
      </SetSection>

      <SetSection v-if="effectiveBaseUrl && !unavailable" :title="`4 · ${t('keys.workBuddySetup.stepFinish')}`" />
    </div>
  </BaseDialog>
</template>

<script setup lang="ts">
import SetupRouteSelect, { type SetupRoute } from './SetupRouteSelect.vue'
import { computed, ref, useId, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import BaseDialog from '@/components/common/BaseDialog.vue'
import SetSection from '@/components/common/SetSection.vue'
import AddressText from './AddressText.vue'
import NativeSelect from './NativeSelect.vue'
import { useClipboard } from '@/composables/useClipboard'
import { buildCodexModelCatalogUrl, fetchCodexModelsManifest } from '@/api/codex'
import { getWorkBuddyCapabilities, parseWorkBuddyModelIds, workBuddyEndpoint, workBuddyEffortLabels, type WorkBuddyModelMetadata } from '@/utils/workbuddySetup'
import { getModelPlaza } from '@/api/modelPlaza'
import { normalizeCcSwitchRoute } from '@/utils/ccswitchImport'
import { usableSetupKey } from '@/utils/setupModels'
import { maskApiKey } from '@/utils/maskApiKey'
import type { ApiKey } from '@/types'

const props = defineProps<{ apiKey: ApiKey | null; baseUrl: string; routes?: SetupRoute[] }>()
// The route this set-up writes (SetupRouteSelect); empty keeps the page's default address and its own fallback.
const chosenRoute = ref('')
const effectiveBaseUrl = computed(() => {
  const base = chosenRoute.value || props.baseUrl
  return base === window.location.origin ? base : normalizeCcSwitchRoute(base)
})
const endpoint = computed(() => effectiveBaseUrl.value ? workBuddyEndpoint(effectiveBaseUrl.value) : '')
watch(() => props.apiKey, () => { chosenRoute.value = '' })
defineEmits<{ close: [] }>()
const { t } = useI18n()
const { copyToClipboard } = useClipboard()
const modelId = useId()
const model = ref('')
const models = ref<string[]>([])
const metadata = ref<WorkBuddyModelMetadata[]>([])
const loading = ref(false)
const unavailable = ref(false)
const discoveryError = ref(false)
const discoveryFallback = ref(false)
const capabilities = computed(() => getWorkBuddyCapabilities(metadata.value.find(entry => entry?.slug === model.value), props.apiKey?.group, model.value))
const connectionFields = computed(() => [
  { key: 'url', label: t('keys.workBuddySetup.url'), value: endpoint.value, display: endpoint.value || '—' },
  { key: 'model', label: t('keys.workBuddySetup.model'), value: model.value, display: model.value },
  { key: 'key', label: t('keys.apiKey'), value: props.apiKey?.key || '', display: maskApiKey(props.apiKey?.key || '') }
])
const effortLabels = workBuddyEffortLabels
const status = (value: boolean | undefined) => t(`keys.workBuddySetup.${typeof value !== 'boolean' ? 'unknown' : value ? 'on' : 'off'}`)
const settings = computed(() => {
  const cap = capabilities.value
  return [
    { label: t('keys.workBuddySetup.toolCalling'), value: status(cap.toolCalling) },
    { label: t('keys.workBuddySetup.imageInput'), value: status(cap.imageInput) },
    { label: t('keys.workBuddySetup.reasoning'), value: status(cap.reasoning) },
    { label: t('keys.workBuddySetup.reasoningOnly'), value: status(cap.reasoningOnly) },
    { label: t('keys.workBuddySetup.allowDisablingReasoning'), value: status(cap.allowDisablingReasoning) },
    { label: t('keys.workBuddySetup.customProtocol'), value: t('keys.workBuddySetup.standardProtocol') },
    { label: t('keys.workBuddySetup.defaultEffort'), value: cap.defaultEffort ? effortLabels[cap.defaultEffort] : t(cap.nativeEfforts.length && !cap.efforts.length ? 'keys.workBuddySetup.noRecommendedEfforts' : 'keys.workBuddySetup.auto') },
    { label: t('keys.workBuddySetup.supportedEfforts'), value: cap.efforts.length ? cap.efforts.map(effort => effortLabels[effort]).join(', ') : t(cap.nativeEfforts.length ? 'keys.workBuddySetup.noRecommendedEfforts' : 'keys.workBuddySetup.unknown') },
    { label: t('keys.workBuddySetup.input'), value: t('keys.workBuddySetup.providerDefault') },
    { label: t('keys.workBuddySetup.output'), value: t('keys.workBuddySetup.providerDefault') }
  ]
})
watch([() => props.apiKey, effectiveBaseUrl], async ([key, gatewayBase], _previous, onCleanup) => {
  model.value = ''
  models.value = []
  metadata.value = []
  discoveryError.value = false
  discoveryFallback.value = false
  unavailable.value = !!key && !usableSetupKey(key)
  loading.value = !!key && !!gatewayBase && !unavailable.value
  if (!key || !gatewayBase || unavailable.value) return
  let active = true
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 15000)
  const discoveryController = new AbortController()
  const discoveryTimeout = setTimeout(() => discoveryController.abort(), 8000)
  controller.signal.addEventListener('abort', () => discoveryController.abort(), { once: true })
  onCleanup(() => { active = false; clearTimeout(timeout); clearTimeout(discoveryTimeout); controller.abort() })
  // The displayed endpoint, model IDs and capability metadata share one route.
  const catalog = fetchCodexModelsManifest(gatewayBase, key.key, controller.signal)
    .then(result => JSON.parse(result.content).models as WorkBuddyModelMetadata[]).catch(() => [])
  try {
    let ids: string[] = []
    try {
      const response = await fetch(buildCodexModelCatalogUrl(gatewayBase), {
        headers: { Authorization: `Bearer ${key.key}` }, cache: 'no-store', credentials: 'omit',
        redirect: 'error', signal: discoveryController.signal
      })
      if (response.status === 401 || response.status === 403) {
        if (active) unavailable.value = true
        controller.abort()
        return
      }
      if (!response.ok) throw new Error('Model discovery failed')
      ids = parseWorkBuddyModelIds(await response.json())
      if (!ids.length) throw new Error('Empty model list')
    } catch {
      if (!active || controller.signal.aborted) return
      clearTimeout(discoveryTimeout)
      const plaza = await getModelPlaza({ signal: controller.signal })
      const group = plaza.groups.find(group => group.id === (key.group_id ?? key.group?.id))
      ids = parseWorkBuddyModelIds({ data: group?.models.map(entry => ({ id: entry.name })) })
      if (active) discoveryFallback.value = ids.length > 0
    }
    if (!active) return
    models.value = ids
    model.value = ids[0] || ''
    discoveryError.value = !ids.length
    const entries = await catalog
    if (active) metadata.value = entries
  } catch {
    if (active) discoveryError.value = true
  } finally {
    clearTimeout(timeout)
    clearTimeout(discoveryTimeout)
    if (active) { loading.value = false; if (!models.value.length) discoveryError.value = true }
  }
}, { immediate: true })
</script>

<style scoped>
/* A model's name or a group's is one word of any length. */
.ag-title-side > .ag-title-word { min-width: 0; line-height: var(--ag-lead-caption); overflow-wrap: anywhere; }
/* The value stands on the axis of its room; the room is the field. */
:root body .wb-value:not(#ag) { display: flex; align-items: center; justify-content: center; width: 100%; min-height: var(--ag-band); padding: var(--ag-space-03) var(--ag-space-04); border: 0 !important; background: var(--ag-paper) !important; font-size: var(--ag-type-body); line-height: var(--ag-lead-body); text-align: center; text-align-last: center; overflow-wrap: anywhere; font-variant-ligatures: none; }
:root body .wb-value:focus-visible:not(#ag) { outline: var(--ag-focus) solid var(--ag-ink) !important; outline-offset: -5px; }
.wb-note { display: grid; gap: var(--ag-space-02); padding: var(--ag-space-05) var(--ag-space-06); background: var(--ag-paper); text-align: center; text-wrap: balance; }
:root body .wb-note > *:not(#ag) { margin: 0; font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); }
.wb-note > ul { display: flex; flex-wrap: wrap; justify-content: center; gap: 0 var(--ag-space-06); padding: 0; list-style: none; }
:root body .wb-caution:not(#ag) { color: var(--ag-warn-ink) !important; }
.wb-caution::before { content: '▲ '; }
.wb-settings { margin: 0; }
.wb-settings :is(dt, dd), .wb-room { min-width: 0; overflow-wrap: anywhere; }
.wb-settings > div { display: flex; align-items: center; justify-content: space-between; gap: var(--ag-space-04); min-height: var(--ag-band); padding: var(--ag-space-03) var(--ag-space-06); }
/* Read like every list of facts (FactList.vue): the name in a caption, the value in body type. */
:root body .wb-settings dt:not(#ag) { font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); color: color-mix(in srgb, currentColor var(--ag-ink-2-share), transparent) !important; }
:root body .wb-settings dd:not(#ag) { margin: 0; font-size: var(--ag-type-body); font-weight: 600; line-height: var(--ag-lead-body); text-align: right; }
@media (max-width: 767px) {
  /* The name and its copy share a line, the value takes the next. */
  .ag-title-card > .wb-room, .ag-title-card > .native-select { grid-row: 2; grid-column: 1 / -1; }
  .wb-settings > div { padding-inline: var(--ag-space-05); }
  .wb-note { padding-inline: var(--ag-space-05); }
  /* On a phone a sentence is read, not a caption (owner, 10 December 2026). */
  :root body .wb-note > *:not(#ag), :root body .wb-note li:not(#ag) { font-size: var(--ag-type-body); line-height: var(--ag-lead-body); }
}
/* Chinese lines break after a mark, never inside a word. */
:root:lang(zh) body .wb-note > p:not(#ag), :root:lang(zh) body .wb-open :deep(h3):not(#ag) { word-break: keep-all; overflow-wrap: anywhere; }
</style>
