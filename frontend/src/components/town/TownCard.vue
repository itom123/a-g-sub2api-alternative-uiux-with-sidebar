<template>
  <!-- Usage Town on 用量与余额 (owner, 5 December: "a card on the dashboard … enter-able into the /town
       page"). The picture the town page last drew (private to this customer) beside the town's seal,
       name, rank and granary. Hidden when the town is switched off or cannot be read. -->
  <section v-if="town && town.enabled" class="card account-card ag-town-card" data-testid="town-card">
    <header class="account-section-head">
      <h3 class="account-section-title">{{ t('town.card.title') }}</h3>
      <RouterLink to="/town" class="ag-town-enter" data-testid="town-card-enter">
        {{ t('town.card.enter') }}<Icon name="arrowRight" size="sm" aria-hidden="true" />
      </RouterLink>
    </header>
    <div class="ag-town-card-body">
      <RouterLink to="/town" class="ag-town-card-picture" :aria-label="t('town.card.enter')" tabindex="-1">
        <img v-if="pictureUrl" :src="pictureUrl" :alt="t('town.card.pictureAlt', { name: town.name })" data-testid="town-card-picture" />
        <EmptyState v-else shape="plot" compact :title="town.ready ? t('town.card.noPicture') : t('town.card.founding')" />
      </RouterLink>
      <div class="ag-town-card-facts">
        <div class="ag-town-card-identity">
          <TownSeal :name="town.name || '·'" :tier="town.tier?.index ?? 0" mine :condition="town.condition" :size="39" decorative />
          <div>
            <p class="account-caption">{{ t('town.page.yours') }}</p>
            <p class="ag-town-card-name" data-testid="town-card-name">{{ town.name || t('town.card.founding') }}</p>
          </div>
        </div>
        <p v-if="town.tier" class="ag-town-line">{{ rankLine }}</p>
        <p class="ag-town-line" :data-tone="granaryTone" data-testid="town-card-granary">
          <Icon v-if="granaryIcon" :name="granaryIcon" size="sm" aria-hidden="true" />{{ granaryLine }}
        </p>
        <p v-if="keptPercent !== null" class="ag-town-line" :data-tone="keptTone" data-testid="town-card-kept">
          <Icon v-if="keptIcon" :name="keptIcon" size="sm" aria-hidden="true" />{{ t('town.card.kept', { pct: keptPercent }) }}
        </p>
        <p class="ag-town-note">{{ t('town.card.points', { amount: pointsText(town.points, locale), unit: t('town.unit') }) }}</p>
        <!-- The newest lines of the town's own journal (镇志), as the town page words them (owner, 6 December: the
             card's lower right was empty; it should show "近期事务"). -->
        <section v-if="recent.length" class="ag-town-card-log" data-testid="town-card-journal">
          <h4 class="account-caption">{{ t('town.journal.title') }}</h4>
          <ol>
            <li v-for="(line, index) in recent" :key="`recent-${index}`"><time :datetime="line.at">{{ line.when }}</time><span>{{ line.text }}</span></li>
          </ol>
        </section>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import EmptyState from '@/components/common/EmptyState.vue'
import Icon from '@/components/icons/Icon.vue'
import { getTown, getTownPicture, type Town } from '@/api/town'
import TownSeal from './TownSeal.vue'
import { formatDateTimeToMinute } from '@/utils/format'
import { journalLine, pointsText, provisionsTone, townEnabled, vitalityTone, wordsIn } from './town'

const { t, locale: i18nLocale } = useI18n()
const locale = computed(() => (String(i18nLocale.value).startsWith('zh') ? 'zh' : 'en'))
const town = ref<Town | null>(null)
const pictureUrl = ref<string | null>(null)

const rankLine = computed(() => {
  const tier = town.value?.tier
  if (!tier) return ''
  return t('town.ladder.rank', { tier: wordsIn(tier.settlement, locale.value), official: wordsIn(tier.official, locale.value), seat: t(`town.seats.${Math.max(0, Math.min(3, tier.index))}`) })
})
/** The newest journal lines the town page would show: up to six, of which the card's width shows three to six (CSS). */
const recent = computed(() =>
  (town.value?.journal ?? [])
    .map((event) => ({ at: event.at, when: formatDateTimeToMinute(event.at), text: journalLine(event, t) }))
    .filter((line): line is { at: string; when: string; text: string } => line.text !== null)
    .slice(0, 6),
)
const granaryTone = computed(() => (town.value ? provisionsTone(town.value) : 'unknown'))
const granaryIcon = computed(() => (granaryTone.value === 'crit' ? 'xCircle' : granaryTone.value === 'warn' ? 'exclamationTriangle' : null))
/** 保有, only once the town has shrunk below the size its spend has earned. */
const keptPercent = computed(() => {
  const v = town.value?.provisions.vitality
  return v === undefined || !Number.isFinite(v) || v >= 0.98 || !town.value?.provisions.until ? null : Math.round(Math.max(0, v) * 100)
})
const keptTone = computed(() => (town.value ? vitalityTone(town.value) : 'unknown'))
const keptIcon = computed(() => (keptTone.value === 'crit' ? 'xCircle' : keptTone.value === 'warn' ? 'exclamationTriangle' : null))
const granaryLine = computed(() => {
  const p = town.value?.provisions
  if (!p) return ''
  if (p.famineDays > 0) return t('town.card.starving', { days: Math.ceil(p.famineDays) })
  if (p.daysLeft <= 0) return t('town.provisions.never')
  return t('town.card.provisions', { days: Math.floor(p.daysLeft) })
})


onMounted(async () => {
  try {
    town.value = await getTown()
    townEnabled.value = town.value.enabled
    if (town.value.enabled && town.value.picture) {
      const picture = await getTownPicture()
      if (picture) pictureUrl.value = URL.createObjectURL(picture)
    }
  } catch {
    town.value = null
  }
})
onBeforeUnmount(() => {
  if (pictureUrl.value) URL.revokeObjectURL(pictureUrl.value)
})
</script>
