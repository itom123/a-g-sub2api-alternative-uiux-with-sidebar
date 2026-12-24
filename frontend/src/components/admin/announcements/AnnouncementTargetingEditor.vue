<template>
  <!-- Who sees it: everyone, or whoever meets one of the groups. Inside a group every line has to hold. -->
  <component :is="untitled ? 'div' : SetSection" :class="{ 'targeting-mode': untitled }" :title="untitled ? undefined : t('admin.announcements.form.targetingMode')">
    <div ref="modeRow" class="ag-segmented ag-wide w-full" role="group" :aria-label="t('admin.announcements.form.targetingMode')">
      <button type="button" data-targeting-mode="all" :aria-pressed="mode === 'all'" @click="setMode('all')">
        {{ t('admin.announcements.form.targetingAll') }}
      </button>
      <button type="button" data-targeting-mode="custom" :aria-pressed="mode === 'custom'" @click="setMode('custom')">
        {{ t('admin.announcements.form.targetingCustom') }}
      </button>
    </div>
  </component>

  <template v-if="mode === 'custom'">
    <SetSection
      v-for="(group, groupIndex) in anyOf"
      :key="groupIndex"
      :title="t('admin.announcements.form.conditionGroup', { index: groupIndex + 1 })"
    >
      <!-- The only group cannot be taken away: without rules the announcement would go to everyone. That is its own choice. -->
      <template v-if="anyOf.length > 1" #right>
        <button
          type="button"
          class="btn btn-secondary ag-title-mark targeting-remove"
          :aria-label="`${t('common.delete')} ${t('admin.announcements.form.conditionGroup', { index: groupIndex + 1 })}`"
          :title="t('common.delete')"
          @click="removeOrGroup(groupIndex)"
        >
          <Icon name="trash" size="md" aria-hidden="true" />
        </button>
      </template>
      <!-- One condition is one line of free fields: what, how, how much, away with it. The accounts and the packages to
           choose hang under their line. -->
      <div
        v-for="(cond, condIndex) in (group.all_of || [])"
        :key="condIndex"
        class="ag-wide targeting-line"
        :data-type="cond.type"
        role="group"
        :aria-label="t('admin.announcements.form.conditionLine', { index: condIndex + 1 })"
      >
        <Select
          :aria-label="t('admin.announcements.form.conditionType')"
          :model-value="cond.type"
          :options="conditionTypeOptions"
          :searchable="false"
          data-test="condition-type"
          @update:model-value="(v) => setConditionType(groupIndex, condIndex, v as AnnouncementConditionType)"
        />
        <Select
          :aria-label="t('admin.announcements.form.operator')"
          :model-value="cond.operator"
          :options="operatorOptions(cond.type)"
          :searchable="false"
          @update:model-value="(v) => patchCondition(groupIndex, condIndex, { operator: v as AnnouncementOperator })"
        />
        <MoneyField
          v-if="kindOf(cond) === 'money'"
          :aria-label="conditionName(cond.type)"
          :model-value="String(cond.value ?? '')"
          step="any"
          @update:model-value="(v) => setNumber(groupIndex, condIndex, v)"
        />
        <input
          v-else-if="kindOf(cond) === 'days'"
          type="number"
          min="0"
          max="36500"
          step="1"
          class="input"
          :aria-label="conditionName(cond.type)"
          :value="cond.value ?? 0"
          @input="setNumber(groupIndex, condIndex, ($event.target as HTMLInputElement).value)"
        />
        <DomainField
          v-else-if="kindOf(cond) === 'domains'"
          :aria-label="conditionName(cond.type)"
          :model-value="cond.values ?? []"
          @update:model-value="(values) => patchCondition(groupIndex, condIndex, { values })"
        />
        <Select
          v-else-if="kindOf(cond) === 'role'"
          :aria-label="conditionName(cond.type)"
          :model-value="cond.values?.[0] ?? 'user'"
          :options="roleOptions"
          :searchable="false"
          @update:model-value="(v) => patchCondition(groupIndex, condIndex, { values: [String(v)] })"
        />
        <p v-else class="targeting-count">
          {{ kindOf(cond) === 'users'
            ? t('bulk.audience.chosenUsers', { count: cond.user_ids?.length ?? 0 }, cond.user_ids?.length ?? 0)
            : t('admin.announcements.form.selectedPackages', { count: cond.group_ids?.length ?? 0 }, cond.group_ids?.length ?? 0) }}
        </p>
        <button
          type="button"
          class="btn btn-secondary targeting-remove"
          :aria-label="`${t('common.delete')} ${t('admin.announcements.form.conditionLine', { index: condIndex + 1 })}`"
          :title="t('common.delete')"
          @click="removeAndCondition(groupIndex, condIndex)"
        >
          <Icon name="trash" size="md" aria-hidden="true" />
        </button>
        <UserPicker
          v-if="kindOf(cond) === 'users'"
          class="targeting-packages"
          role="group"
          :aria-label="conditionName(cond.type)"
          :model-value="cond.user_ids ?? []"
          @update:model-value="(ids) => patchCondition(groupIndex, condIndex, { user_ids: ids })"
        />
        <GroupSelector
          v-else-if="kindOf(cond) === 'groups'"
          class="targeting-packages"
          role="group"
          :aria-label="t('admin.announcements.form.conditionSubscription')"
          hide-label
          :groups="groups"
          :model-value="cond.group_ids ?? []"
          @update:model-value="(ids) => patchCondition(groupIndex, condIndex, { group_ids: ids })"
        />
      </div>
      <template #foot>
        <button
          type="button"
          class="btn btn-secondary targeting-add"
          :disabled="(group.all_of?.length || 0) >= 50"
          @click="addAndCondition(groupIndex)"
        >
          {{ t('admin.announcements.form.addAndCondition') }}
        </button>
      </template>
    </SetSection>

    <!-- Another group, like another line in a group: a free button on the axis. -->
    <div class="ag-floor">
      <button type="button" class="btn btn-secondary targeting-add" :disabled="anyOf.length >= 50" @click="addOrGroup">
        {{ t('admin.announcements.form.addOrGroup') }}
      </button>
    </div>
    <!-- What is still missing, or whom the rules reach now. -->
    <div class="ag-bulk-count" role="status" data-test="targeting-reach">
      <!-- Plain until the reader tries to save: nothing is wrong with rules that are still being written. -->
      <span v-if="problem" :class="tried ? 'badge badge-warning' : 'targeting-missing'">{{ t(`bulk.audience.problems.${problem}`) }}</span>
      <template v-else-if="reach">{{ t('bulk.audience.reach', { matched: reach.matched, total: reach.total }) }}</template>
      <template v-else>{{ t(reachFailed ? 'bulk.audience.reachFailed' : 'common.loading') }}</template>
    </div>
  </template>
