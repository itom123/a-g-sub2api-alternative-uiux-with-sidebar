<template>
  <!-- Groups-standard icon rail (owner, 7 December 2026). -->
  <RowActions
    :mobile="mobile"
    :label="`${t('common.actions')} · ${row.name}`"
    :actions="[
      { key: 'run', icon: 'refresh', label: t('admin.channelMonitor.runNow'), busy: running, onSelect: () => $emit('run', row) },
      { key: 'duplicate', icon: 'copy', label: duplicateTitle, testid: 'monitor-duplicate', busy: duplicating, disabled: Boolean(row.api_key_decrypt_failed), onSelect: () => $emit('duplicate', row) },
      { key: 'edit', icon: 'edit', label: t('common.edit'), onSelect: () => $emit('edit', row) },
      { key: 'delete', icon: 'trash', label: t('common.delete'), tone: 'danger', onSelect: () => $emit('delete', row) }
    ]"
  />
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { ChannelMonitor } from '@/api/admin/channelMonitor'
import RowActions from '@/components/common/RowActions.vue'

const props = defineProps<{
  row: ChannelMonitor
  running: boolean
  duplicating: boolean
  mobile?: boolean
}>()

defineEmits<{
  (e: 'run', row: ChannelMonitor): void
  (e: 'duplicate', row: ChannelMonitor): void
  (e: 'edit', row: ChannelMonitor): void
  (e: 'delete', row: ChannelMonitor): void
}>()

const { t } = useI18n()
const duplicateTitle = computed(() => {
  if (props.row.api_key_decrypt_failed) return t('admin.channelMonitor.duplicateKeyUnavailable')
  if (props.duplicating) return t('admin.channelMonitor.duplicating')
  return t('admin.channelMonitor.duplicate')
})
</script>
