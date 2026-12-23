<template>
  <section aria-labelledby="prompt-pool-title" class="audit-pool border-b border-gray-200 py-6 dark:border-dark-700/60">
    <div class="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h2 id="prompt-pool-title" class="text-base font-semibold text-gray-950 dark:text-white">{{ t('admin.promptAudit.pool.title') }}</h2>
        <p class="mt-1 text-sm text-gray-500 dark:text-dark-300">{{ t('admin.promptAudit.pool.description') }}</p>
      </div>
      <button type="button" class="btn btn-primary btn-sm" data-test="add-endpoint" @click="openCreate">
        {{ t('admin.promptAudit.pool.add') }}
      </button>
    </div>

    <div v-if="endpoints.length === 0" class="mt-5 rounded-xl border border-dashed border-gray-300 px-5 py-10 text-center text-sm text-gray-500 dark:border-dark-600 dark:bg-dark-900/20 dark:text-dark-300">
      {{ t('admin.promptAudit.pool.empty') }}
    </div>
    <div v-else class="mt-5">
      <div class="node-heading text-xs font-semibold text-gray-500 dark:text-dark-400">
        <span>{{ t('admin.promptAudit.pool.node') }}</span>
        <span>{{ t('admin.promptAudit.pool.model') }}</span>
        <span>{{ t('admin.promptAudit.pool.limits') }}</span>
        <span>{{ t('admin.promptAudit.pool.credential') }}</span>
        <span class="text-right">{{ t('admin.promptAudit.common.actions') }}</span>
      </div>

      <div class="divide-y divide-gray-100 dark:divide-dark-800">
        <article
          v-for="endpoint in endpoints"
          :key="endpoint.id"
          :data-test="`endpoint-${endpoint.id}`"
          class="node-row py-4"
        >
          <div class="flex min-w-0 items-center gap-3">
            <Toggle
              :model-value="endpoint.enabled"
              @update:model-value="toggleEndpoint(endpoint.id)"
              :aria-label="t('admin.promptAudit.pool.toggleNode', { name: endpoint.name })"
              compact
            />
            <div class="min-w-0">
              <div class="flex min-w-0 items-center gap-2">
                <p class="font-semibold text-gray-950 dark:text-white">{{ endpoint.name }}</p>
                <span class="h-1.5 w-1.5 shrink-0 rounded-full" :class="endpoint.enabled ? 'bg-emerald-500' : 'bg-gray-300 dark:bg-dark-500'" aria-hidden="true" />
              </div>
              <p class="mt-0.5 font-mono text-xs text-gray-500 dark:text-dark-400" :title="endpoint.base_url">{{ endpoint.base_url }}</p>
            </div>
          </div>

          <div class="min-w-0">
            <p class="node-label mb-1 text-xs font-semibold text-gray-500 dark:text-dark-400">{{ t('admin.promptAudit.pool.model') }}</p>
            <p class="text-sm font-medium text-gray-700 dark:text-dark-200" :title="endpoint.model">{{ endpoint.model }}</p>
          </div>

          <div>
            <p class="node-label mb-1 text-xs font-semibold text-gray-500 dark:text-dark-400">{{ t('admin.promptAudit.pool.limits') }}</p>
            <div class="flex flex-wrap gap-x-3 gap-y-1 text-sm text-gray-600 dark:text-dark-300">
              <span class="tabular-nums">{{ endpoint.timeout_ms }} ms</span>
              <span class="tabular-nums">{{ t('admin.promptAudit.pool.characters', { count: endpoint.input_limit }) }}</span>
            </div>
          </div>

          <div class="min-w-0">
            <p class="node-label mb-1 text-xs font-semibold text-gray-500 dark:text-dark-400">{{ t('admin.promptAudit.pool.credential') }}</p>
            <div class="flex items-center gap-1.5 text-xs font-medium" :class="credentialInvalid(endpoint) ? 'text-red-600 dark:text-red-300' : hasCredential(endpoint) ? 'text-emerald-700 dark:text-emerald-300' : 'text-gray-500 dark:text-dark-400'">
              <span class="h-1.5 w-1.5 shrink-0 rounded-full" :class="credentialInvalid(endpoint) ? 'bg-red-500' : hasCredential(endpoint) ? 'bg-emerald-500' : 'bg-gray-300 dark:bg-dark-500'" aria-hidden="true" />
              {{ credentialInvalid(endpoint) ? t('admin.promptAudit.pool.invalid') : hasCredential(endpoint) ? t('admin.promptAudit.pool.configured') : t('admin.promptAudit.pool.missing') }}
            </div>
            <p v-if="probingIds.includes(endpoint.id)" class="mt-1.5 text-xs text-primary-600 dark:text-primary-300">
              {{ t('admin.promptAudit.pool.probeProgress') }}
            </p>
            <p v-if="probeResults[endpoint.id]" class="mt-1.5 text-xs leading-5" :class="probeResults[endpoint.id].ok ? 'text-emerald-600 dark:text-emerald-300' : 'text-red-600 dark:text-red-300'">
              {{ t('admin.promptAudit.pool.probeResult', { status: probeStatus(probeResults[endpoint.id].status), http: probeResults[endpoint.id].http_status || '—', latency: probeResults[endpoint.id].latency_ms }) }}
              · {{ probeResults[endpoint.id].message }}
            </p>
          </div>

          <div class="node-actions flex flex-wrap items-center justify-end gap-2">
            <button type="button" class="btn btn-secondary btn-sm" :disabled="probingIds.includes(endpoint.id)" @click="$emit('probe', endpoint)">
              {{ probingIds.includes(endpoint.id) ? t('admin.promptAudit.pool.probing') : t('admin.promptAudit.pool.probe') }}
            </button>
            <button type="button" class="btn btn-ghost btn-sm" @click="openEdit(endpoint)">{{ t('common.edit') }}</button>
            <button type="button" class="btn btn-ghost btn-sm text-red-600 hover:bg-red-50 dark:text-red-300 dark:hover:bg-red-950/30" @click="removeEndpoint(endpoint)">{{ t('common.delete') }}</button>
          </div>
        </article>
      </div>
    </div>

    <BaseDialog :show="Boolean(editing)" :title="editingIndex < 0 ? t('admin.promptAudit.pool.add') : t('admin.promptAudit.pool.edit')" width="wide" @close="closeEditor">
      <form v-if="editing" ref="editor" class="grid gap-4 sm:grid-cols-2" @submit.prevent="saveEditor">
        <label class="space-y-1 text-sm text-gray-700 dark:text-dark-200">
          <span>{{ t('admin.promptAudit.pool.name') }}</span>
          <input v-model="editing.name" class="input w-full" required pattern=".*\S.*" :aria-label="t('admin.promptAudit.pool.name')" />
        </label>
        <label class="space-y-1 text-sm text-gray-700 dark:text-dark-200">
          <span>{{ t('admin.promptAudit.pool.id') }}</span>
          <input v-model="editing.id" ref="nodeId" @input="nodeId?.setCustomValidity('')" class="input w-full" required pattern=".*\S.*" :disabled="editingIndex >= 0" :aria-label="t('admin.promptAudit.pool.id')" />
        </label>
        <label class="space-y-1 text-sm text-gray-700 dark:text-dark-200 sm:col-span-2">
          <span>{{ t('admin.promptAudit.pool.baseUrl') }}</span>
          <input v-model="editing.base_url" class="input w-full" required pattern=".*\S.*" inputmode="url" :aria-label="t('admin.promptAudit.pool.baseUrl')" />
        </label>
        <label class="space-y-1 text-sm text-gray-700 dark:text-dark-200 sm:col-span-2">
          <span>{{ t('admin.promptAudit.pool.apiKey') }}</span>
          <input v-model="editing.token" class="input w-full" type="password" autocomplete="new-password" :aria-describedby="keyHintId" :aria-label="t('admin.promptAudit.pool.apiKey')" />
          <span :id="keyHintId" class="block text-xs text-gray-500 dark:text-dark-400">
            <strong v-if="editing.has_token" class="block" :class="{ 'text-red-600 dark:text-red-300': editing.token_status === 'invalid' }">
              {{ editing.token_status === 'invalid' ? t('admin.promptAudit.pool.reenterSecret') : t('admin.promptAudit.pool.keepSecret') }}
            </strong>
            {{ t('admin.promptAudit.pool.secretHint') }}
          </span>
        </label>
        <label v-if="editing.has_token" class="flex items-center gap-2 text-sm text-red-600 dark:text-red-300 sm:col-span-2">
          <input v-model="editing.clear_token" type="checkbox" :aria-label="t('admin.promptAudit.pool.clearSecret')" />
          {{ t('admin.promptAudit.pool.clearSecret') }}
        </label>
        <label class="space-y-1 text-sm text-gray-700 dark:text-dark-200 sm:col-span-2">
          <span>{{ t('admin.promptAudit.pool.model') }}</span>
          <input v-model="editing.model" class="input w-full" :aria-label="t('admin.promptAudit.pool.model')" />
        </label>
        <label class="space-y-1 text-sm text-gray-700 dark:text-dark-200">
          <span>{{ t('admin.promptAudit.pool.timeout') }}</span>
          <input v-model.number="editing.timeout_ms" class="input w-full" type="number" min="100" max="30000" required :aria-label="t('admin.promptAudit.pool.timeout')" />
        </label>
        <label class="space-y-1 text-sm text-gray-700 dark:text-dark-200">
          <span>{{ t('admin.promptAudit.pool.inputLimit') }}</span>
          <input v-model.number="editing.input_limit" class="input w-full" type="number" min="128" max="100000" required :aria-label="t('admin.promptAudit.pool.inputLimit')" />
        </label>
      </form>
      <template #footer>
        <div class="flex justify-end gap-3">
          <button type="button" class="btn btn-secondary" @click="closeEditor">{{ t('common.cancel') }}</button>
          <button type="button" class="btn btn-primary" data-test="save-endpoint" @click="saveEditor">{{ t('common.save') }}</button>
        </div>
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
    title: t('common.delete'),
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
.audit-pool { container-type: inline-size; }
.node-heading, .node-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--ag-g-15);
  align-items: center;
  overflow-wrap: anywhere;
}
.node-heading { display: none; }
.node-row:focus-within, .node-row:hover { background-color: color-mix(in srgb, var(--ag-ink) 4%, transparent); }
.node-actions { border-top: 1px solid var(--ag-ink); padding-top: var(--ag-g-12); }
@container (max-width: 21rem) {
  .node-actions { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .node-actions > :first-child { grid-column: 1 / -1; }
}
@container (min-width: 35rem) {
  .node-row { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .node-actions { grid-column: 1 / -1; }
}
@container (min-width: 75rem) {
  .node-heading, .node-row {
    display: grid;
    grid-template-columns: minmax(0, 1.45fr) minmax(0, 1fr) minmax(0, .85fr) minmax(0, 1.1fr) 18rem;
  }
  .node-heading { padding-block-end: var(--ag-g-9); border-bottom: 1px solid var(--ag-ink); }
  .node-label { display: none; }
  .node-actions { grid-column: auto; border: none; padding: 0; }
}
</style>