</template>

<script setup lang="ts">
import { computed, nextTick, onUnmounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useDebounceFn } from '@vueuse/core'
import type {
  AdminGroup,
  AnnouncementTargeting,
  AnnouncementCondition,
  AnnouncementConditionGroup,
  AnnouncementConditionType,
  AnnouncementOperator
} from '@/types'

import { adminAPI } from '@/api/admin'
import type { AnnouncementReach } from '@/api/admin/announcements'
import Select from '@/components/common/Select.vue'
import SetSection from '@/components/common/SetSection.vue'
import GroupSelector from '@/components/common/GroupSelector.vue'
import MoneyField from '@/components/admin/MoneyField.vue'
import Icon from '@/components/icons/Icon.vue'
import DomainField from './DomainField.vue'
import UserPicker from './UserPicker.vue'
import { CONDITION_KINDS, CONDITION_TYPES, newCondition, operatorsOf, targetingProblem } from './targeting'

const { t } = useI18n()

const props = defineProps<{
  /** Nothing: neither everyone nor conditions is chosen yet. */
  modelValue?: AnnouncementTargeting
  groups: AdminGroup[]
  /** The field's name already stands over it. */
  untitled?: boolean
  /** The reader tried to save, so what is missing is said as a warning. */
  tried?: boolean
}>()

const emit = defineEmits<{
  (e: 'update:modelValue', value: AnnouncementTargeting): void
}>()

const modeRow = ref<HTMLElement | null>(null)
const anyOf = computed(() => props.modelValue?.any_of ?? [])

type Mode = 'all' | 'custom'
const mode = computed<Mode | undefined>(() => props.modelValue && (anyOf.value.length === 0 ? 'all' : 'custom'))

const kindOf = (cond: AnnouncementCondition) => CONDITION_KINDS[cond.type]
const conditionName = (type: AnnouncementConditionType) => t(`bulk.audience.types.${type}`)
const conditionTypeOptions = computed(() => CONDITION_TYPES.map((value) => ({ value, label: conditionName(value) })))
const roleOptions = computed(() => [
  { value: 'user', label: t('admin.users.roles.user') },
  { value: 'admin', label: t('admin.users.roles.admin') }
])

function operatorOptions(type: AnnouncementConditionType) {
  const kind = CONDITION_KINDS[type]
  return operatorsOf(type).map((value) => ({
    value,
    label: t(kind === 'money' ? `admin.announcements.operators.${value}` : kind === 'days' ? `bulk.audience.days.${value}` : `bulk.audience.members.${value}`)
  }))
}

