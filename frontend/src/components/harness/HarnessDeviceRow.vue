<template>
  <!-- One computer. On a wide frame it stands on the column lines of the people's table: which one, its system, may it work, its
       key, what it used, when it was last there, what can be done; one caption under each. On a narrow frame it is a card. -->
  <li class="computer harness-row">
    <div>
      <strong :title="[label, ...machine].join(' · ')">{{ label }}</strong>
      <small v-if="showPerson" :title="person">{{ person }}</small>
      <small v-if="!showPerson || !wide"><template v-for="(part, index) in machine" :key="index"><template v-if="index"> · </template><span class="computer-part">{{ part }}</span></template></small>
    </div>
    <div class="computer-system"><span>{{ system }}</span></div>
    <!-- One state, the one that decides whether it can work now; what else stands in the way is its caption. -->
    <div class="computer-state">
      <span class="badge" :class="state.mark" :title="state.all">{{ state.word }}</span>
      <small v-if="state.note">{{ state.note }}</small>
    </div>
    <div v-if="wide || device.key_mode || device.issued_at" class="computer-key">
      <span>{{ device.key_mode ? t(device.key_mode === 'dedicated' ? 'harness.deviceAccess' : 'harness.legacyAccess') : '—' }}</span>
      <small v-if="device.issued_at" :title="t('harness.issued') + ' ' + date(device.issued_at, locale)">{{ t('harness.issued') }} {{ day(device.issued_at, locale) }}</small>
      <p v-if="suggestRotation" class="input-hint">{{ t('harness.rotationReminder') }}</p>
    </div>
    <div class="computer-spend" :data-label="t('harness.usage30d')">
      <span :title="money(device.usage_30d, locale)">{{ cents(device.usage_30d, locale) }}</span>
      <small :title="requests">{{ requests }}</small>
    </div>
    <div class="computer-seen" :data-label="t('harness.lastSeen')"><span>{{ date(device.last_seen, locale) }}</span><small v-if="wide && !showPerson">{{ t('harness.lastSeen') }}</small></div>
    <div class="computer-actions"><RowActions :actions="actions" :mobile="!wide" :label="label" /></div>
  </li>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import RowActions, { type RowActionItem } from '@/components/common/RowActions.vue'
import { useMediaQuery } from '@vueuse/core'
import { cents, computerName, date, day, money, type ManagedComputer } from './workspace'
import type { HarnessDevice, HarnessEmployee } from '@/api/harness'

const props = defineProps<ManagedComputer & { busy: boolean; showPerson?: boolean }>()
const emit = defineEmits<{ rotate: [employee: HarnessEmployee, device: HarnessDevice]; rename: [device: HarnessDevice]; toggle: [device: HarnessDevice]; revoke: [device: HarnessDevice] }>()
const { t, locale } = useI18n()
const label = computed(() => computerName(props.device) || t('harness.unnamed'))
// The same line as the people's table: below it a computer is a card.
const wide = useMediaQuery('(min-width: 1280px)')
const state = computed(() => {
  const { device: d, employee: e } = props
  const own = t('harness.deviceStates.' + d.status)
  const again = d.status !== 'revoked' && d.reauthorize_required ? t('harness.filters.reauthorize') : ''
  const person = e.status === 'paused' ? t('harness.personPaused') : ''
  // What stops it: withdrawn, paused (itself or with its person), waiting to be paired again. Why, and what else, is the caption.
  const word = d.status !== 'revoked' && person ? t('harness.deviceStates.paused') : d.status === 'active' && again || own
  const notes = d.status === 'revoked' ? [] : [person, again].filter(note => note && note !== word)
  return {
    word, note: wide.value ? notes[0] : notes.join('\u00a0· '), all: [...new Set([own, person, again])].filter(Boolean).join(' · '),
    mark: word === again ? 'badge-warning' : d.status === 'active' && !person ? 'badge-success' : 'badge-gray'
  }
})
const requests = computed(() => `${props.device.requests_30d.toLocaleString(locale.value)} ${t('harness.requests30d')}`)
const person = computed(() => [props.employee.name, props.employee.team].filter(Boolean).join(' / '))
const system = computed(() => `${props.device.os === 'macos' ? 'macOS' : 'Windows'} ${props.device.app_version}`)
// What tells two computers of one name apart; a line ends between the two, never at the hyphen of a name.
const machine = computed(() => [
  props.device.alias && props.device.hostname !== props.device.alias ? props.device.hostname : '',
  props.device.id.slice(-8)
].filter(Boolean))
const suggestRotation = computed(() => props.device.status !== 'revoked' && props.device.issued_at &&
  Date.now() - Date.parse(props.device.issued_at) >= 30 * 86400000)
// Pausing stands in the middle of every row, after the way to a new key or, where a computer has none of its own, the name. A mark
// that waits for something else keeps its place and says for what.
const actions = computed<RowActionItem[]>(() => {
  const { device, employee, busy: disabled } = props
  const list: RowActionItem[] = []
  const waits = employee.status !== 'active'
  const rename: RowActionItem = { key: 'rename', icon: 'edit', label: t('harness.rename'), disabled, onSelect: () => emit('rename', device) }
  // On a card the word stands in a third of a phone.
  if (device.key_mode) list.push({ key: 'rotate', icon: 'sync', label: t(wide.value ? 'harness.rotate' : 'harness.rotateShort'), title: waits ? `${t('harness.rotate')} · ${t('harness.personPaused')}` : suggestRotation.value ? `${t('harness.rotate')} · ${t('harness.rotationReminder')}` : t('harness.rotate'), testid: 'harness-rotate', disabled: disabled || waits, onSelect: () => emit('rotate', employee, device) })
  else list.push(rename)
  if (device.status !== 'revoked') list.push({ key: 'toggle', icon: device.status === 'paused' ? 'play' : 'pause', label: t(device.status === 'paused' ? 'harness.resume' : 'harness.pause'), disabled, onSelect: () => emit('toggle', device) })
  if (device.key_mode) list.push(rename)
  if (device.status !== 'revoked') list.push({ key: 'revoke', icon: 'trash', label: t('harness.revoke'), tone: 'danger', disabled, onSelect: () => emit('revoke', device) })
  return list
})
</script>
