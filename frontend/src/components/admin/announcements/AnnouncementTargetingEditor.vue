<template>
  <!-- Who sees it: everyone, or whoever meets one of the groups. Inside a group every line has to hold. -->
  <SetSection :title="t('admin.announcements.form.targetingMode')">
    <div class="ag-segmented ag-wide w-full" role="group" :aria-label="t('admin.announcements.form.targetingMode')">
      <button type="button" data-targeting-mode="all" :aria-pressed="mode === 'all'" @click="setMode('all')">
        {{ t('admin.announcements.form.targetingAll') }}
      </button>
      <button type="button" data-targeting-mode="custom" :aria-pressed="mode === 'custom'" @click="setMode('custom')">
        {{ t('admin.announcements.form.targetingCustom') }}
      </button>
    </div>
  </SetSection>

  <template v-if="mode === 'custom'">
    <SetSection
      v-for="(group, groupIndex) in anyOf"
      :key="groupIndex"
      bare
      :title="t('admin.announcements.form.conditionGroup', { index: groupIndex + 1 })"
    >
      <template #right>
        <button
          type="button"
          class="btn btn-secondary"
          :aria-label="`${t('common.delete')} ${t('admin.announcements.form.conditionGroup', { index: groupIndex + 1 })}`"
          @click="removeOrGroup(groupIndex)"
        >
          {{ t('common.delete') }}
        </button>
      </template>
      <div class="ag-sections">
        <template v-for="(cond, condIndex) in (group.all_of || [])" :key="condIndex">
          <!-- One condition is one band on the quarter lines: what, how, how much, away with it. -->
          <div class="ag-tool-band targeting-line" :data-type="cond.type" role="group" :aria-label="t('admin.announcements.form.conditionLine', { index: condIndex + 1 })">
            <div class="ag-tool-room">
              <Select
                :aria-label="t('admin.announcements.form.conditionType')"
                :model-value="cond.type"
                :options="conditionTypeOptions"
                @update:model-value="(v) => setConditionType(groupIndex, condIndex, v as any)"
              />
              <Select
                v-if="cond.type !== 'subscription'"
                :aria-label="t('admin.announcements.form.operator')"
                :model-value="cond.operator"
                :options="balanceOperatorOptions"
                @update:model-value="(v) => setOperator(groupIndex, condIndex, v as any)"
              />
            </div>
            <p v-if="cond.type === 'subscription'" class="targeting-count">
              {{ t('admin.announcements.form.selectedPackages', { count: chosenPackages(groupIndex, condIndex) }, chosenPackages(groupIndex, condIndex)) }}
            </p>
            <div class="ag-tool-room">
              <div v-if="cond.type !== 'subscription'" class="relative">
                <span class="absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true">¥</span>
                <CurrencyInput
                  :aria-label="t('admin.announcements.form.balanceValue')"
                  :title="t('admin.announcements.form.balanceValue')"
                  :model-value="String(cond.value ?? '')"
                  type="number"
                  step="any"
                  class="input"
                  @update:model-value="(v) => setBalanceValue(groupIndex, condIndex, String(v))"
                />
              </div>
              <button
                type="button"
                class="btn btn-secondary"
                :aria-label="`${t('common.delete')} ${t('admin.announcements.form.conditionLine', { index: condIndex + 1 })}`"
                @click="removeAndCondition(groupIndex, condIndex)"
              >
                {{ t('common.delete') }}
              </button>
            </div>
          </div>
          <div v-if="cond.type === 'subscription'" class="ag-form">
            <GroupSelector
              v-model="subscriptionSelections[groupIndex][condIndex]"
              class="ag-wide"
              role="group"
              :aria-label="t('admin.announcements.form.conditionSubscription')"
              hide-label
              :groups="groups"
            />
          </div>
        </template>
      </div>
      <template #foot>
        <button
          type="button"
          class="btn btn-secondary"
          :disabled="(group.all_of?.length || 0) >= 50"
          @click="addAndCondition(groupIndex)"
        >
          {{ t('admin.announcements.form.addAndCondition') }}
        </button>
      </template>
    </SetSection>

    <div v-if="validationError" class="ag-bulk-count" role="alert">
      <span class="badge badge-warning">{{ validationError }}</span>
    </div>
    <div class="ag-tool-room">
      <button type="button" class="btn btn-secondary" :disabled="anyOf.length >= 50" @click="addOrGroup">
        {{ t('admin.announcements.form.addOrGroup') }}
      </button>
    </div>
  </template>
</template>

