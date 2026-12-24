<template>
  <!-- What every workspace offers and starts with (owner, 24 December 2026: "real-system linked change of models and default
       models for all clawhub users"). One default, one switch per model, one Save. New models join by themselves. -->
  <p v-if="error" class="fleet-models-error" role="alert">{{ error }}</p>
  <div v-if="!saved && !error" class="ag-room-state">{{ t('common.loading') }}</div>
  <template v-if="saved">
    <SetSection :title="t('fleet.defaultModel')" :level="2">
      <!-- Alone it takes the room; beside it stands the act that brings the others to it, only while there are others. -->
      <Select :class="{ 'ag-span-all': !apart }" :model-value="draft.defaultModel" :options="defaultOptions(draft, offered)" :disabled="saving" :aria-label="t('fleet.defaultAll')" data-testid="fleet-default" @update:model-value="(value: unknown) => draft.defaultModel = String(value)" />
      <button v-if="apart" type="button" class="btn btn-secondary" :disabled="saving || dirty" data-testid="fleet-default-all" @click="alignAll">{{ t('fleet.alignAll') }}</button>
    </SetSection>
    <SetSection :title="t('fleet.offered')" :level="2">
      <p v-if="saved.source !== 'catalogue'" class="ag-span-all" data-testid="fleet-models-source">{{ t(saved.source === 'group' ? 'fleet.fromGroup' : 'fleet.fallback', { group: saved.group }) }}</p>
      <ModelSwitches class="ag-span-all" :models="offered" :on="draft.models" :default-model="draft.defaultModel" :disabled="saving" @toggle="model => toggleModel(draft, offered, model)" />
      <template #foot>
        <button type="button" class="btn btn-secondary" :disabled="saving || !dirty" data-testid="fleet-models-discard" @click="reset">{{ t('fleet.discard') }}</button>
        <button type="button" class="btn btn-primary" :disabled="saving || !dirty" data-testid="fleet-models-save" @click="save">{{ saving ? t('fleet.applying') : t('common.save') }}</button>
      </template>
    </SetSection>
  </template>
  <DefaultScopeDialog v-if="asking" :model="draft.defaultModel" :total="serving.length" :apart="apart" :unread="unread" @answer="answer" />
  <ActionDialog v-if="pendingAction" :request="pendingAction" />
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { getAdminOpenClawModels, setAdminOpenClawModels, type OpenClawAdminInstance, type OpenClawDefaultScope, type OpenClawFleetModels } from '@/api/openclaw'
import ActionDialog from '@/components/common/ActionDialog.vue'
import Select from '@/components/common/Select.vue'
import SetSection from '@/components/common/SetSection.vue'
import { useActionDialog } from '@/composables/useActionDialog'
import DefaultScopeDialog from './DefaultScopeDialog.vue'
import ModelSwitches from './ModelSwitches.vue'
import { defaultOptions, sameModels, toggleModel, type ModelDraft } from './modelDraft'

const props = defineProps<{ workspaces: OpenClawAdminInstance[] }>()
const emit = defineEmits<{ saved: [] }>()
const { t } = useI18n()
const { pendingAction, confirmAction } = useActionDialog()

const saved = ref<OpenClawFleetModels | null>(null)
const draft = reactive<ModelDraft>({ models: new Set(), defaultModel: '' })
const saving = ref(false)
const asking = ref(false)
const error = ref('')

const offered = computed(() => saved.value?.models.map(model => model.id) ?? [])
const dirty = computed(() => !!saved.value && (draft.defaultModel !== saved.value.default_model || !sameModels(draft, saved.value.models.filter(model => model.on).map(model => model.id))))
// A workspace queued for deletion is not changed any more.
const serving = computed(() => props.workspaces.filter(item => !item.deletion_scheduled_at))
/** The workspaces that chose another default. One that was not read is no such choice: it follows if it still can. */
const apart = computed(() => serving.value.filter(item => item.default_model && item.default_model !== saved.value?.default_model).length)
const unread = computed(() => serving.value.filter(item => !item.default_model).length)

function reset() {
  draft.models = new Set(saved.value?.models.filter(model => model.on).map(model => model.id))
  draft.defaultModel = saved.value?.default_model ?? ''
}
async function load() {
  try {
    saved.value = await getAdminOpenClawModels()
    reset()
  } catch (err: any) { error.value = err?.message || t('fleet.loadError') }
}
async function send(scope: OpenClawDefaultScope) {
  saving.value = true
  error.value = ''
  try {
    saved.value = await setAdminOpenClawModels(offered.value.filter(model => draft.models.has(model)), draft.defaultModel, scope)
    reset()
    emit('saved')
  } catch (err: any) { error.value = err?.message || t('fleet.applyError') } finally { saving.value = false }
}
// The question is asked only when its answer matters: a new default, and somebody who chose another one.
async function save() {
  if (draft.defaultModel !== saved.value?.default_model && apart.value) asking.value = true
  else await send('followers')
}
async function answer(scope: OpenClawDefaultScope | null) {
  asking.value = false
  if (scope) await send(scope)
}
async function alignAll() {
  const count = apart.value
  if (await confirmAction({ title: t('fleet.alignAll'), subject: draft.defaultModel, message: t('fleet.alignQuestion', { count }, count), confirmText: t('fleet.alignNow', { count: serving.value.length }) })) await send('all')
}
onMounted(load)
</script>

<style scoped>
.ag-span-all { grid-column: 1 / -1; }
:root body .fleet-models-error:not(#ag) { margin: 0; padding: 12px calc(var(--ag-u) * 1.5); text-align: center; color: var(--ag-crit-ink) !important; }
</style>
