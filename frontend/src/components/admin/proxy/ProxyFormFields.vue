<template>
  <!-- What a proxy is asked for, the same in both dialogs: where it is, how long it lasts and what follows it. -->
  <div class="ag-section">
    <div class="ag-form">
      <div>
        <label :for="`${idBase}-name`" class="input-label">{{ t('admin.proxies.name') }}</label>
        <input :id="`${idBase}-name`" v-model="form.name" type="text" required class="input" />
      </div>
      <div>
        <label :for="`${idBase}-protocol`" class="input-label">{{ t('admin.proxies.protocol') }}</label>
        <Select :id="`${idBase}-protocol`" v-model="form.protocol" :options="protocolOptions">
          <!-- The list explains a protocol; the choice only names it. -->
          <template #selected>{{ form.protocol.toUpperCase() }}</template>
        </Select>
      </div>
      <div>
        <label :for="`${idBase}-host`" class="input-label">{{ t('admin.proxies.host') }}</label>
        <input :id="`${idBase}-host`" v-model="form.host" type="text" required placeholder="proxy.example.com" class="input" />
      </div>
      <div>
        <label :for="`${idBase}-port`" class="input-label">{{ t('admin.proxies.port') }}</label>
        <input :id="`${idBase}-port`" v-model.number="form.port" type="number" required min="1" max="65535" placeholder="8080" class="input" />
      </div>
      <div>
        <label :for="`${idBase}-username`" class="input-label">{{ t('admin.proxies.username') }} <span class="ag-label-mark">{{ t('common.optional') }}</span></label>
        <input :id="`${idBase}-username`" v-model="form.username" type="text" class="input" />
      </div>
      <div>
        <label :for="`${idBase}-password`" class="input-label">{{ t('admin.proxies.password') }} <span class="ag-label-mark">{{ t('common.optional') }}</span></label>
        <div class="relative">
          <input
            :id="`${idBase}-password`"
            v-model="form.password"
            :type="passwordVisible ? 'text' : 'password'"
            class="input pr-10"
            @input="emit('passwordInput')"
          />
          <RevealButton v-model="passwordVisible" />
        </div>
      </div>
      <SettingRow v-if="editing" class="ag-wide" :label="t('admin.proxies.enabled')" :control-id="`${idBase}-status`">
        <Toggle
          :id="`${idBase}-status`"
          compact
          :aria-label="t('admin.proxies.enabled')"
          :model-value="form.status === 'active'"
          @update:model-value="form.status = $event ? 'active' : 'inactive'"
        />
      </SettingRow>
    </div>
  </div>

  <SetSection :title="t('admin.proxies.expiresAt')">
    <div class="ag-segmented ag-wide w-full" role="group" :aria-label="t('admin.proxies.expiresAt')">
      <button
        v-for="days in EXPIRY_PRESETS"
        :key="days"
        type="button"
        :aria-pressed="isPreset(days)"
        :data-expiry-preset="days"
        @click="expiresDays = days"
      >
        {{ t('admin.proxies.nDays', { days }) }}
      </button>
    </div>
    <div>
      <!-- For a proxy that exists the days run from its first day, not from today: 7 can lie in the past. -->
      <label :for="`${idBase}-expires-days`" class="input-label">{{ t(editing ? 'admin.proxies.expiryDaysFromCreated' : 'admin.proxies.expiryDays') }}</label>
      <input
        :id="`${idBase}-expires-days`"
        v-model.number="expiresDays"
        type="number"
        min="0"
        class="input"
        :placeholder="t('admin.proxies.neverExpires')"
      />
    </div>
    <div>
      <label :for="`${idBase}-expires-at`" class="input-label">{{ t('admin.proxies.expiryDate') }}</label>
      <input :id="`${idBase}-expires-at`" v-model="form.expires_at" type="date" max="9999-12-31" class="input" />
    </div>
    <div class="ag-wide">
      <span :id="`${idBase}-fallback-mode`" class="input-label">{{ t('admin.proxies.fallbackMode') }}</span>
      <div class="ag-segmented w-full" role="group" :aria-labelledby="`${idBase}-fallback-mode`">
        <button
          v-for="mode in fallbackOptions"
          :key="mode.value"
          type="button"
          :aria-pressed="form.fallback_mode === mode.value"
          :data-fallback="mode.value"
          @click="form.fallback_mode = mode.value"
        >
          {{ mode.label }}
        </button>
      </div>
    </div>
    <div v-if="form.fallback_mode === 'proxy'" class="ag-wide">
      <label :for="`${idBase}-backup-proxy-id`" class="input-label">{{ t('admin.proxies.backupProxy') }}</label>
      <Select :id="`${idBase}-backup-proxy-id`" v-model="form.backup_proxy_id" :options="backupOptions" />
    </div>
  </SetSection>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import RevealButton from '@/components/common/RevealButton.vue'
