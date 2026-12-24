<template>
  <!-- A ranked share list: who, how much of the whole, then the figures under one set of headings. Wide, a row is one line;
       in half a frame it is three: the name and its share, the bar from wall to wall, the figures under their headings.
       Bars, not a donut (owner, 6 December: "大量视觉空间浪费"), and never a list that scrolls inside its room. -->
  <div class="ag-share-list">
    <table :data-figures="heads.length" :style="{ '--ag-share-columns': heads.length }">
      <thead>
        <tr>
          <th scope="col">{{ nameHead }}</th>
          <th scope="col">{{ shareHead }}</th>
          <th v-for="head in heads" :key="head" scope="col">{{ head }}</th>
        </tr>
      </thead>
      <tbody>
        <template v-for="row in rows" :key="row.key">
          <tr :data-row="row.key" :data-expandable="row.expandable || undefined" @click="row.expandable && emit('toggle', row.key)">
            <td class="ag-share-name" :title="row.name">
              <button v-if="row.expandable" type="button" class="ag-distribution-trigger" :aria-expanded="row.leads ? undefined : expanded === row.key">
                <span>{{ row.name }}</span><Icon :name="row.leads ? 'chevronRight' : 'chevronDown'" size="sm" aria-hidden="true" />
              </button>
              <span v-else>{{ row.name }}</span>
            </td>
            <td class="ag-share-of">
              <ModelShareMeter :share="row.share" :index="0" :label="`${row.name}: ${row.shareText}`" />
              <span>{{ row.shareText }}</span>
            </td>
            <td v-for="(cell, column) in row.cells" :key="column" :data-label="heads[column]">{{ cell }}</td>
          </tr>
          <slot v-if="expanded === row.key" name="breakdown" />
        </template>
      </tbody>
    </table>
  </div>
</template>

<script setup lang="ts">
import Icon from '@/components/icons/Icon.vue'
import ModelShareMeter from './ModelShareMeter.vue'

export interface RankRow {
  key: string
  name: string
  share: number
  shareText: string
  cells: string[]
  /** The row opens something: its breakdown in place, or with `leads` another page. */
  expandable?: boolean
  leads?: boolean
}
defineProps<{ rows: RankRow[]; nameHead: string; shareHead: string; heads: string[]; expanded?: string | null }>()
const emit = defineEmits<{ toggle: [key: string] }>()
</script>

