<template>
  <BaseDialog :show="true" :title="tr('title')" width="wide" :show-close-button="!saving" :close-on-escape="!saving" @close="!saving && emit('close')">
    <div class="ag-sections" data-testid="desktop-policy" :aria-busy="loading || saving">
      <div v-if="loading" role="status" class="ag-room-state">{{ tr('waiting') }}</div>
      <EmptyState v-else-if="!policy" :title="tr('loadFailed')">
        <template #action><button type="button" class="btn btn-secondary" data-testid="reload" @click="load">{{ t('accountInsights.common.retry') }}</button></template>
      </EmptyState>
      <template v-else>
        <SetSection :title="user.email" :level="4">
          <SettingRow class="ag-wide" :label="tr('managed')" :hint="tr(managed ? 'managedHelp' : 'personalHelp')">
            <Toggle :model-value="managed" compact :disabled="locked" :aria-label="tr('managed')" data-testid="managed" @update:model-value="managed = $event; resetMessage()" />
          </SettingRow>
        </SetSection>
        <EmptyState v-if="!device" :title="tr('empty')" :description="tr('emptyHint')" />
        <template v-else>
          <SetSection v-if="policy.devices.length === 1" :title="device.note || tr('unnamed')" :level="4" />
          <div v-else class="ag-form">
            <Select
              class="ag-wide"
              :model-value="device.device_id"
              :options="policy.devices.map(d => ({ value: d.device_id, label: `${d.note || tr('unnamed')} · ${d.device_id.slice(-8)}` }))"
              :aria-label="tr('pick')"
              :disabled="locked || edited"
              data-testid="device"
              @update:model-value="selectDevice(String($event))"
            />
          </div>
          <dl class="ag-rooms ag-figures ag-device-facts" data-stack>
            <div><dt>{{ tr('id') }}</dt><dd class="select-all">{{ device.device_id }}</dd></div>
            <div><dt>{{ tr('last') }}</dt><dd>{{ formatDateTimeToMinute(device.last_login) }}</dd></div>
          </dl>
        </template>
        <template v-if="device && managed">
          <SetSection v-if="groups.length" :title="tr('keys')" :level="4">
            <div v-for="(group, index) in groups" :key="group.id" :class="{ 'ag-wide': index === groups.length - 1 && index % 2 === 0 }">
              <label :for="`${fieldId}-group-${group.id}`" class="input-label">{{ group.name }}</label>
              <Select
                :id="`${fieldId}-group-${group.id}`"
                v-model="choices[group.id]"
                :options="[{ value: 0, label: tr('none') }, ...group.options.map(key => ({ value: key.id, label: `${key.name} · #${key.id}` }))]"
                :disabled="locked"
                :data-group="group.id"
                @change="resetMessage"
              />
            </div>
          </SetSection>
          <EmptyState v-else :title="tr('noKeys')" :description="tr('noKeysHint')" />
          <details class="ag-device-rule">
            <summary>{{ tr('rule') }}</summary>
            <p>{{ t('harness.assignmentHold') }}</p>
          </details>
        </template>
        <p v-if="managed && unavailable.length" role="alert" class="ag-device-note"><span class="badge badge-warning">{{ t('admin.users.desktop.stale', { count: unavailable.length }, unavailable.length) }}<span v-for="id in unavailable" :key="id" class="ag-device-key">#{{ id }}</span></span></p>
        <p v-if="selected.length > 64" role="alert" class="ag-device-note"><span class="badge badge-warning">{{ tr('limited') }}</span></p>
        <p v-else-if="edited && policy.devices.length > 1 && !reviewing" class="ag-device-note">{{ tr('dirty') }}</p>
      </template>
      <p v-if="policy && failure" class="ag-device-note" role="alert"><span class="badge badge-danger">{{ tr(failure) }}</span></p>
      <p v-if="saved" class="ag-device-note" role="status"><span class="badge badge-success">{{ tr('success') }}</span></p>
    </div>
    <template v-if="loading || policy" #footer>
      <p v-if="reviewing" role="alert"><span class="badge badge-warning">{{ tr(impact) }}</span></p>
      <button v-if="reviewing" type="button" class="btn btn-secondary" :disabled="saving" @click="reviewing = false">{{ tr('back') }}</button>
      <button v-else type="button" class="btn btn-secondary" data-testid="reload" :disabled="loading" @click="load">
        {{ tr(dirty && !failure ? 'discard' : 'refresh') }}
      </button>
      <button v-if="reviewing" type="button" class="btn btn-primary" data-testid="confirm" :disabled="saving" @click="save">{{ tr('confirm') }}</button>
      <button v-else-if="policy" type="button" class="btn btn-primary" data-testid="review" :disabled="!dirty || selected.length > 64 || !!failure" @click="reviewing = true">
        {{ tr('review') }}
      </button>
    </template>
  </BaseDialog>
  <TotpStepUpDialog :controller="stepUp" />
</template>