import Select from '@/components/common/Select.vue'
import SetSection from '@/components/common/SetSection.vue'
import SettingRow from '@/components/common/SettingRow.vue'
import Toggle from '@/components/common/Toggle.vue'
import type { ProxyProtocol } from '@/types'

export interface ProxyFormState {
  name: string
  protocol: ProxyProtocol
  host: string
  port: number
  username: string
  password: string
  /** Only an existing proxy has a state to change. */
  status?: 'active' | 'inactive' | 'expired'
  expires_at: string
  fallback_mode: 'none' | 'proxy' | 'direct'
  backup_proxy_id: number | null
  expiry_warn_days: number
}

const props = defineProps<{
  idBase: string
  editing?: boolean
  /** The day the days are counted from (YYYY-MM-DD); empty means today. */
  baseDate: string
  backupOptions: Array<{ value: number; label: string }>
}>()
const emit = defineEmits<{ passwordInput: [] }>()
const form = defineModel<ProxyFormState>({ required: true })
const passwordVisible = defineModel<boolean>('passwordVisible', { default: false })

const { t } = useI18n()

const protocolOptions = computed(() => [
  { value: 'http', label: t('admin.proxies.protocols.http') },
  { value: 'https', label: t('admin.proxies.protocols.https') },
  { value: 'socks5', label: t('admin.proxies.protocols.socks5') },
  { value: 'socks5h', label: t('admin.proxies.protocols.socks5h') }
])
const fallbackOptions = computed<Array<{ value: ProxyFormState['fallback_mode']; label: string }>>(() => [
  { value: 'none', label: t('admin.proxies.fallbackNone') },
  { value: 'proxy', label: t('admin.proxies.fallbackProxy') },
  { value: 'direct', label: t('admin.proxies.fallbackDirect') }
])

// 有效期「选天数」⇄ 日历联动:天数自 base 起算(创建=今天;编辑=代理创建日),本地日历日 round-trip 稳定;canonical 仍是 expires_at 日期串
const EXPIRY_PRESETS = [7, 30, 90, 180]
const toLocalDateStr = (dt: Date): string => {
  const y = dt.getFullYear()
  const m = String(dt.getMonth() + 1).padStart(2, '0')
  const d = String(dt.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}
// base 为空 → 今天本地 00:00;否则该日期本地 00:00
const baseDateOrToday = (baseDateStr: string): Date => {
  const base = baseDateStr ? new Date(`${baseDateStr}T00:00:00`) : new Date()
  base.setHours(0, 0, 0, 0)
  return base
}
// base + N 天 → 本地 YYYY-MM-DD;N≤0/空 → '' 表示永不过期
const addDaysToBase = (baseDateStr: string, n: number | null): string => {
  const days = Number(n)
  if (!days || days <= 0) return ''
  const dt = baseDateOrToday(baseDateStr)
  dt.setDate(dt.getDate() + days)
  return toLocalDateStr(dt)
}
// target 相对 base 的整天数(本地日历差,避免时区/时刻抖动)
const daysFromBase = (baseDateStr: string, targetDateStr: string): number | null => {
  if (!targetDateStr) return null
  const target = new Date(`${targetDateStr}T00:00:00`)
  return Math.round((target.getTime() - baseDateOrToday(baseDateStr).getTime()) / 86400000)
}
const isPreset = (days: number) => form.value.expires_at === addDaysToBase(props.baseDate, days)
const expiresDays = computed<number | null>({
  get: () => daysFromBase(props.baseDate, form.value.expires_at),
  set: (days) => {
    form.value.expires_at = addDaysToBase(props.baseDate, days)
  }
})
</script>
