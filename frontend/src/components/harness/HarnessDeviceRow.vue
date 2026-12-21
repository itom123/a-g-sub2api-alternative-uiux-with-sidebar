<template>
  <li class="computer">
    <div>
      <strong>{{ label }}</strong>
      <p v-if="device.alias && device.hostname && device.hostname !== device.alias">{{ device.hostname }}</p>
      <p>{{ device.os === 'macos' ? 'macOS' : 'Windows' }} · {{ device.app_version }} · {{ device.id.slice(-8) }}</p>
    </div>
    <div>
      <strong v-if="showPerson">{{ employee.name }} <span v-if="employee.team">/ {{ employee.team }}</span></strong>
      <p>{{ t('harness.deviceStates.' + device.status) }}</p>
      <p v-if="employee.status === 'paused'">{{ t('harness.personPaused') }}</p>
      <p v-if="device.status !== 'revoked' && device.reauthorize_required">{{ t('harness.reauthorizeRequired') }}</p>
      <p v-if="device.key_mode">{{ t(device.key_mode === 'dedicated' ? 'harness.deviceAccess' : 'harness.legacyAccess') }}</p>
      <p v-if="device.issued_at">{{ t('harness.issued') }} {{ date(device.issued_at, locale) }}</p>
      <p v-if="suggestRotation">{{ t('harness.rotationReminder') }}</p>
      <p class="caption">{{ t('harness.lastSeen') }} {{ date(device.last_seen, locale) }}</p>
    </div>
    <div>
      <span class="caption">{{ t('harness.usage30d') }}</span>
      <p>{{ money(device.usage_30d, locale) }} · {{ device.requests_30d }} {{ t('harness.requests30d') }}</p>
    </div>
    <div class="ag-toolbar">
      <button class="btn btn-secondary btn-sm" :disabled="busy" @click="emit('rename', device)">{{ t('harness.rename') }}</button>
      <button v-if="device.key_mode && employee.status === 'active'" class="btn btn-secondary btn-sm" type="button"
              data-testid="harness-rotate" :disabled="busy" @click="emit('rotate', employee, device)">{{ t('harness.rotate') }}</button>
      <template v-if="device.status !== 'revoked'">
        <button class="btn btn-secondary btn-sm" :disabled="busy" @click="emit('toggle', device)">
          {{ t(device.status === 'paused' ? 'harness.resume' : 'harness.pause') }}
        </button>
        <button class="btn btn-danger btn-sm" :disabled="busy" @click="emit('revoke', device)">{{ t('harness.revoke') }}</button>
      </template>
    </div>
  </li>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { date, money, type ManagedComputer } from './workspace'
import type { HarnessDevice, HarnessEmployee } from '@/api/harness'

const props = defineProps<ManagedComputer & { busy: boolean; showPerson?: boolean }>()
const emit = defineEmits<{ rotate: [employee: HarnessEmployee, device: HarnessDevice]; rename: [device: HarnessDevice]; toggle: [device: HarnessDevice]; revoke: [device: HarnessDevice] }>()
const { t, locale } = useI18n()
const suggestRotation = computed(() => props.device.status !== 'revoked' && props.device.issued_at &&
  Date.now() - Date.parse(props.device.issued_at) >= 30 * 86400000)
const label = computed(() => props.device.alias || props.device.hostname || t('harness.unnamed'))
</script>

<style scoped>
.computer {
  display: grid;
  grid-template-columns: 1fr 1.25fr 1fr minmax(12rem, auto);
  align-items: center;
  gap: var(--ag-g-15);
  padding: var(--ag-box-y) var(--ag-box-x);
  overflow-wrap: anywhere;
  border-top: 1px solid var(--ag-rule);
}
.computer > div { min-width: 0; }
.computer > div:first-child p, .caption { font-size: var(--ag-type-caption); opacity: .72; }
.ag-toolbar { justify-content: flex-end; }
@container (max-width: 1080px) {
  .computer { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .ag-toolbar { justify-content: flex-start; }
}
@container (max-width: 630px) {
  .computer { grid-template-columns: minmax(0, 1fr); gap: var(--ag-g-9); }
}
</style>
