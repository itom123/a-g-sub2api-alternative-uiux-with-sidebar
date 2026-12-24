<template>
  <BulkBand :list="list" :acts="acts" />
  <BulkEditDialog :show="editing" :title="t('bulk.edit')" width="wide" :list="list" :fields="fields" :update="update" :check="check" @close="editing = false">
    <template #field-targeting="{ value, set, tried }">
      <div class="ag-sections">
        <AnnouncementTargetingEditor untitled :tried="tried" :model-value="audienceOf(value)" :groups="groups" @update:model-value="set" />
      </div>
    </template>
  </BulkEditDialog>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { adminAPI } from '@/api/admin'
import AnnouncementTargetingEditor from '@/components/admin/announcements/AnnouncementTargetingEditor.vue'
import { targetingProblem } from '@/components/admin/announcements/targeting'
import type { BulkList } from '@/composables/useBulkList'
import type { AdminGroup, Announcement, AnnouncementTargeting } from '@/types'
import { sharedValue } from '@/utils/bulkRun'
import BulkBand, { type BulkActItem } from './BulkBand.vue'
import BulkEditDialog from './BulkEditDialog.vue'
import type { BulkField, BulkValues } from './bulkFields'

const props = defineProps<{ list: BulkList<Announcement>; groups: AdminGroup[] }>()
const { t } = useI18n()
const editing = ref(false)
const audienceOf = (value: unknown) => value as AnnouncementTargeting | undefined

const fields = computed<BulkField[]>(() => {
  const rows = props.list.rows
  // Those that differ start with nothing chosen: "everyone" must never be a default.
  const audience = sharedValue(rows, (item) => JSON.stringify({ any_of: item.targeting?.any_of ?? [] }))
  return [
    { key: 'status', kind: 'select', label: t('admin.announcements.form.status'), initial: sharedValue(rows, (item) => item.status), options: ['draft', 'active', 'archived'].map((value) => ({ value, label: t(`admin.announcements.statusLabels.${value}`) })) },
    { key: 'notify_mode', kind: 'select', label: t('admin.announcements.form.notifyMode'), initial: sharedValue(rows, (item) => item.notify_mode || 'silent'), options: ['silent', 'popup'].map((value) => ({ value, label: t(`admin.announcements.notifyModeLabels.${value}`) })) },
    { key: 'starts_at', kind: 'moment', none: t('admin.announcements.timeImmediate'), label: t('admin.announcements.form.startsAt') },
    { key: 'ends_at', kind: 'moment', none: t('admin.announcements.timeNever'), label: t('admin.announcements.form.endsAt') },
    { key: 'targeting', kind: 'slot', label: t('admin.announcements.form.targetingMode'), initial: audience ? JSON.parse(audience) : undefined, check: (value) => { if (!value) return t('bulk.audience.problems.chooseAudience'); const problem = targetingProblem(value as AnnouncementTargeting); return problem && t(`bulk.audience.problems.${problem}`) } }
  ]
})

const check = (values: BulkValues) =>
  values.starts_at && values.ends_at && values.starts_at >= values.ends_at ? t('bulk.problems.order') : undefined

// 0 takes a moment away; null would leave it.
const update = (item: Announcement, values: BulkValues) => {
  const request = { ...values }
  if ('starts_at' in request) request.starts_at ??= 0
  if ('ends_at' in request) request.ends_at ??= 0
  return adminAPI.announcements.update(item.id, request)
}

const acts = computed<BulkActItem[]>(() => [
  { key: 'edit', label: t('bulk.edit'), onSelect: () => { editing.value = true } },
  {
    key: 'delete',
    label: t('common.delete'),
    danger: true,
    onSelect: () => void props.list.act({ verb: t('common.delete'), title: t('admin.announcements.deleteAnnouncement'), message: t('bulk.cannotUndo'), rows: props.list.rows, danger: true }, (item) => adminAPI.announcements.delete(item.id))
  }
])
</script>
