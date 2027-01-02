<template>
  <!-- One question over the page. The arrow keys, a swipe and the two buttons turn to the next one. -->
  <BaseDialog show :title="mark ? word(copy.names, mark.id) : ''" width="wide" close-on-click-outside @close="emit('close')">
    <div class="ins check-question" :aria-busy="!detail && !failed || undefined" @pointerdown="down" @pointerup="up">
      <EmptyState v-if="failed" role="alert" :title="copy.detailFailed" retry @retry="emit('retry')" />
      <template v-else>
        <div class="check-ask"><template v-if="text"><pre v-for="(part, at) in paragraphs" :key="at" :data-table="/\S {2,}\S+ {2,}\S/.test(part) || undefined" :tabindex="/\S {2,}\S+ {2,}\S/.test(part) ? 0 : undefined">{{ part }}</pre></template><template v-else><span v-for="line in 6" :key="line" class="ag-waiting" /></template></div>
        <div class="check-answers check-part">
          <div><small>{{ copy.given }}<template v-if="mark"> · {{ copy.states[mark.state] }}</template></small><pre v-if="text">{{ text.state === 'none' ? `${word(copy.reasons, text.reason ?? 'no_answer')} ${copy.notWrong}` : text.given || '–' }}</pre></div>
          <div><small>{{ copy.want }}</small><pre v-if="text">{{ text.want }}</pre></div>
        </div>
        <p v-if="text?.seconds" class="check-say check-part">{{ fill(copy.used, { seconds: Math.round(text.seconds), output: (text.output_tokens ?? 0).toLocaleString() }) }} · {{ text.thinking_tokens == null ? copy.thinkingUnknown : fill(copy.thinking, { n: text.thinking_tokens.toLocaleString() }) }}</p>
        <details v-if="text?.reply && text.reply !== text.given" class="check-part"><summary>{{ copy.reply }}</summary><pre>{{ text.reply }}</pre></details>
      </template>
    </div>
    <template #footer>
      <div class="check-steps"><button type="button" class="btn btn-secondary" @click="turn(-1)"><Icon name="chevronLeft" size="sm" aria-hidden="true" />{{ copy.previous }}</button><span>{{ place + 1 }} / {{ marks.length }}</span><button type="button" class="btn btn-secondary" @click="turn(1)">{{ copy.next }}<Icon name="chevronRight" size="sm" aria-hidden="true" /></button></div>
    </template>
  </BaseDialog>
</template>
<script setup lang="ts">
import { computed } from 'vue'
import { useEventListener } from '@vueuse/core'
import type { ModelCheckDetail, ModelCheckMark } from '@/api/modelCheck'
import BaseDialog from '@/components/common/BaseDialog.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import Icon from '@/components/icons/Icon.vue'
import { fill, useCopy, word } from './messages'

const props = defineProps<{ marks: ModelCheckMark[]; detail: ModelCheckDetail | null; failed: boolean }>()
const emit = defineEmits<{ close: []; retry: [] }>()
const question = defineModel<string>('question', { required: true })
const copy = useCopy()
const place = computed(() => Math.max(0, props.marks.findIndex(mark => mark.id === question.value)))
const mark = computed(() => props.marks[place.value])
const text = computed(() => props.detail?.questions.find(entry => entry.id === mark.value?.id))
const paragraphs = computed(() => (text.value?.prompt ?? '').split(/\n\n/))
function turn(way: number) { question.value = props.marks[(place.value + way + props.marks.length) % props.marks.length]!.id }
useEventListener(document, 'keydown', event => {
  if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || (event.target as Element).closest?.('[data-table], summary, input')) return
  if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') { event.preventDefault(); turn(event.key === 'ArrowRight' ? 1 : -1) }
})
/** A finger that goes sideways turns the page; one that scrolls a wide table does not. */
let start: [number, number] | null = null
function down(event: PointerEvent) { start = event.pointerType === 'touch' && !(event.target as Element).closest('[data-table]') ? [event.clientX, event.clientY] : null }
function up(event: PointerEvent) {
  if (!start) return
  const x = event.clientX - start[0], y = event.clientY - start[1]
  start = null
  if (Math.abs(x) > 56 && Math.abs(x) > 2 * Math.abs(y)) turn(x < 0 ? 1 : -1)
}
</script>