function setMode(next: Mode) {
  if (next === 'all') {
    emit('update:modelValue', { any_of: [] })
    return
  }
  if (anyOf.value.length === 0) {
    emit('update:modelValue', { any_of: [{ all_of: [newCondition('user')] }] })
    void nextTick(() => modeRow.value?.scrollIntoView?.({ block: 'start' }))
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
    draft.any_of.push({ all_of: [newCondition('user')] })
  })
}

function removeOrGroup(groupIndex: number) {
  if (anyOf.value.length < 2) return
  updateTargeting((draft) => {
    draft.any_of.splice(groupIndex, 1)
  })
}

function addAndCondition(groupIndex: number) {
  updateTargeting((draft) => {
    const group = draft.any_of[groupIndex]
    if (!group.all_of) group.all_of = []
    if (group.all_of.length >= 50) return
    group.all_of.push(newCondition('balance'))
  })
}

function removeAndCondition(groupIndex: number, condIndex: number) {
  updateTargeting((draft) => {
    draft.any_of[groupIndex]?.all_of?.splice(condIndex, 1)
  })
}

function setConditionType(groupIndex: number, condIndex: number, type: AnnouncementConditionType) {
  updateTargeting((draft) => {
    const conditions = draft.any_of[groupIndex]?.all_of
    if (conditions?.[condIndex]) conditions[condIndex] = newCondition(type)
  })
}

function patchCondition(groupIndex: number, condIndex: number, patch: Partial<AnnouncementCondition>) {
  updateTargeting((draft) => {
    const condition = draft.any_of[groupIndex]?.all_of?.[condIndex]
    if (condition) Object.assign(condition, patch)
  })
}

function setNumber(groupIndex: number, condIndex: number, raw: unknown) {
  const value = raw === '' ? 0 : Number(raw)
  patchCondition(groupIndex, condIndex, { value: Number.isFinite(value) ? value : 0 })
}

const problem = computed(() => (mode.value === 'custom' ? targetingProblem(props.modelValue) : ''))

const reach = ref<AnnouncementReach | null>(null)
const reachFailed = ref(false)
let reachRequest: AbortController | undefined
const countReach = useDebounceFn(async () => {
  if (mode.value !== 'custom' || problem.value || !props.modelValue) return
  reachRequest?.abort()
  const request = new AbortController()
  reachRequest = request
  try {
    const counted = await adminAPI.announcements.previewReach(props.modelValue, { signal: request.signal })
    if (reachRequest === request) reach.value = counted
  } catch {
    if (reachRequest === request) reachFailed.value = true
  }
}, 400)
watch(() => JSON.stringify(props.modelValue ?? {}), () => {
  reachRequest?.abort()
  reachRequest = undefined
  reach.value = null
  reachFailed.value = false
  void countReach()
}, { immediate: true })
onUnmounted(() => {
  reachRequest?.abort()
  reachRequest = undefined
})
</script>

<style scoped>
.targeting-missing { color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-2-share), transparent); }
.targeting-mode { padding: 0 var(--ag-pad-room) var(--ag-pad-room); }
/* Three fields and the square that takes the line away; 8px inside a line, a field's 24px to the next. */
.targeting-line { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)) var(--ag-control); align-items: center; gap: var(--ag-gap-set); }
.targeting-count { margin: 0; padding-inline: var(--ag-pad-x); }
.targeting-packages { grid-column: 1 / -1; min-width: 0; }
/* The group's own mark stands over the marks of its lines. */
:root body .targeting-remove.btn:not(#ag):not(#ag) { flex: none; width: var(--ag-control); min-width: 0; padding: 0 !important; }
:root body .ag-title-side > .targeting-remove.btn:not(#ag):not(#ag) { margin-inline: 0 var(--ag-pad-room); }
/* "Add condition (and)" is one line. */
:root body .ag-floor > .targeting-add.btn:not(#ag):not(#ag) { min-width: max-content; }
/* On a phone a line takes two: what and how, then how much and its mark. */
@media (max-width: 639px) {
  .targeting-line { grid-template-columns: calc(50% - var(--ag-gap-set) / 2) minmax(0, 1fr) var(--ag-control); }
  .targeting-line > :nth-child(2) { grid-column: 2 / 4; }
  .targeting-line > :nth-child(3) { grid-column: 1 / 3; }
  :root body .ag-title-side > .targeting-remove.btn:not(#ag):not(#ag) { margin-inline: auto; }
}
</style>
