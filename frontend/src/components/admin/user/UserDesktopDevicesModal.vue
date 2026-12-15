<template>
  <BaseDialog :show="true" :title="tr('title')" width="wide" :show-close-button="!saving" :close-on-escape="!saving" @close="!saving && emit('close')">
    <section class="device-policy text-sm text-gray-900 dark:text-gray-100" data-testid="desktop-policy" :aria-busy="loading || saving">
      <div v-if="loading" role="status">{{ tr('waiting') }}</div>
      <template v-else-if="policy">
        <header class="policy-header">
          <strong class="truncate" :title="user.email">{{ user.email }}</strong>
          <label class="flex items-center gap-2">
            <input v-model="managed" type="checkbox" :disabled="locked" data-testid="managed" @change="resetMessage" />
            {{ tr('managed') }}
          </label>
        </header>
        <p class="caption">{{ tr(managed ? 'managedHelp' : 'personalHelp') }}</p>
        <template v-if="device">
          <label class="pair">
            <span>{{ tr('pick') }}</span>
            <select class="input" :value="device.device_id" :disabled="locked || edited" data-testid="device" @change="selectDevice(($event.target as HTMLSelectElement).value)">
              <option v-for="d in policy.devices" :key="d.device_id" :value="d.device_id">
                {{ d.note || tr('unnamed') }} · {{ d.device_id.slice(-8) }}
              </option>
            </select>
          </label>
          <dl class="metadata">
            <div class="pair"><dt>{{ tr('id') }}</dt><dd class="break-all font-mono select-all">{{ device.device_id }}</dd></div>
            <div class="pair"><dt>{{ tr('last') }}</dt><dd>{{ new Date(device.last_login).toLocaleString(locale) }}</dd></div>
          </dl>
          <div v-if="managed">
            <h4 class="font-semibold">{{ tr('keys') }}</h4>
            <p class="caption">{{ t('harness.assignmentHold') }}</p>
            <p v-if="!groups.length" class="caption">{{ tr('noKeys') }}</p>
            <label v-for="group in groups" :key="group.id" class="pair assignment">
              <span class="truncate" :title="group.name">{{ group.name }}</span>
              <select v-model="choices[group.id]" :disabled="locked" :data-group="group.id" class="input" @change="resetMessage">
                <option :value="0">{{ tr('none') }}</option>
                <option v-for="key in group.options" :key="key.id" :value="key.id">{{ key.name }} · #{{ key.id }}</option>
              </select>
            </label>
            <p v-if="unavailable.length" role="alert" class="warn">{{ t('admin.users.desktop.stale', { count: unavailable.length }) }} {{ unavailable.map(id => '#' + id).join(', ') }}</p>
            <p v-if="selected.length > 64" role="alert" class="warn">{{ tr('limited') }}</p>
            <p v-else-if="edited && policy.devices.length > 1 && !reviewing" class="caption">{{ tr('dirty') }}</p>
          </div>
        </template>
        <p v-else class="caption">{{ tr('empty') }}</p>
      </template>
      <p v-if="failure" class="warn" role="alert">{{ tr(failure) }}</p>
      <p v-if="saved" role="status">{{ tr('success') }}</p>
    </section>
    <template #footer>
      <div class="w-full">
        <p v-if="reviewing" role="alert" class="warn mb-3 text-sm">{{ tr(impact) }}</p>
        <div class="flex flex-wrap justify-end gap-2">
          <button v-if="reviewing" class="btn btn-secondary" :disabled="saving" @click="reviewing = false">{{ tr('back') }}</button>
          <button v-else class="btn btn-secondary" data-testid="reload" :disabled="loading" @click="load">
            {{ tr(dirty && !failure ? 'discard' : 'refresh') }}
          </button>
          <button v-if="reviewing" class="btn btn-primary" data-testid="confirm" :disabled="saving" @click="save">{{ tr('confirm') }}</button>
          <button v-else-if="policy" class="btn btn-primary" data-testid="review" :disabled="!dirty || selected.length > 64 || !!failure" @click="reviewing = true">
            {{ tr('review') }}
          </button>
        </div>
      </div>
    </template>
  </BaseDialog>
  <TotpStepUpDialog :controller="stepUp" />
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import BaseDialog from '@/components/common/BaseDialog.vue'
import TotpStepUpDialog from '@/components/auth/TotpStepUpDialog.vue'
import { useStepUp, isStepUpCancelled } from '@/composables/useStepUp'
import { getDesktopPolicy, setDesktopPolicy, type DesktopKeyOption, type DesktopPolicy } from '@/api/admin/desktopDevices'
import type { AdminUser } from '@/types'

const props = defineProps<{ user: AdminUser }>()
const emit = defineEmits<{ close: [] }>()
const { t, locale } = useI18n()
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
.device-policy { display: grid; gap: 16px; line-height: 20px; min-width: 0; grid-template-columns: minmax(0, 1fr); }
.policy-header { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; }
.pair { display: grid; grid-template-columns: minmax(0, 2fr) minmax(0, 3fr); align-items: center; gap: 12px; }
.pair select { height: 36px; width: 100%; padding-block: 0; border-radius: 0; font: inherit; white-space: nowrap; text-overflow: ellipsis; }
.policy-header input { width: 16px; height: 16px; border-radius: 0; }
.caption, .metadata { color: #505862; }
.metadata { display: grid; gap: 6px; padding-block: 12px; border-block: 1px solid #878f983d; font-size: 13px; }
.assignment { margin-top: 8px; }
.warn { border-inline-start: 3px solid #fa9b40; padding-inline-start: 10px; }
.device-policy .warn, .device-policy h4 + .caption { margin-top: 12px; }
:is(.dark .caption, .dark .metadata) { color: #b5bdc8; }
@media (max-width: 560px) {
  .pair { grid-template-columns: minmax(0, 1fr); gap: 5px; }
  .assignment + .assignment { margin-top: 12px; }
}
</style>
