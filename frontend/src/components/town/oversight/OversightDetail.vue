<template>
  <!-- One customer's town, read-only (ag-system.css §24). Beside the ledger on a wide screen; on a phone it takes the
       page, with a bar to go back to the list or step to the next town, so a chosen town reads at once. -->
  <section ref="root" class="card ag-reader" :data-mode="mode" :aria-busy="loading" aria-labelledby="ag-reader-title" data-testid="town-reader" tabindex="-1">
    <div v-if="mode === 'page'" class="ag-reader-bar">
      <button type="button" class="ag-reader-back" data-testid="reader-back" @click="emit('close')"><Icon name="chevronLeft" size="sm" aria-hidden="true" />{{ t('town.oversight.back') }}</button>
      <span v-if="position" class="ag-reader-position">{{ position }}</span>
      <span class="ag-reader-steps">
        <button type="button" class="btn btn-secondary btn-sm btn-icon" :disabled="!canStep.previous" :aria-label="t('town.oversight.previousTown')" :title="t('town.oversight.previousTown')" data-testid="reader-previous" @click="emit('step', -1)"><Icon name="chevronUp" size="sm" aria-hidden="true" /></button>
        <button type="button" class="btn btn-secondary btn-sm btn-icon" :disabled="!canStep.next" :aria-label="t('town.oversight.nextTown')" :title="t('town.oversight.nextTown')" data-testid="reader-next" @click="emit('step', 1)"><Icon name="chevronDown" size="sm" aria-hidden="true" /></button>
      </span>
    </div>

    <header class="ag-reader-head">
      <TownSeal v-if="name" :name="name" :tier="tierIndex" :condition="condition" :size="50" decorative />
      <i v-else class="ag-ledger-noseal ag-reader-noseal" aria-hidden="true" />
      <div class="ag-reader-names">
        <h2 id="ag-reader-title" class="ag-reader-title">{{ name || t('town.oversight.unfounded') }}</h2>
        <p class="ag-reader-email" data-testid="reader-email">{{ email }}</p>
        <p class="ag-reader-meta">
          <span v-if="tierText">{{ tierText }}</span>
          <span v-if="officialText">{{ officialText }}</span>
          <span v-if="condition" class="ag-ledger-condition" :data-tone="conditionTone(condition)"><Icon v-if="conditionIcon(condition)" :name="conditionIcon(condition)!" size="xs" aria-hidden="true" />{{ t(`town.status.${condition}`) }}</span>
        </p>
      </div>
      <button v-if="mode === 'side'" type="button" class="btn btn-secondary btn-sm btn-icon ag-reader-close" :aria-label="t('town.oversight.close')" :title="t('town.oversight.close')" data-testid="reader-close" @click="emit('close')"><Icon name="x" size="sm" aria-hidden="true" /></button>
    </header>

    <p class="ag-reader-note">{{ t('town.oversight.readOnly') }}<template v-if="settled"> · {{ t('town.oversight.settledAt', { when: settled }) }}</template></p>
    <p v-if="place === 'outside'" class="ag-reader-notice" data-testid="reader-outside"><Icon name="infoCircle" size="sm" aria-hidden="true" /><span>{{ t('town.oversight.outside') }}</span><button type="button" class="ag-reader-link" @click="emit('close')">{{ t('town.oversight.clearSelection') }}</button></p>
    <p v-if="place === 'missing'" class="ag-reader-notice" data-tone="warn" role="alert" data-testid="reader-missing"><Icon name="exclamationTriangle" size="sm" aria-hidden="true" /><span>{{ t('town.oversight.missing', { id: selectedId }) }}</span><button type="button" class="ag-reader-link" @click="emit('close')">{{ t('town.oversight.clearSelection') }}</button></p>
    <p v-else-if="error" class="ag-reader-notice" data-tone="warn" role="alert"><Icon name="exclamationTriangle" size="sm" aria-hidden="true" /><span>{{ t('town.oversight.failed') }}</span><button type="button" class="ag-reader-link" @click="emit('retry')">{{ t('town.oversight.retry') }}</button></p>

    <template v-if="place !== 'missing'">
      <dl class="ag-reader-figures" data-testid="reader-figures">
        <div><dt>{{ t('town.oversight.lifetime') }}</dt><dd>{{ town ? shortCount(town.points, locale) : entryPoints }}</dd></div>
        <div><dt>{{ t('town.oversight.today') }}</dt><dd>{{ town ? (town.pointsToday > 0 ? `+${shortCount(town.pointsToday, locale)}` : '0') : '—' }}</dd></div>
        <div><dt>{{ t('town.oversight.homesLabel') }}</dt><dd>{{ homesText }}</dd></div>
        <div :data-tone="granaryTone"><dt>{{ t('town.provisions.title') }}</dt><dd><Icon v-if="granaryTone === 'crit' || granaryTone === 'warn'" :name="granaryTone === 'crit' ? 'xCircle' : 'exclamationTriangle'" size="xs" aria-hidden="true" />{{ granaryText }}</dd></div>
      </dl>

      <!-- A block wrapper: a grid row sizes a 16:10 stage from its (absolutely placed) canvas, not from its ratio. -->
      <div class="ag-reader-stage">
        <TownViewer v-if="save && town?.ready" :key="selectedId ?? 0" :save="save" :weather="town.weather?.today" :locale="locale" :label="name || t('town.oversight.unfounded')" />
        <div v-else class="ag-reader-stage-empty"><EmptyState shape="plot" compact :title="loading ? t('town.page.drawing') : town && !town.ready ? t('town.oversight.unfounded') : t('town.oversight.noPicture')" /></div>
      </div>

      <div v-if="town?.ready" class="ag-reader-readings">
        <div class="ag-reader-reading">
          <p><span>{{ t('town.ladder.progress') }}</span><b>{{ progressText }}</b></p>
          <OpsMeter size="sm" :value="progress" :scale="ladderScale" :label="t('town.ladder.progress')" :value-text="`${progress}%`" />
        </div>
        <div class="ag-reader-reading" :data-tone="granaryTone">
          <p><span>{{ t('town.provisions.title') }}</span><b>{{ granaryText }}</b></p>
          <OpsMeter size="sm" :value="granaryPercent" :tone="granaryTone" :label="t('town.provisions.title')" :value-text="granaryText" />
        </div>
        <div v-if="vitality !== null" class="ag-reader-reading">
          <p><span>{{ t('town.vitality.title') }}</span><b>{{ vitality }}%</b></p>
          <OpsMeter size="sm" :value="vitality" :tone="vitalityToneNow" :ticks="[40, 85]" :label="t('town.vitality.title')" :value-text="`${vitality}%`" />
        </div>
      </div>
      <TownProsperity v-if="town?.prosperity" :value="town.prosperity" :locale="locale" />
      <section v-if="town?.ready" class="ag-reader-journal" :aria-label="t('town.oversight.journal')">
        <h3 class="ag-county-caption">{{ t('town.oversight.journal') }}</h3>
        <ol v-if="journal.length" class="ag-town-log">
          <li v-for="line in journal" :key="line.key"><time :datetime="line.at">{{ line.when }}</time><span>{{ line.text }}</span></li>
        </ol>
        <p v-else class="ag-reader-note">{{ t('town.oversight.journalEmpty') }}</p>
      </section>
    </template>
  </section>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import OpsMeter from '@/views/admin/ops/components/OpsMeter.vue'
