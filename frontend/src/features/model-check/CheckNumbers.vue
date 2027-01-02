<template>
  <!-- Every number that was compared, as it came. -->
  <BaseDialog show :title="`${model} · ${copy.allNumbers}`" width="wide" close-on-click-outside @close="emit('close')">
    <div class="ins check-question" :aria-busy="!detail && !failed || undefined">
      <EmptyState v-if="failed" role="alert" :title="copy.detailFailed" retry @retry="emit('retry')" />
      <EmptyState v-else-if="detail && !detail.replies.length" :title="copy.noNumbers" />
      <div v-else-if="!detail" class="check-ask"><span v-for="line in 6" :key="line" class="ag-waiting" /></div>
      <section v-for="(reply, place) in detail?.replies" v-else :key="place" class="check-reply"><small>{{ fill(copy.answer, { k: place + 1, n: reply.numbers.length, asked: reply.asked }) }}<template v-if="!reply.counts"> · {{ copy.discarded }}</template></small><p>{{ reply.numbers.join(' ') }}</p></section>
    </div>
  </BaseDialog>
</template>
<script setup lang="ts">
import type { ModelCheckDetail } from '@/api/modelCheck'
import BaseDialog from '@/components/common/BaseDialog.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import { fill, useCopy } from './messages'

defineProps<{ model: string; detail: ModelCheckDetail | null; failed: boolean }>()
const emit = defineEmits<{ close: []; retry: [] }>()
const copy = useCopy()
</script>
