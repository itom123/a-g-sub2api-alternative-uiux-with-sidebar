<template>
  <!-- One run with its technical side: the result of each model, and under it every request of the one that is chosen. -->
  <BaseDialog show :title="fill(copy.run, { date: detail ? formatDateTimeToMinute(detail.run.due_at) : '…' })" width="extra-wide" @close="emit('close')">
    <div class="ag-sections">
      <EmptyState v-if="failed" role="alert" :title="copy.loadFailed" retry @retry="load" />
      <template v-else>
        <p v-if="detail?.run.note" class="check-effect">{{ detail.run.note }}</p>
        <DataTable :lines="1" :columns="results" :data="detail?.run.results ?? []" :loading="!detail" row-key="model">
          <template #cell-result="{ row }"><span class="check-whole" :title="row.done ? `${copy.confidence}: ${percent(row.confidence)}` : undefined">{{ row.done ? words.results[row.result as 'match'] : '–' }}</span></template>
          <template #cell-closest="{ row }"><span class="check-whole">{{ row.closest ? `${row.closest} ${percent(row.closest_by)}` : '–' }}</span></template>
          <template #cell-score="{ row }">{{ row.asked ? `${row.right}/${row.asked}` : '–' }}</template>
          <template #cell-output_tokens="{ row }">{{ row.output_tokens.toLocaleString() }}</template>
          <template #cell-stop="{ row }">{{ row.stop ? word(copy.stops, row.stop) : '–' }}</template>
        </DataTable>
        <div v-if="detail?.run.results.length" class="ag-form"><div class="ag-wide"><label :for="`${uid}-model`" class="input-label">{{ copy.requests }}</label><Select :id="`${uid}-model`" v-model="model" :options="detail.run.results.map(entry => ({ value: entry.model, label: entry.model }))" /></div></div>
        <DataTable v-if="model" :lines="1" :columns="requests" :data="replies" :row-key="(row: ModelCheckAdminReply) => `${row.part}-${row.round}-${row.slot}`">
          <template #cell-part="{ row }">{{ row.part === 'numbers' ? fill(copy.numbers, { round: row.round, slot: row.slot + 1 }) : fill(copy.question, { n: row.slot + 1 }) }}</template>
          <template #cell-status="{ row }"><span :title="[row.detail, row.request_id].filter(Boolean).join(' · ') || undefined">{{ word(copy.statuses, row.status) }}</span></template>
          <template #cell-answered_by="{ row }"><span class="check-whole">{{ row.answered_by || '–' }}</span></template>
          <template #cell-seconds="{ row }">{{ Math.round(row.seconds) }}</template>
          <template #cell-output_tokens="{ row }">{{ row.output_tokens.toLocaleString() }}</template>
          <template #cell-detail="{ row }"><span :title="row.detail">{{ row.detail || '–' }}</span></template>
        </DataTable>
      </template>
    </div>
  </BaseDialog>
</template>
<script setup lang="ts">
import { computed, onMounted, ref, useId } from 'vue'
import { getModelCheckAdminDetail, type ModelCheckAdminDetail, type ModelCheckAdminReply } from '@/api/admin/modelCheck'
import BaseDialog from '@/components/common/BaseDialog.vue'
import DataTable from '@/components/common/DataTable.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import Select from '@/components/common/Select.vue'
import type { Column } from '@/components/common/types'
import { formatDateTimeToMinute } from '@/utils/format'
import { fill, useCopy, word } from '../messages'
import { percent } from '../shape'
import { useAdminCopy } from './messages'

const props = defineProps<{ id: number }>()
const emit = defineEmits<{ close: [] }>()
const copy = useAdminCopy()
const words = useCopy()
const uid = useId()
const detail = ref<ModelCheckAdminDetail | null>(null)
const failed = ref(false)
const model = ref('')
const replies = computed(() => detail.value?.replies.filter(reply => reply.model === model.value) ?? [])
const results = computed<Column[]>(() => [
  { key: 'model', label: copy.value.model, mobileRole: 'title', width: 184 }, { key: 'result', label: copy.value.outcome, mobileRole: 'corner', width: 152 }, { key: 'closest', label: copy.value.closest, width: 264 },
  { key: 'score', label: copy.value.score, width: 124 }, { key: 'output_tokens', label: copy.value.output, width: 90 }, { key: 'stop', label: copy.value.stopWhy, width: 152 },
])
const requests = computed<Column[]>(() => [
  { key: 'part', label: copy.value.part, mobileRole: 'title', width: 136 }, { key: 'status', label: copy.value.status, mobileRole: 'corner', width: 160 }, { key: 'answered_by', label: copy.value.by, width: 236 }, { key: 'seconds', label: copy.value.seconds, width: 90 },
  { key: 'output_tokens', label: copy.value.output, width: 90 }, { key: 'attempts', label: copy.value.attempts, width: 104 }, { key: 'detail', label: copy.value.reason, width: 150 },
])
async function load() {
  failed.value = false
  try { detail.value = await getModelCheckAdminDetail(props.id); model.value ||= detail.value.run.results[0]?.model ?? '' } catch { failed.value = true }
}
onMounted(load)
</script>
