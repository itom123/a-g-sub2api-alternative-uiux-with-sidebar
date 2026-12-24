<template>
  <!-- What can be done with the chosen rows of a list, in the shared band at its foot (SelectionBand). An act that fits only
       some of the rows says how many; while one runs the band counts and nothing else can start. On a phone the first act
       stands beside More, so that the band never takes more than two lines. -->
  <div class="bulk-band" :class="{ 'mobile-mode': !desktop }">
    <SelectionBand
      v-if="list.count > 0 || list.running"
      :label="list.running ? t('bulk.progress', { done: list.settled, total: list.runningTotal }) : t('bulk.selected', { count: list.count })"
      data-test="bulk-band"
      @clear="list.running || list.clear()"
    >
      <button
        v-for="act in shown"
        :key="act.key"
        type="button"
        :class="['btn', act.danger ? 'btn-danger' : 'btn-secondary']"
        :data-test="`bulk-${act.key}`"
        :disabled="isOff(act)"
        :title="reason(act)"
        :aria-description="reason(act)"
        @click="act.onSelect()"
      >
        {{ act.label }}
        <span v-if="act.count && act.count !== list.count" class="tabular-nums">{{ act.count }}</span>
      </button>
      <button
        v-if="folded.length"
        ref="moreButton"
        type="button"
        class="btn btn-secondary"
        aria-haspopup="menu"
        :aria-expanded="moreOpen"
        :disabled="list.running"
        data-test="bulk-more"
        @click="moreOpen = !moreOpen"
      >
        {{ t('common.more') }}
      </button>
    </SelectionBand>
    <FloatingMenu
      v-if="folded.length"
      v-model:open="moreOpen"
      :anchor="moreButton"
      role="menu"
      :label="t('common.more')"
      class="ag-row-menu border border-gray-200 bg-white py-1 shadow-lg dark:border-dark-600 dark:bg-dark-800"
    >
      <button
        v-for="act in folded"
        :key="act.key"
        type="button"
        role="menuitem"
        class="ag-row-menu-item"
        :data-tone="act.danger ? 'danger' : undefined"
        :data-test="`bulk-${act.key}`"
        :disabled="isOff(act)"
        @click="pick(act)"
      >
        <span>{{ act.count && act.count !== list.count ? `${act.label} ${act.count}` : act.label }}</span>
        <small v-if="reason(act)" class="ag-row-menu-note">{{ reason(act) }}</small>
      </button>
    </FloatingMenu>
    <ActionDialog v-if="list.pendingAction" :request="list.pendingAction" />
  </div>
</template>

<script lang="ts">
export interface BulkActItem {
  key: string
  label: string
  danger?: boolean
  /** How many of the chosen rows it can change; left out when it can change all of them. */
  count?: number
  /** Why it can change none of them. */
  why?: string
  disabled?: boolean
  onSelect: () => void
}
</script>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useMediaQuery } from '@vueuse/core'
import { useI18n } from 'vue-i18n'
import ActionDialog from '@/components/common/ActionDialog.vue'
import FloatingMenu from '@/components/common/FloatingMenu.vue'
import SelectionBand from '@/components/admin/SelectionBand.vue'
import { MAX_BULK_ROWS, type BulkList } from '@/composables/useBulkList'
import { usePhoneWidth } from '@/composables/usePhoneWidth'

const props = defineProps<{
  list: Pick<BulkList<unknown>, 'count' | 'running' | 'settled' | 'runningTotal' | 'selectable' | 'selectingAll' | 'pendingAction' | 'clear' | 'selectAll'>
  acts: Array<BulkActItem | false>
}>()
const { t } = useI18n()
// The page layout says so for its own list; a list in a dialog or a section has no such parent.
const desktop = useMediaQuery('(min-width: 1024px)')
const phone = usePhoneWidth()
const moreOpen = ref(false)
const moreButton = ref<HTMLElement | null>(null)

const everything = computed<BulkActItem[]>(() => {
  const acts = props.acts.filter((act): act is BulkActItem => Boolean(act))
  if (!props.list.selectable) return acts
  const all: BulkActItem = {
    key: 'select-all',
    label: props.list.selectingAll ? t('common.loading') : t('bulk.selectAll', { count: props.list.selectable }),
    disabled: props.list.selectingAll,
    count: props.list.selectable > MAX_BULK_ROWS ? 0 : undefined,
    why: t('bulk.tooMany', { count: MAX_BULK_ROWS }),
    onSelect: () => void props.list.selectAll()
  }
  // Behind More it comes first; on a desk it stands beside the count it raises.
  return phone.value ? [...acts.slice(0, 1), all, ...acts.slice(1)] : [all, ...acts]
})
const folds = computed(() => phone.value && everything.value.length > 2)
const shown = computed(() => folds.value ? everything.value.slice(0, 1) : everything.value)
const folded = computed(() => folds.value ? everything.value.slice(1) : [])

const isOff = (act: BulkActItem) => props.list.running || Boolean(act.disabled) || act.count === 0
const reason = (act: BulkActItem) => act.count === 0 ? act.why ?? t('bulk.none') : undefined

function pick(act: BulkActItem) {
  moreOpen.value = false
  act.onSelect()
}
watch(() => props.list.count, (count) => { if (!count) moreOpen.value = false })
</script>

<style scoped>
/* The band itself stays a part of the list, so it can stand at the foot of the window. */
.bulk-band { display: contents; }
:root body .bulk-band :deep(.ag-selection-rooms):not(#ag):not(#ag) { background: var(--ag-paper); }
/* In a dialog the body's own edge would show the list under it. */
:root body .modal-body .bulk-band.mobile-mode :deep(.ag-selection-rooms):not(#ag):not(#ag) { bottom: calc(var(--ag-pad-room) * -1); }
</style>
