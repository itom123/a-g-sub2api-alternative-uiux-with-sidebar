<template>
  <!-- What stands behind one result: every question with its answer, and the numbers that were compared. -->
  <SetSection class="ins check-detail" :title="model.name" bare tabindex="-1" data-testid="model-check-detail">
    <ViewTabs v-model="part" :tabs="tabs" :label="copy.questions" :id-base="uid" />
    <div :id="`${uid}-panel-${part}`" role="tabpanel" :aria-labelledby="`${uid}-tab-${part}`" :aria-busy="loading || undefined">
      <EmptyState v-if="failed" role="alert" :title="copy.detailFailed" retry @retry="load" />
      <template v-else-if="part === 'questions'">
        <div class="check-tape" role="tablist" :aria-label="copy.tabQuestions" @keydown="navigateOptions">
          <button v-for="mark in model.marks" :id="`${uid}-mark-${mark.id}`" :key="mark.id" type="button" role="tab" :aria-selected="mark.id === shown?.id" :aria-controls="`${uid}-question`" :tabindex="mark.id === shown?.id ? 0 : -1" @click="question = mark.id"><i class="check-hole" :data-state="mark.state" aria-hidden="true" /><span>{{ word(copy.names, mark.id) }}<span class="sr-only">, {{ copy.states[mark.state] }}</span></span></button>
        </div>
        <div :id="`${uid}-question`" class="ag-rooms check-rooms" style="--ag-rooms: 2" data-stack role="tabpanel" :aria-labelledby="shown && `${uid}-mark-${shown.id}`">
          <template v-if="detail && text">
            <div><h4>{{ copy.question }}</h4><pre>{{ text.prompt }}</pre></div>
            <div>
              <template v-if="text.state === 'none'"><p class="check-reading">{{ word(copy.reasons, text.reason ?? 'no_answer') }} {{ copy.notWrong }}</p></template>
              <template v-else><h4>{{ copy.given }}</h4><pre :data-state="text.state">{{ text.given || '–' }}</pre></template>
              <h4>{{ copy.want }}</h4><pre>{{ text.want }}</pre>
              <p v-if="text.seconds" class="check-line">{{ fill(copy.used, { seconds: Math.round(text.seconds), output: text.output_tokens ?? 0 }) }} · {{ text.thinking_tokens == null ? copy.thinkingUnknown : fill(copy.thinking, { n: text.thinking_tokens }) }}</p>
              <details v-if="text.reply && text.reply !== text.given"><summary>{{ copy.reply }}</summary><pre>{{ text.reply }}</pre></details>
            </div>
          </template>
          <template v-else><div v-for="room in 2" :key="room" class="check-waiting" aria-hidden="true"><span v-for="row in 6" :key="row" class="ag-waiting" /></div></template>
        </div>
      </template>
      <EmptyState v-else-if="detail && !detail.replies.length" :title="copy.noNumbers" />
      <div v-else class="ag-rooms check-rooms" style="--ag-rooms: 3" data-stack>
        <template v-if="!detail"><div v-for="room in 3" :key="room" class="check-waiting" aria-hidden="true"><span v-for="row in 6" :key="row" class="ag-waiting" /></div></template>
        <div v-for="(reply, place) in detail?.replies" :key="place"><h4>{{ fill(copy.round, { round: reply.round, n: reply.numbers.length, asked: reply.asked }) }}<template v-if="!reply.counts"> · {{ copy.discarded }}</template></h4><p class="check-numbers">{{ reply.numbers.join(' ') }}</p></div>
      </div>
    </div>
  </SetSection>
</template>
<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue'
import { getModelCheckDetail, type ModelCheckDetail, type ModelCheckWeekModel } from '@/api/modelCheck'
import EmptyState from '@/components/common/EmptyState.vue'
import SetSection from '@/components/common/SetSection.vue'
import ViewTabs from '@/components/common/ViewTabs.vue'
import { navigateOptions } from '@/utils/optionNavigation'
import { fill, useCopy, word } from './messages'

const props = defineProps<{ week: number; model: ModelCheckWeekModel }>()
/** `ready`: the answers are there, and the section has its height. */
const emit = defineEmits<{ ready: [] }>()
const question = defineModel<string>('question', { required: true })
const copy = useCopy()
const uid = useId()
const part = ref<'questions' | 'numbers'>('questions')
const tabs = computed(() => [{ value: 'questions' as const, label: copy.value.tabQuestions }, { value: 'numbers' as const, label: copy.value.tabNumbers }])
const detail = ref<ModelCheckDetail | null>(null)
const loading = ref(false)
const failed = ref(false)
const shown = computed(() => props.model.marks.find(mark => mark.id === question.value) ?? props.model.marks[0])
const text = computed(() => detail.value?.questions.find(entry => entry.id === shown.value?.id))
watch(question, () => { part.value = 'questions' })

const read = new Map<string, ModelCheckDetail>()
async function load() {
  const key = `${props.week}/${props.model.name}`
  detail.value = read.get(key) ?? null
  failed.value = false
  if (detail.value) { emit('ready'); return }
  loading.value = true
  try {
    const answer = await getModelCheckDetail(props.week, props.model.name)
    read.set(key, answer)
    if (key === `${props.week}/${props.model.name}`) detail.value = answer
  } catch {
    if (key === `${props.week}/${props.model.name}`) failed.value = true
  } finally { loading.value = false; emit('ready') }
}
watch(() => [props.week, props.model.name], load, { immediate: true })
</script>
