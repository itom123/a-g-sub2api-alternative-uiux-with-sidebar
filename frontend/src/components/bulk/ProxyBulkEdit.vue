<template>
  <BulkEditDialog :show="show" :title="t('bulk.edit')" :list="list" :fields="fields" :update="update" @close="emit('close')" />
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { adminAPI } from '@/api/admin'
import type { SelectOption } from '@/components/common/Select.vue'
import type { BulkList } from '@/composables/useBulkList'
import type { Proxy, UpdateProxyRequest } from '@/types'
import { sharedValue } from '@/utils/bulkRun'
import BulkEditDialog from './BulkEditDialog.vue'
import type { BulkField, BulkValues } from './bulkFields'

const props = defineProps<{ show: boolean; list: BulkList<Proxy>; backupOptions: Array<{ value: number; label: string }> }>()
const emit = defineEmits<{ close: [] }>()
const { t } = useI18n()

// What follows expiry is one choice: nothing, a direct connection, or a particular proxy.
const BACKUP = 'proxy:'
const afterExpiry = (proxy: Proxy) => proxy.fallback_mode === 'proxy' ? `${BACKUP}${proxy.backup_proxy_id}` : proxy.fallback_mode || 'none'
const fallbackOptions = computed<SelectOption[]>(() => [
  { value: 'none', label: t('admin.proxies.fallbackNone') },
  { value: 'direct', label: t('admin.proxies.fallbackDirect') },
  ...props.backupOptions.map(({ value, label }) => ({ value: `${BACKUP}${value}`, label }))
])

const fields = computed<BulkField[]>(() => {
  const rows = props.list.rows
  const status = sharedValue(rows, (proxy) => proxy.status)
  return [
    { key: 'status', kind: 'select', label: t('common.status'), initial: status === 'expired' ? undefined : status, options: [{ value: 'active', label: t('common.active') }, { value: 'inactive', label: t('common.inactive') }] },
    { key: 'protocol', kind: 'select', label: t('admin.proxies.protocol'), initial: sharedValue(rows, (proxy) => proxy.protocol), options: ['http', 'https', 'socks5', 'socks5h'].map((value) => ({ value, label: t(`admin.proxies.protocols.${value}`) })) },
    { key: 'username', kind: 'text', none: t('bulk.empty'), label: t('admin.proxies.username'), initial: sharedValue(rows, (proxy) => proxy.username ?? '') },
    { key: 'password', kind: 'text', none: t('bulk.empty'), label: t('admin.proxies.password') },
    { key: 'expires_at', kind: 'moment', none: t('bulk.never'), label: t('admin.proxies.expiryDate') },
    { key: 'expiry_warn_days', kind: 'number', integer: true, min: 0, label: t('admin.proxies.expiryWarnDays'), initial: sharedValue(rows, (proxy) => proxy.expiry_warn_days) },
    { key: 'fallback', kind: 'select', label: t('admin.proxies.fallbackMode'), initial: sharedValue(rows, afterExpiry), options: fallbackOptions.value }
  ]
})

const update = (proxy: Proxy, { fallback, ...values }: BulkValues) => {
  const request: UpdateProxyRequest = values
  if (fallback) {
    const backup = String(fallback).startsWith(BACKUP) ? Number(String(fallback).slice(BACKUP.length)) : null
    request.fallback_mode = backup ? 'proxy' : fallback
    request.backup_proxy_id = backup
  }
  return adminAPI.proxies.update(proxy.id, request)
}
</script>
