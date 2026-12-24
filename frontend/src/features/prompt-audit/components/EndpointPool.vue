<template>
  <!-- The nodes in the order they are tried. One node, one part: its switch, its name and its key's state across the top,
       what it is as facts, what can be done as its floor. -->
  <section class="ag-sections" :aria-label="t('admin.promptAudit.pool.title')">
    <div class="ag-section">
      <TitleCard :level="2" plain :title="t('admin.promptAudit.pool.order')">
        <template #right>
          <button type="button" class="btn btn-secondary" data-test="add-endpoint" @click="openCreate">
            <Icon name="plus" size="sm" aria-hidden="true" />
            {{ t('admin.promptAudit.pool.add') }}
          </button>
        </template>
      </TitleCard>
    </div>
    <EmptyState v-if="endpoints.length === 0" compact :title="t('admin.promptAudit.pool.empty')" />

    <article v-for="endpoint in endpoints" :key="endpoint.id" class="ag-section" :data-test="`endpoint-${endpoint.id}`">
      <TitleCard :title="endpoint.name">
        <template #left>
          <Toggle
            :model-value="endpoint.enabled"
            :aria-label="t('admin.promptAudit.pool.toggleNode', { name: endpoint.name })"
            compact
            @update:model-value="toggleEndpoint(endpoint.id)"
          />
        </template>
        <template #right><span class="badge" :class="credentialInvalid(endpoint) ? 'badge-danger' : hasCredential(endpoint) ? 'badge-success' : 'badge-gray'">{{ credentialInvalid(endpoint) ? t('admin.promptAudit.pool.invalid') : hasCredential(endpoint) ? t('admin.promptAudit.pool.configured') : t('admin.promptAudit.pool.missing') }}</span></template>
      </TitleCard>
      <FactList
        :facts="[
          { label: t('admin.promptAudit.pool.baseUrl'), value: endpoint.base_url },
          { label: t('admin.promptAudit.pool.model'), value: endpoint.model },
          { label: t('admin.promptAudit.pool.timeout'), value: endpoint.timeout_ms.toLocaleString() },
          { label: t('admin.promptAudit.pool.inputLimit'), value: endpoint.input_limit.toLocaleString() },
        ]"
      />
      <p v-if="probingIds.includes(endpoint.id)" class="pool-line" role="status">{{ t('admin.promptAudit.pool.probeProgress') }}</p>
      <p v-else-if="probeResults[endpoint.id]" class="pool-line" role="status" :data-tone="probeResults[endpoint.id].ok ? undefined : 'crit'">
        {{ t('admin.promptAudit.pool.probeResult', { status: probeStatus(probeResults[endpoint.id].status), http: probeResults[endpoint.id].http_status || '—', latency: probeResults[endpoint.id].latency_ms }) }}<template v-if="!probeResults[endpoint.id].ok"> · {{ probeResults[endpoint.id].message }}</template>
      </p>
      <div class="ag-floor">
        <button type="button" class="btn btn-secondary pool-delete" @click="removeEndpoint(endpoint)">{{ t('common.delete') }}</button>
        <button type="button" class="btn btn-secondary" @click="openEdit(endpoint)">{{ t('common.edit') }}</button>
        <button type="button" class="btn btn-secondary" :disabled="probingIds.includes(endpoint.id)" @click="$emit('probe', endpoint)">
          {{ probingIds.includes(endpoint.id) ? t('admin.promptAudit.pool.probing') : t('admin.promptAudit.pool.probe') }}
        </button>
      </div>
    </article>

    <BaseDialog :show="Boolean(editing)" :title="editingIndex < 0 ? t('admin.promptAudit.pool.add') : t('admin.promptAudit.pool.edit')" width="wide" @close="closeEditor">
      <form v-if="editing" ref="editor" class="ag-form" @submit.prevent="saveEditor">
        <div>
          <label class="input-label" :for="`${keyHintId}-name`">{{ t('admin.promptAudit.pool.name') }}</label>
          <input :id="`${keyHintId}-name`" v-model="editing.name" class="input" required pattern=".*\S.*" :aria-label="t('admin.promptAudit.pool.name')" />
        </div>
        <div>
          <label class="input-label" :for="`${keyHintId}-id`">{{ t('admin.promptAudit.pool.id') }}</label>
          <input :id="`${keyHintId}-id`" v-model="editing.id" ref="nodeId" @input="nodeId?.setCustomValidity('')" class="input" required pattern=".*\S.*" :disabled="editingIndex >= 0" :aria-label="t('admin.promptAudit.pool.id')" />
        </div>
        <div>
          <label class="input-label" :for="`${keyHintId}-url`">{{ t('admin.promptAudit.pool.baseUrl') }}</label>
          <input :id="`${keyHintId}-url`" v-model="editing.base_url" class="input" required pattern=".*\S.*" inputmode="url" :aria-label="t('admin.promptAudit.pool.baseUrl')" />
        </div>
        <div>
          <label class="input-label" :for="`${keyHintId}-model`">{{ t('admin.promptAudit.pool.model') }}</label>
          <input :id="`${keyHintId}-model`" v-model="editing.model" class="input" :aria-label="t('admin.promptAudit.pool.model')" />
        </div>
        <div>
          <label class="input-label" :for="`${keyHintId}-timeout`">{{ t('admin.promptAudit.pool.timeout') }}</label>
          <input :id="`${keyHintId}-timeout`" v-model.number="editing.timeout_ms" class="input" type="number" min="100" max="30000" required :aria-label="t('admin.promptAudit.pool.timeout')" />
        </div>
        <div>
          <label class="input-label" :for="`${keyHintId}-limit`">{{ t('admin.promptAudit.pool.inputLimit') }}</label>
          <input :id="`${keyHintId}-limit`" v-model.number="editing.input_limit" class="input" type="number" min="128" max="100000" required :aria-label="t('admin.promptAudit.pool.inputLimit')" />
        </div>
        <div :class="{ 'ag-wide': !editing.has_token }">
          <label class="input-label" :for="`${keyHintId}-key`">{{ t('admin.promptAudit.pool.apiKey') }}</label>
          <input :id="`${keyHintId}-key`" v-model="editing.token" class="input" type="password" autocomplete="new-password" :placeholder="editing.has_token && editing.token_status !== 'invalid' ? t('admin.promptAudit.pool.keepSecret') : undefined" :aria-describedby="keyHintId" :aria-label="t('admin.promptAudit.pool.apiKey')" />
          <p v-if="editing.has_token && editing.token_status === 'invalid'" :id="keyHintId" class="input-hint text-red-600" data-keep>{{ t('admin.promptAudit.pool.reenterSecret') }}</p>
          <p v-else :id="keyHintId" class="input-hint">{{ [editing.has_token ? t('admin.promptAudit.pool.keepSecret') : '', t('admin.promptAudit.pool.secretHint')].filter(Boolean).join(' ') }}</p>
        </div>
        <label v-if="editing.has_token" class="ag-setting pool-clear">
          <span class="ag-setting-name">{{ t('admin.promptAudit.pool.clearSecret') }}</span>
          <span class="ag-setting-control"><input v-model="editing.clear_token" type="checkbox" :aria-label="t('admin.promptAudit.pool.clearSecret')" /></span>
        </label>
      </form>
      <template #footer>
        <button type="button" class="btn btn-secondary" @click="closeEditor">{{ t('common.cancel') }}</button>
        <button type="button" class="btn btn-primary" data-test="save-endpoint" @click="saveEditor">{{ t('common.save') }}</button>
      </template>
    </BaseDialog>
    <ActionDialog v-if="pendingAction" :request="pendingAction" />
  </section>