<script setup lang="ts">
import { computed, reactive, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import type {
  AdminGroup,
  AnnouncementTargeting,
  AnnouncementCondition,
  AnnouncementConditionGroup,
  AnnouncementConditionType,
  AnnouncementOperator
} from '@/types'

import Select from '@/components/common/Select.vue'
import SetSection from '@/components/common/SetSection.vue'
import GroupSelector from '@/components/common/GroupSelector.vue'
import CurrencyInput from '@/components/common/CurrencyInput.vue'

const { t } = useI18n()

const props = defineProps<{
  modelValue: AnnouncementTargeting
  groups: AdminGroup[]
}>()

const emit = defineEmits<{
  (e: 'update:modelValue', value: AnnouncementTargeting): void
}>()

const anyOf = computed(() => props.modelValue?.any_of ?? [])

type Mode = 'all' | 'custom'
const mode = computed<Mode>(() => (anyOf.value.length === 0 ? 'all' : 'custom'))

const conditionTypeOptions = computed(() => [
  { value: 'subscription', label: t('admin.announcements.form.conditionSubscription') },
  { value: 'balance', label: t('admin.announcements.form.conditionBalance') }
])

const balanceOperatorOptions = computed(() => [
  { value: 'gt', label: t('admin.announcements.operators.gt') },
  { value: 'gte', label: t('admin.announcements.operators.gte') },
  { value: 'lt', label: t('admin.announcements.operators.lt') },
  { value: 'lte', label: t('admin.announcements.operators.lte') },
  { value: 'eq', label: t('admin.announcements.operators.eq') }
])

function setMode(next: Mode) {
  if (next === 'all') {
    emit('update:modelValue', { any_of: [] })
    return
  }
  if (anyOf.value.length === 0) {
    emit('update:modelValue', { any_of: [{ all_of: [defaultSubscriptionCondition()] }] })
  }
}

function defaultSubscriptionCondition(): AnnouncementCondition {
  return {
    type: 'subscription' as AnnouncementConditionType,
    operator: 'in' as AnnouncementOperator,
    group_ids: []
  }
}

function defaultBalanceCondition(): AnnouncementCondition {
  return {
    type: 'balance' as AnnouncementConditionType,
    operator: 'gte' as AnnouncementOperator,
    value: 0
  }
}

type TargetingDraft = {
  any_of: AnnouncementConditionGroup[]
}

function updateTargeting(mutator: (draft: TargetingDraft) => void) {
  const draft: TargetingDraft = JSON.parse(JSON.stringify(props.modelValue ?? { any_of: [] }))
  if (!draft.any_of) draft.any_of = []
  mutator(draft)
  emit('update:modelValue', draft)
}

function addOrGroup() {
  updateTargeting((draft) => {
    if (draft.any_of.length >= 50) return
    draft.any_of.push({ all_of: [defaultSubscriptionCondition()] })
  })
}

function removeOrGroup(groupIndex: number) {
  updateTargeting((draft) => {
    draft.any_of.splice(groupIndex, 1)
  })
}

function addAndCondition(groupIndex: number) {
  updateTargeting((draft) => {
    const group = draft.any_of[groupIndex]
    if (!group.all_of) group.all_of = []
    if (group.all_of.length >= 50) return
    group.all_of.push(defaultSubscriptionCondition())
  })
}

function removeAndCondition(groupIndex: number, condIndex: number) {
  updateTargeting((draft) => {
    const group = draft.any_of[groupIndex]
    if (!group?.all_of) return
    group.all_of.splice(condIndex, 1)
  })
}

function setConditionType(groupIndex: number, condIndex: number, nextType: AnnouncementConditionType) {
  updateTargeting((draft) => {
    const group = draft.any_of[groupIndex]
    if (!group?.all_of) return

    if (nextType === 'subscription') {
      group.all_of[condIndex] = defaultSubscriptionCondition()
    } else {
      group.all_of[condIndex] = defaultBalanceCondition()
    }
  })
}

function setOperator(groupIndex: number, condIndex: number, op: AnnouncementOperator) {
  updateTargeting((draft) => {
    const group = draft.any_of[groupIndex]
    if (!group?.all_of) return

    const cond = group.all_of[condIndex]
    if (!cond) return

    cond.operator = op
  })
}

function setBalanceValue(groupIndex: number, condIndex: number, raw: string) {
  const n = raw === '' ? 0 : Number(raw)
  updateTargeting((draft) => {
    const group = draft.any_of[groupIndex]
    if (!group?.all_of) return

    const cond = group.all_of[condIndex]
    if (!cond) return

    cond.value = Number.isFinite(n) ? n : 0
  })
}

// We keep group_ids selection in a parallel reactive map because GroupSelector is numeric list.
// Then we mirror it back to targeting.group_ids via a watcher.
const subscriptionSelections = reactive<Record<number, Record<number, number[]>>>({})

function chosenPackages(groupIndex: number, condIndex: number) {
  return subscriptionSelections[groupIndex]?.[condIndex]?.length ?? 0
}

function ensureSelectionPath(groupIndex: number, condIndex: number) {
  if (!subscriptionSelections[groupIndex]) subscriptionSelections[groupIndex] = {}
  if (!subscriptionSelections[groupIndex][condIndex]) subscriptionSelections[groupIndex][condIndex] = []
}

// Sync from modelValue to subscriptionSelections (one-way: model -> local state)
watch(
  () => props.modelValue,
  (v) => {
    const groups = v?.any_of ?? []
    for (let gi = 0; gi < groups.length; gi++) {
      const allOf = groups[gi]?.all_of ?? []
      for (let ci = 0; ci < allOf.length; ci++) {
        const c = allOf[ci]
        if (c?.type === 'subscription') {
          ensureSelectionPath(gi, ci)
          // Only update if different to avoid triggering unnecessary updates
          const newIds = (c.group_ids ?? []).slice()
          const currentIds = subscriptionSelections[gi]?.[ci] ?? []
          if (JSON.stringify(newIds.sort()) !== JSON.stringify(currentIds.sort())) {
            subscriptionSelections[gi][ci] = newIds
          }
        }
      }
    }
  },
  { immediate: true }
)

// Sync from subscriptionSelections to modelValue (one-way: local state -> model)
// Use a debounced approach to avoid infinite loops
let syncTimeout: ReturnType<typeof setTimeout> | null = null
watch(
  () => subscriptionSelections,
  () => {
    // Debounce the sync to avoid rapid fire updates
    if (syncTimeout) clearTimeout(syncTimeout)

    syncTimeout = setTimeout(() => {
      // Build the new targeting state
      const newTargeting: TargetingDraft = JSON.parse(JSON.stringify(props.modelValue ?? { any_of: [] }))
      if (!newTargeting.any_of) newTargeting.any_of = []

      const groups = newTargeting.any_of ?? []
      for (let gi = 0; gi < groups.length; gi++) {
        const allOf = groups[gi]?.all_of ?? []
        for (let ci = 0; ci < allOf.length; ci++) {
          const c = allOf[ci]
          if (c?.type === 'subscription') {
            ensureSelectionPath(gi, ci)
            c.operator = 'in' as AnnouncementOperator
            c.group_ids = (subscriptionSelections[gi]?.[ci] ?? []).slice()
          }
        }
      }

      // Only emit if there's an actual change (deep comparison)
      if (JSON.stringify(props.modelValue) !== JSON.stringify(newTargeting)) {
        emit('update:modelValue', newTargeting)
      }
    }, 0)
  },
  { deep: true }
)

const validationError = computed(() => {
  if (mode.value !== 'custom') return ''

  const groups = anyOf.value
  if (groups.length === 0) return t('admin.announcements.form.addOrGroup')

  if (groups.length > 50) return 'any_of > 50'

  for (const g of groups) {
    const allOf = g?.all_of ?? []
    if (allOf.length === 0) return t('admin.announcements.form.addAndCondition')
    if (allOf.length > 50) return 'all_of > 50'

    for (const c of allOf) {
      if (c.type === 'subscription') {
        if (!c.group_ids || c.group_ids.length === 0) return t('admin.announcements.form.selectPackages')
      }
    }
  }

  return ''
})
</script>

<style scoped>
/* Quarters, like the group's own title above: what stands in the first, away with it in the last, whatever is asked between.
   A dialog keeps its halves where a page's toolbar already stacks; on a phone a line stands in halves and the ticks below
   say how many. */
.targeting-line { grid-template-columns: repeat(2, minmax(0, 1fr)); }
.targeting-line[data-type='subscription'] { grid-template-columns: calc((100% - 3px) / 4) minmax(0, 1fr) calc((100% - 3px) / 4); }
.targeting-count { display: grid; place-items: center; min-height: var(--ag-band); margin: 0; background: var(--ag-paper); }
@media (max-width: 639px) {
  .targeting-line[data-type='balance'] { grid-template-columns: minmax(0, 1fr); }
  .targeting-line[data-type='subscription'] { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .targeting-count { display: none; }
}
</style>
