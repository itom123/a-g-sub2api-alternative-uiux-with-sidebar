<template>
  <!-- Accounts to tick, in twin columns of equal rooms: the box at the left wall, the name, the address under it. When
       they could not be read, the line above says so and no empty frame stands under it. -->
  <div v-if="accounts.length || loading || !failed" class="ag-rooms account-picks" data-stack :aria-busy="loading">
    <template v-if="loading && !accounts.length">
      <div v-for="n in 2" :key="n" class="account-waiting" aria-hidden="true"><span class="ag-waiting" /><span class="ag-waiting" /></div>
      <span class="sr-only" role="status">{{ t('common.loading') }}</span>
    </template>
    <label v-for="(account, index) in accounts" :key="account.id" :style="lastRoom(index, accounts.length, 2)">
      <input type="checkbox" :checked="picked(account)" :disabled="disabled" @change="emit('toggle', account, ($event.target as HTMLInputElement).checked)" />
      <span :title="[account.username, account.email].filter(Boolean).join(' · ')"><strong><BreakingText :text="account.username || account.email" /></strong><span v-if="account.username"><BreakingText :text="account.email" /></span></span>
    </label>
    <EmptyState v-if="!accounts.length && !loading" compact :title="t('admin.users.noMatches')" />
  </div>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import BreakingText from '@/components/common/BreakingText.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import { lastRoom } from '@/components/payment/rooms'
import type { AdminUser } from '@/types'

defineProps<{
  accounts: AdminUser[]
  picked: (account: AdminUser) => boolean
  disabled?: boolean
  loading?: boolean
  failed?: boolean
}>()
const emit = defineEmits<{ toggle: [account: AdminUser, picked: boolean] }>()
const { t } = useI18n()
</script>

<style scoped>
.account-waiting { display: grid; align-content: center; gap: var(--ag-space-03); min-height: var(--ag-space-10); padding: var(--ag-space-03) var(--ag-pad-room); }
.account-waiting > .ag-waiting { --ag-wait: 32%; margin-inline: 0; }
.account-waiting > .ag-waiting + .ag-waiting { --ag-wait: 56%; }
.account-picks > label { display: flex; align-items: center; gap: var(--ag-space-05); min-width: 0; min-height: var(--ag-space-10); padding: var(--ag-space-03) var(--ag-pad-room); cursor: pointer; }
.account-picks > label > span { display: grid; min-width: 0; }
:root body .account-picks strong:not(#ag) { font-size: var(--ag-type-body); font-weight: 600; line-height: var(--ag-lead-body); }
/* One line each, so every room keeps its height; the pointer reads the rest. A phone has none: there it wraps. */
.account-picks > label > span > * { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
@media (min-width: 768px) { .account-picks :deep(wbr) { display: none; } }
:root body .account-picks strong + span:not(#ag) { font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); color: color-mix(in srgb, currentColor var(--ag-ink-2-share), transparent) !important; }
@media (max-width: 767px) { .account-picks > label > span > * { white-space: normal; overflow-wrap: anywhere; } }
</style>