<script setup lang="ts">
import { computed, onMounted, ref, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import BaseDialog from '@/components/common/BaseDialog.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import Select from '@/components/common/Select.vue'
import SetSection from '@/components/common/SetSection.vue'
import SettingRow from '@/components/common/SettingRow.vue'
import Toggle from '@/components/common/Toggle.vue'
import { formatDateTimeToMinute } from '@/utils/format'
import TotpStepUpDialog from '@/components/auth/TotpStepUpDialog.vue'
import { useStepUp, isStepUpCancelled } from '@/composables/useStepUp'
import { getDesktopPolicy, setDesktopPolicy, type DesktopKeyOption, type DesktopPolicy } from '@/api/admin/desktopDevices'
import type { AdminUser } from '@/types'

const props = defineProps<{ user: AdminUser }>()
const emit = defineEmits<{ close: [] }>()
const { t } = useI18n()
const fieldId = useId()
const tr = (key: string) => t('admin.users.desktop.' + key)
const stepUp = useStepUp()
const loading = ref(true)
const saving = ref(false)
const saved = ref(false)
const failure = ref('')
const reviewing = ref(false)
const policy = ref<DesktopPolicy>()
const managed = ref(false)
const currentId = ref('')
const choices = ref<Record<number, number>>({})
const locked = computed(() => reviewing.value || saving.value || !!failure.value)
const device = computed(() => policy.value?.devices.find(d => d.device_id === currentId.value))
const groups = computed(() => {
  const byGroup = new Map<number, { id: number, name: string, options: DesktopKeyOption[] }>()
  for (const key of policy.value?.keys ?? []) {
    if (!byGroup.has(key.group_id)) byGroup.set(key.group_id, { id: key.group_id, name: key.group, options: [] })
    byGroup.get(key.group_id)!.options.push(key)
  }
  return Array.from(byGroup.values())
})
const selected = computed(() => managed.value ? Object.values(choices.value).filter(Boolean).sort((a, b) => a - b) : [])
const unavailable = computed(() => {
  const available = new Set(policy.value?.keys.map(k => k.id))
  return device.value?.key_ids.filter(id => !available.has(id)) ?? []
})
const keysDirty = computed(() => managed.value && selected.value.join(',') !== [...(device.value?.key_ids ?? [])].sort((a, b) => a - b).join(','))
const edited = computed(() => managed.value && selected.value.join(',') !== (device.value?.key_ids ?? []).filter(id => !unavailable.value.includes(id)).sort((a, b) => a - b).join(','))
const dirty = computed(() => !!policy.value && (managed.value !== policy.value.managed || keysDirty.value))
const impact = computed(() => {
  if (!managed.value) return 'disable'
  if (!policy.value?.managed) return 'enable'
  return selected.value.length ? 'change' : 'revoke'
})

function resetMessage() { saved.value = false }
function selectDevice(id: string) {
  currentId.value = id
  const active = new Set(device.value?.key_ids)
  choices.value = Object.fromEntries(groups.value.map(g => [g.id, g.options.find(k => active.has(k.id))?.id ?? 0]))
  resetMessage()
}
function apply(value: DesktopPolicy) {
  if (value.user_id !== props.user.id) throw new Error('user changed')
  policy.value = value
  managed.value = value.managed
  selectDevice(value.devices.find(d => d.device_id === currentId.value)?.device_id ?? value.devices[0]?.device_id ?? '')
}
async function load() {
  loading.value = true
  failure.value = ''
  saved.value = false
  policy.value = undefined
  try {
    apply(await getDesktopPolicy(props.user.id))
  } catch {
    failure.value = 'failure'
  } finally {
    loading.value = false
  }
}
async function save() {
  const previous = policy.value
  if (!previous || !reviewing.value || !dirty.value || saving.value || selected.value.length > 64) return
  saving.value = true
  const edit = {
    revision: previous.revision,
    managed: managed.value,
    device_id: managed.value ? currentId.value : '',
    key_ids: [...selected.value]
  }
  try {
    apply(await stepUp.run(() => setDesktopPolicy(previous.user_id, edit)))
    saved.value = true
  } catch (e) {
    if (!isStepUpCancelled(e)) failure.value = (e as { status?: number })?.status === 409 ? 'conflict' : 'failure'
  } finally {
    saving.value = false
    reviewing.value = false
  }
}
onMounted(load)
</script>

<style scoped>
/* A device ID is one long word: both facts take the size that lets it stand on one line. */
:root body .ag-device-facts dd:not(#ag) { font-size: var(--ag-type-body); line-height: var(--ag-lead-body); }
.ag-device-note { margin: 0; padding: var(--ag-space-04) var(--ag-space-05); text-align: center; text-wrap: balance; }
/* The mark belongs to the first word of a sentence, not to the middle of its lines. */
:root body .ag-device-note > .badge:not(#ag):not(#ag) { display: inline; white-space: normal; }
.ag-device-note > .badge::before { display: inline-block; margin-inline-end: var(--ag-space-03); }
.ag-device-key { margin-inline-start: .5ch; }
.ag-device-rule { text-align: center; }
:root body .ag-device-rule > summary:not(#ag):not(#ag) { display: flex; align-items: center; justify-content: center; min-height: var(--ag-band); cursor: pointer; list-style: none; text-decoration: underline; text-underline-offset: 4px; }
.ag-device-rule > summary::-webkit-details-marker { display: none; }
.ag-device-rule > summary:hover { background: var(--ag-hover); }
.ag-device-rule > p { max-width: 64ch; margin: 0 auto; padding: 0 var(--ag-space-05) var(--ag-space-05); text-wrap: balance; }
</style>