</template>

<script setup lang="ts">
import ActionDialog from '@/components/common/ActionDialog.vue'
import { useActionDialog } from '@/composables/useActionDialog'
import Toggle from '@/components/common/Toggle.vue'
import { ref, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import BaseDialog from '@/components/common/BaseDialog.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import TitleCard from '@/components/common/TitleCard.vue'
import FactList from '@/components/common/FactList.vue'
import Icon from '@/components/icons/Icon.vue'
import type { PromptAuditEndpointDraft, PromptProbeResult } from '../types'
import { cloneData, createDefaultEndpoint } from '../viewModel'

const props = defineProps<{
  endpoints: PromptAuditEndpointDraft[]
  probeResults: Record<string, PromptProbeResult>
  probingIds: string[]
}>()
const emit = defineEmits<{
  (event: 'update:endpoints', value: PromptAuditEndpointDraft[]): void
  (event: 'probe', endpoint: PromptAuditEndpointDraft): void
}>()
const { t } = useI18n()
const { pendingAction, confirmAction } = useActionDialog()
const editing = ref<PromptAuditEndpointDraft | null>(null)
const editingIndex = ref(-1)
const editor = ref<HTMLFormElement>()
const nodeId = ref<HTMLInputElement>()
const keyHintId = useId()

function probeStatus(status: string) {
  if (status === 'healthy') return t('admin.promptAudit.status.healthy')
  if (status === 'failed') return t('admin.promptAudit.status.failed')
  return status
}

function openCreate() {
  editingIndex.value = -1
  editing.value = createDefaultEndpoint(props.endpoints.length + 1)
}
function openEdit(endpoint: PromptAuditEndpointDraft) {
  editingIndex.value = props.endpoints.findIndex((item) => item.id === endpoint.id)
  editing.value = cloneData(endpoint)
}
function closeEditor() {
  editing.value = null
  editingIndex.value = -1
}
function saveEditor() {
  if (!editing.value) return
  const id = editing.value.id.trim()
  const duplicate = props.endpoints.some((item, index) => index !== editingIndex.value && item.id.trim() === id)
  nodeId.value?.setCustomValidity(duplicate ? t('admin.promptAudit.pool.duplicateId') : '')
  if (!editor.value?.reportValidity() || duplicate) return
  const next = props.endpoints.map((item) => cloneData(item))
  const value = cloneData(editing.value)
  if (value.token.trim()) value.clear_token = false
  if (editingIndex.value < 0) next.push(value)
  else next.splice(editingIndex.value, 1, value)
  emit('update:endpoints', next)
  closeEditor()
}
function toggleEndpoint(id: string) {
  emit('update:endpoints', props.endpoints.map((item) => item.id === id ? { ...item, enabled: !item.enabled } : cloneData(item)))
}
async function removeEndpoint(endpoint: PromptAuditEndpointDraft) {
  if (!await confirmAction({
    title: t('admin.promptAudit.pool.deleteTitle'),
    message: t('admin.promptAudit.pool.deleteConfirm', { name: endpoint.name }),
    confirmText: t('common.delete'),
    danger: true
  })) return
  emit('update:endpoints', props.endpoints.filter((item) => item.id !== endpoint.id).map((item) => cloneData(item)))
}
function hasCredential(endpoint: PromptAuditEndpointDraft): boolean {
  return Boolean(endpoint.token.trim() || (endpoint.has_token && !endpoint.clear_token))
}
function credentialInvalid(endpoint: PromptAuditEndpointDraft): boolean {
  return endpoint.token_status === 'invalid' && !endpoint.token.trim() && !endpoint.clear_token
}
</script>

<style scoped>
:root body .pool-line:not(#ag) { margin: 0; padding: 0 var(--ag-pad-room); font-size: var(--ag-type-reading); line-height: var(--ag-lead-reading); text-align: center; text-wrap: balance; overflow-wrap: anywhere; }
@media (min-width: 768px) { :root:lang(zh) body .pool-line:not(#ag) { word-break: keep-all; } }
:root body .pool-line[data-tone='crit']:not(#ag) { color: var(--ag-crit-ink) !important; }
:root body .pool-delete:not(#ag) { color: var(--ag-crit-ink) !important; }
/* The box to clear the saved key stands on the line of the key's own field. */
.pool-clear { align-self: start; cursor: pointer; }
@media (min-width: 768px) { .pool-clear { margin-top: var(--ag-space-07); } }
</style>