import TownSeal from '@/components/town/TownSeal.vue'
import TownViewer from '@/components/town/TownViewer.vue'
import TownProsperity from '@/components/town/TownProsperity.vue'
import type { AdminTownEntry } from '@/api/town'
import type { AdminTownDetail } from '@/api/townOversight'
import { journalLine, provisionsTone, temperWords, vitalityTone, wordsIn } from '@/components/town/town'
import { conditionIcon, conditionTone, shortCount, sinceText, type SelectionPlace } from './oversight'

const props = defineProps<{
  selectedId: number | null
  /** The selected customer's row, when the page on screen lists it. */
  entry: AdminTownEntry | null
  town: AdminTownDetail | null
  save: string
  place: SelectionPlace
  loading?: boolean
  error?: boolean
  /** 'side': beside the ledger; 'page': the whole page on a phone. */
  mode: 'side' | 'page'
  position?: string
  canStep: { previous: boolean; next: boolean }
  now: number
}>()
const emit = defineEmits<{ close: []; step: [step: -1 | 1]; retry: [] }>()
const { t, locale: language } = useI18n()
const locale = computed<'zh' | 'en'>(() => (language.value.startsWith('zh') ? 'zh' : 'en'))
const root = ref<HTMLElement | null>(null)
defineExpose({ focus: () => root.value?.focus({ preventScroll: true }), element: root })

