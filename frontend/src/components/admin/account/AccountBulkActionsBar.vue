<template>
  <!-- The chosen accounts, as the floor of their list (the shared form is components/admin/SelectionBand.vue): how many at the
       left wall, the next larger selections, what can be done, the act that destroys last, and letting go. It opens under the
       rows, so that none of them moves away from the pointer that chooses; where the page itself scrolls it stays at the foot
       of the window. Twelve rooms make full rows of six, four or three, as many as leave every word on one line
       (owner, 25 December 2026: "horrible wrapping of texts"); the count takes the room of a selection that would change
       nothing. What is chosen and what is edited stand on the first rows, with letting go at their end. -->
  <div class="ag-account-bulk-actions" role="group" :aria-label="t('admin.accounts.bulkEdit.title')">
    <div class="ag-tool-room ag-account-selection" :style="{ '--ag-count': 3 - Number(choosesPage) - Number(choosesAll) }">
      <p role="status">{{ selectedIds.length === 0 ? t('admin.accounts.bulkEdit.title') : t(allResultsSelected ? 'admin.accounts.bulkActions.selectedAll' : 'admin.accounts.bulkActions.selected', { count: selectedIds.length }) }}</p>
      <button v-if="choosesPage" type="button" class="btn btn-secondary" data-testid="bulk-select-page" @click="$emit('select-page')">{{ t('admin.accounts.bulkActions.selectCurrentPage') }}</button>
      <button v-if="choosesAll" type="button" class="btn btn-secondary" data-testid="bulk-select-all" :disabled="selectingAll" @click="$emit('select-all-results')">
        {{ selectingAll ? t('admin.accounts.bulkActions.selectingAll') : t('admin.accounts.bulkActions.selectAllResults', { count: totalResults }) }}
      </button>
      <div class="ag-bulk-tools">
        <button v-if="selectedIds.length > 0" type="button" class="btn btn-secondary" @click="$emit('edit-selected')">{{ t('admin.accounts.bulkActions.edit') }}</button>
        <button type="button" class="btn btn-secondary" :disabled="totalResults === 0" @click="$emit('edit-filtered')">{{ t('admin.accounts.bulkActions.editResults') }}</button>
        <template v-if="selectedIds.length > 0">
          <button type="button" class="btn btn-secondary" @click="$emit('toggle-schedulable', true)">{{ t('admin.accounts.bulkActions.enableScheduling') }}</button>
          <button type="button" class="btn btn-secondary" @click="$emit('toggle-schedulable', false)">{{ t('admin.accounts.bulkActions.disableScheduling') }}</button>
          <button type="button" class="btn btn-secondary" @click="$emit('reset-status')">{{ t('admin.accounts.bulkActions.resetStatus') }}</button>
          <button type="button" class="btn btn-secondary" @click="$emit('refresh-token')">{{ t('admin.accounts.bulkActions.refreshToken') }}</button>
          <button type="button" class="btn btn-secondary" @click="$emit('probe-upstream-billing')">{{ t('admin.accounts.bulkActions.probeUpstreamBilling') }}</button>
          <button type="button" class="btn btn-danger" @click="$emit('delete')">{{ t('admin.accounts.bulkActions.delete') }}</button>
        </template>
      </div>
      <button v-if="selectedIds.length > 0" type="button" class="btn btn-secondary" data-test="clear-selection" @click="$emit('clear')">{{ t('admin.accounts.bulkActions.clear') }}</button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const props = defineProps<{
  selectedIds: number[]
  totalResults: number
  selectingAll: boolean
  allResultsSelected: boolean
  /** Every row of this page is chosen: choosing the page again would change nothing. */
  pageSelected?: boolean
}>()

defineEmits([
  'delete',
  'edit-selected',
  'edit-filtered',
  'clear',
  'select-page',
  'select-all-results',
  'toggle-schedulable',
  'reset-status',
  'refresh-token',
  'probe-upstream-billing'
])

const { t } = useI18n()
const choosesPage = computed(() => props.selectedIds.length > 0 && !props.pageSelected)
const choosesAll = computed(() => !props.allResultsSelected && props.totalResults > props.selectedIds.length)
</script>

<style scoped>
.ag-account-bulk-actions { flex: none; container-type: inline-size; border-top: 1px solid var(--ag-wall) !important; }
/* It stays at the foot of the window on its own paper, so the cards pass under it, not through its gaps; no frame stands round
   it there, so its rooms end on the edges of the cards. */
.mobile-mode .ag-account-bulk-actions { position: sticky; bottom: 0; z-index: 10; background: var(--ag-paper); }
:root body .mobile-mode .ag-account-selection:not(#ag):not(#ag):not(#ag) { padding-inline: 0; }
:root body .ag-account-selection:not(#ag):not(#ag) { grid-auto-flow: row; grid-template-columns: repeat(3, minmax(0, 1fr)); }
@container (min-width: 344px) { :root body .ag-account-selection:not(#ag):not(#ag) { grid-template-columns: repeat(4, minmax(0, 1fr)); } }
/* "Disable scheduling" needs 140px with its air. */
@container (min-width: 920px) { :root body .ag-account-selection:not(#ag):not(#ag) { grid-template-columns: repeat(6, minmax(0, 1fr)); } }
:root body .ag-account-selection > p:not(#ag):not(#ag) { grid-column: span var(--ag-count) !important; display: flex; align-items: center; justify-content: center; min-height: var(--ag-band); margin: 0; padding: var(--ag-space-02); font-size: var(--ag-type-caption); font-weight: 600; line-height: var(--ag-lead-caption); text-align: center; text-wrap: balance; }
.ag-account-selection > .ag-bulk-tools { display: contents; }
/* A room is as high as the longest label beside it. A Chinese label takes its second line at a bracket, not inside a word. */
:root body .ag-account-selection .btn:not(#ag):not(#ag) { height: auto !important; min-height: var(--ag-control) !important; padding: var(--ag-line) var(--ag-space-02) !important; font-size: var(--ag-type-caption) !important; line-height: var(--ag-lead-caption); white-space: normal; text-align: center; text-wrap: balance; word-break: keep-all; overflow-wrap: anywhere; }
/* Letting go ends the first row: after the two edits where six stand in a row, before them where four do. */
.ag-account-selection > .ag-bulk-tools > .btn:nth-child(n + 3) { order: 2; }
.ag-account-selection > .btn:last-child { order: 1; }
@container (max-width: 919px) { .ag-account-selection > .ag-bulk-tools > .btn { order: 2; } }
/* Four rooms on a phone are narrow: six Chinese characters need the air at the sides. */
@container (max-width: 559px) { :root body .ag-account-selection .btn:not(#ag):not(#ag) { padding-inline: var(--ag-space-01) !important; } }
</style>