<style scoped>
.ag-share-list { container: share-list / inline-size; }
.ag-share-list > table { width: 100%; table-layout: fixed; border-collapse: collapse; font-size: var(--ag-type-body); font-variant-numeric: tabular-nums; }
/* The rows of an opened breakdown come from another component and keep the same columns. */
:root body .ag-share-list :deep(:is(th, td)):not(#ag) { height: 48px; padding: 0 var(--ag-space-03); border: 0 !important; background: transparent !important; text-align: center; vertical-align: middle; line-height: var(--ag-lead-body); }
:root body .ag-share-list th:not(#ag) { font-size: var(--ag-type-body); font-weight: 600; color: var(--ag-ink) !important; }
:root body .ag-share-list :deep(tr):not(#ag) { border: 0 !important; border-bottom: var(--ag-line) solid var(--ag-wall) !important; }
:root body .ag-share-list thead > tr:not(#ag) { background: var(--ag-paper-2); }
:root body .ag-share-list :deep(tbody > tr:last-child):not(#ag) { border-bottom: 0 !important; }
:root body .ag-share-list :deep(tr > :first-child):not(#ag) { padding-inline-start: var(--ag-pad-room); text-align: left; }
:root body .ag-share-list :deep(tr > :last-child):not(#ag) { padding-inline-end: var(--ag-pad-room); text-align: right; }
:root body .ag-share-list :deep(tr > td:only-child):not(#ag) { padding-inline: var(--ag-space-06); text-align: center; }

:root body .ag-share-list .ag-share-name:not(#ag):not(#ag) { font-size: var(--ag-type-body); font-weight: 600; line-height: var(--ag-lead-body); }
/* With or without a chevron a name is one line of 24px, so twin lists stand level. */
.ag-share-name > span { display: block; line-height: var(--ag-size-xs); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
:root body .ag-share-list .ag-distribution-trigger:not(#ag) { display: flex; align-items: center; gap: var(--ag-space-03); max-width: 100%; min-height: 40px; padding: 0; border: 0 !important; background: transparent !important; color: inherit; font: inherit; text-align: left; }
.ag-distribution-trigger > span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ag-distribution-trigger > svg { flex: none; }
.ag-distribution-trigger[aria-expanded='true'] > svg { transform: rotate(180deg); }
.ag-share-list tr[data-expandable] { cursor: pointer; }
.ag-share-list tr[data-expandable]:hover .ag-distribution-trigger > span { text-decoration: underline; text-underline-offset: 4px; }
/* One bar for every ranked list of the console: framed, 12px, in the first series ink. */
:root body .ag-share-of > .ag-share-meter:not(#ag) { box-sizing: border-box; height: 12px; }

@container share-list (min-width: 56rem) {
  /* The figures keep the right half; the name takes what the bar can spare. */
  .ag-share-list tr > :first-child { width: 30%; }
  .ag-share-list tr > :nth-child(2) { width: 20%; }
  .ag-share-of > .ag-share-meter { display: inline-block; width: calc(100% - 64px); vertical-align: middle; }
  .ag-share-of > span { display: inline-block; width: 64px; padding-inline-start: var(--ag-space-03); text-align: right; }
}
@container share-list (max-width: 55.99rem) {
  .ag-share-list > table, .ag-share-list > table > :is(thead, tbody) { display: block; }
  :root body .ag-share-list :deep(tr):not(#ag) { display: grid; grid-template-columns: repeat(var(--ag-share-columns), minmax(0, 1fr)); align-items: center; row-gap: var(--ag-space-03); padding: var(--ag-space-04) var(--ag-pad-room); }
  :root body .ag-share-list thead > tr:not(#ag) { min-height: 48px; padding-block: 0; }
  :root body .ag-share-list :deep(tr > :is(th, td)):not(#ag):not(#ag) { width: auto; height: auto; padding: 0; }
  /* The name and the share say what they are; the figures need their headings. */
  :root body .ag-share-list thead > tr > :nth-child(-n + 2):not(#ag):not(#ag) { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
  :root body .ag-share-list :deep(tr > :nth-child(3)):not(#ag):not(#ag) { text-align: left; }
  /* First line: the name, its share at the right wall. Second line: the bar, from wall to wall. */
  :root body .ag-share-list tbody tr > .ag-share-name:not(#ag):not(#ag) { grid-row: 1; grid-column: 1 / -2; }
  :root body .ag-share-list tbody tr > .ag-share-of:not(#ag):not(#ag) { display: contents; }
  .ag-share-of > .ag-share-meter { grid-row: 2; grid-column: 1 / -1; width: 100%; }
  .ag-share-of > span { grid-row: 1; grid-column: -2 / -1; text-align: right; }
  :root body .ag-share-list .ag-distribution-trigger:not(#ag) { min-height: 24px; }
}
@container share-list (max-width: 24rem) {
  :root body .ag-share-list :deep(tr):not(#ag) { padding-inline: var(--ag-space-05); }
  /* Five figures of 14px do not fit a phone's line. */
  :root body .ag-share-list :deep(:is(th, td:not(.ag-share-name), .ag-share-of > span)):not(#ag):not(#ag) { font-size: var(--ag-type-caption); }
}
/* The narrowest phones: four figures still stand on one line; five take two, three and under them two. */
@container share-list (max-width: 19rem) {
  :root body .ag-share-list > [data-figures='5'] :deep(tr):not(#ag) { grid-template-columns: repeat(6, minmax(0, 1fr)); }
  :root body .ag-share-list > [data-figures='5'] :deep(tr > :nth-last-child(-n + 5)):not(#ag):not(#ag) { grid-column: span 2; }
  :root body .ag-share-list > [data-figures='5'] :deep(tr > :nth-last-child(-n + 2)):not(#ag):not(#ag) { grid-column: span 3; }
  :root body .ag-share-list > [data-figures='5'] :deep(tr > :nth-last-child(3)):not(#ag):not(#ag):not(#ag) { text-align: right; }
  :root body .ag-share-list > [data-figures='5'] :deep(tr > :nth-last-child(2)):not(#ag):not(#ag):not(#ag) { text-align: left; }
  :root body .ag-share-list > [data-figures='5'] thead > tr:not(#ag) { padding-block: var(--ag-space-03); row-gap: 0; }
}
</style>