// The detail's own reading wins: it is newer than the row and also names a customer the page no longer lists.
const name = computed(() => props.town?.name || props.entry?.name || '')
const email = computed(() => props.town?.customer?.email || props.entry?.email || '')
const condition = computed(() => props.town?.condition || (props.entry?.ready ? props.entry.condition : undefined))
const tierIndex = computed(() => props.town?.tier?.index ?? props.entry?.tier ?? 0)
const tierText = computed(() => (props.town?.tier ? wordsIn(props.town.tier.settlement, locale.value) : props.entry?.ready ? t(`town.tiers.${Math.max(0, Math.min(11, props.entry.tier))}.settlement`) : ''))
const officialText = computed(() => {
  const official = props.town?.official
  const tier = props.town?.tier
  if (!official || !tier) return ''
  const temper = temperWords(official.temperament, t, locale.value === 'zh' ? official.zh : official.en).label
  return temper ? `${wordsIn(tier.official, locale.value)}（${temper}）` : wordsIn(tier.official, locale.value)
})
const entryPoints = computed(() => (props.entry ? shortCount(props.entry.points, locale.value) : '—'))
const settled = computed(() => sinceText(props.town?.updatedAt ?? props.entry?.updatedAt, props.now, locale.value))
const homesText = computed(() => {
  const built = props.town?.growth?.builtHomes ?? props.town?.summary?.homes ?? props.entry?.summary?.homes
  const earned = props.town?.growth?.earnedHomes
  if (built === undefined) return '—'
  return earned !== undefined && earned > built ? `${shortCount(built, locale.value)} / ${shortCount(earned, locale.value)}` : shortCount(built, locale.value)
})

const progress = computed(() => Math.round(Math.max(0, Math.min(1, props.town?.progress ?? 0)) * 100))
const ladderScale = computed(() => {
  const here = props.town?.tier ? wordsIn(props.town.tier.settlement, locale.value) : ''
  const next = props.town?.next ? wordsIn(props.town.next.settlement, locale.value) : ''
  return [{ at: 0, label: here }, { at: 100, label: next }].filter((mark) => mark.label)
})
const progressText = computed(() => {
  const town = props.town
  if (!town?.next) return t('town.ladder.top')
  return t('town.oversight.toNext', { amount: shortCount(Math.max(0, Math.ceil(town.next.from - town.points)), locale.value), tier: wordsIn(town.next.settlement, locale.value) })
})
const granaryTone = computed(() => (props.town?.ready ? provisionsTone(props.town) : 'unknown'))
const granaryText = computed(() => {
  const p = props.town?.provisions
  if (!props.town?.ready || !p) return '—'
  if (p.famineDays > 0) return t('town.oversight.starving', { days: Math.round(p.famineDays) })
  if (!p.until) return t('town.oversight.notStarted')
  return t('town.oversight.days', { days: Math.max(0, Math.floor(p.daysLeft)) })
})
const granaryPercent = computed(() => {
  const p = props.town?.provisions
  if (!p) return 0
  const full = p.granaryCap && p.granaryCap > 0 && p.granary !== undefined ? p.granary / p.granaryCap : p.daysLeft / 120
  return Math.max(0, Math.min(100, full * 100))
})
const vitality = computed(() => {
  const v = props.town?.provisions?.vitality
  return v === undefined || !Number.isFinite(v) ? null : Math.round(Math.max(0, Math.min(1, v)) * 100)
})
const vitalityToneNow = computed(() => (props.town ? vitalityTone(props.town) : 'unknown'))
const journal = computed(() => (props.town?.journal ?? [])
  .map((event, index) => ({ key: `${event.at}-${index}`, at: event.at, when: sinceText(event.at, props.now, locale.value), text: journalLine(event, t) }))
  .filter((line): line is { key: string; at: string; when: string; text: string } => Boolean(line.text))
  .slice(0, 6))
</script>
