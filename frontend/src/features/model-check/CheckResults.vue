<template>
  <!-- What a customer sees of a week: the fingerprints, the questions, and the weeks before it. -->
  <div class="ins check" data-testid="model-check-results">
    <CheckBoard v-model:model="name" :lines="lines" :models="models" :also="also" :left="day(week.date)" />
    <div class="check-foot check-part"><button type="button" class="btn btn-secondary" aria-haspopup="dialog" :disabled="!model?.numbers" @click="behind = 'numbers'">{{ copy.allNumbers }}</button></div>
    <CheckPaper :cell="model" @open="ask" />
    <CheckWeeks :tests="past" :shown="week.id" :title="fill(copy.weeks, { n: 12 })" :note="fill(copy.questionSet, { n: week.test_version })" @choose="emit('week', $event)" />
    <p class="ins-foot check-about">{{ copy.about }}</p>
    <CheckNumbers v-if="behind === 'numbers' && model" :model="model.name" :detail="detail" :failed="failed" @close="behind = ''" @retry="read" />
    <CheckQuestion v-if="behind === 'question' && model" v-model:question="question" :marks="model.marks" :detail="detail" :failed="failed" @close="behind = ''" @retry="read" />
  </div>
</template>
<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { ModelCheckWeek } from '@/api/modelCheck'
import { lineKey, ofWeek, seen } from './board'
import CheckBoard from './CheckBoard.vue'
import CheckNumbers from './CheckNumbers.vue'
import CheckPaper from './CheckPaper.vue'
import CheckQuestion from './CheckQuestion.vue'
import CheckWeeks from './CheckWeeks.vue'
import { useDetail } from './detail'
import { fill, useCopy } from './messages'
import { day } from './shape'

const props = defineProps<{ week: ModelCheckWeek; weeks: ModelCheckWeek[] }>()
const emit = defineEmits<{ week: [id: number] }>()
/** The chosen model. Another week keeps it. */
const name = defineModel<string>('name', { required: true })
const copy = useCopy()
const models = computed(() => props.week.models.map(model => model.name))
const lines = computed(() => props.week.models.map(model => ({ key: lineKey(0, model.name), group: 0, cell: ofWeek(model) })))
const also = computed(() => seen(props.weeks.slice(0, 12)))
const model = computed(() => props.week.models.find(entry => entry.name === name.value))
const past = computed(() => props.weeks.map(week => ({ id: week.id, date: new Date(`${week.date.slice(0, 10)}T00:00`), looks: week.models.map(entry => ofWeek(entry).look) })))
// A week that did not test the chosen model shows its first one; the name of the other week comes back with that week.
watch(models, list => { if (list.length && !list.includes(name.value)) name.value = list[0]! }, { immediate: true })

/* ----- What stands behind a result */
const behind = ref<'' | 'numbers' | 'question'>('')
const question = ref('')
const { detail, failed, load } = useDetail()
const read = () => load(props.week.id, name.value)
function ask(id: string) { question.value = id; behind.value = 'question' }
watch(behind, value => { if (value) void read() })
</script>
