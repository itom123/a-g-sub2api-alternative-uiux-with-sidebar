<template>
  <!-- Accounts to tick, in twin columns of equal rooms: the box at the left wall, the name, the address under it. -->
  <div class="ag-rooms account-picks" data-stack>
    <label v-for="(account, index) in accounts" :key="account.id" :style="lastRoom(index, accounts.length, 2)">
      <input type="checkbox" :checked="picked(account)" :disabled="disabled" @change="emit('toggle', account, ($event.target as HTMLInputElement).checked)" />
      <span :title="[account.username, account.email].filter(Boolean).join(' · ')"><strong>{{ account.username || account.email }}</strong><span v-if="account.username">{{ account.email }}</span></span>
    </label>
    <EmptyState v-if="!accounts.length" compact :title="t('empty.noData')" />
  </div>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import EmptyState from '@/components/common/EmptyState.vue'
import { lastRoom } from '@/components/payment/rooms'
import type { AdminUser } from '@/types'

defineProps<{ accounts: AdminUser[]; picked: (account: AdminUser) => boolean; disabled?: boolean }>()
const emit = defineEmits<{ toggle: [account: AdminUser, picked: boolean] }>()
const { t } = useI18n()
</script>

<style scoped>
.account-picks > label { display: flex; align-items: center; gap: var(--ag-u); min-width: 0; min-height: calc(var(--ag-u) * 4); padding: 8px calc(var(--ag-u) * 1.5); cursor: pointer; }
.account-picks > label > span { display: grid; min-width: 0; }
:root body .account-picks strong:not(#ag) { font-size: var(--ag-type-body); font-weight: 600; line-height: var(--ag-lead-body); }
/* One line each, so every room keeps its height; the pointer reads the rest. */
.account-picks > label > span > * { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
:root body .account-picks strong + span:not(#ag) { font-size: var(--ag-type-caption); line-height: 20px; color: color-mix(in srgb, currentColor var(--ag-ink-2-share), transparent) !important; }
@media (max-width: 767px) { .account-picks > label { padding-inline: var(--ag-u); } }
</style>
