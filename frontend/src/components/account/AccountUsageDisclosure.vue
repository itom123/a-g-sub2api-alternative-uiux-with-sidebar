<script setup lang="ts">
import { floatingLayer } from '@/utils/floatingLayer'
import Icon from '@/components/icons/Icon.vue'
import { isPhoneWidth } from '@/composables/usePhoneWidth'
import { computed, nextTick, onBeforeUnmount, provide, ref, shallowReactive, useId, watch } from 'vue'
import type { CSSProperties, ComputedRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { accountUsageAnchorKey, accountUsageNotesKey, accountUsageSummaryKey } from './usageSummary'
import type { UsageNote, UsageSummary } from './usageSummary'

const props = defineProps<{ accountName: string }>()
const { t } = useI18n()
const panelId = useId()
const root = ref<HTMLElement | null>(null)
const trigger = ref<HTMLButtonElement | null>(null)
const content = ref<HTMLElement | null>(null)
const open = ref(false)
const inline = ref(false)
const position = ref<CSSProperties>({ visibility: 'hidden' })
const summaries = shallowReactive(new Map<string, ComputedRef<UsageSummary>>())
const notes = shallowReactive(new Map<string, ComputedRef<UsageNote | null>>())
provide(accountUsageSummaryKey, summaries)
provide(accountUsageNotesKey, notes)
provide(accountUsageAnchorKey, root)

type GlanceWindow = UsageSummary & { id: string }
type GlanceNote = UsageNote & { id: string }
/**
 * A row holds two lines, whatever the provider reports. A state that needs action comes first; then the first window
 * and the tightest of the others; then, if a line is left, a balance or today's traffic. Everything is in the details.
 */
const glance = computed(() => {
  const windows: GlanceWindow[] = Array.from(summaries, ([id, summary]) => ({ id, ...summary.value }))
  const said: GlanceNote[] = Array.from(notes, ([id, note]) => ({ id, ...note.value })).filter((note): note is GlanceNote => Boolean(note.text || note.pending))
  const alert = said.find((note) => note.tone === 'crit') ?? said.find((note) => note.tone)
  const left = alert ? 1 : 2
  const others = windows.slice(alert ? 0 : 1)
  const tightest = others.reduce<GlanceWindow | undefined>((best, next) => (!best || (next.load ?? -1) > (best.load ?? -1) ? next : best), undefined)
  const shown = windows.filter((window) => window === tightest || (!alert && window === windows[0]))
  const plain = said.filter((note) => !note.tone && !note.pending).slice(0, left - shown.length)
  return { alert, windows: shown, plain, waiting: !alert && !shown.length && !plain.length && said.some((note) => note.pending) }
})
const empty = computed(() => !glance.value.alert && !glance.value.windows.length && !glance.value.plain.length)
const sentence = (note: UsageNote) => note.title ?? [note.text, note.detail, note.value].filter(Boolean).join(' ')
const reading = computed(() => [
  glance.value.alert && sentence(glance.value.alert),
  ...glance.value.windows.map((window) => `${window.label} ${window.caption} ${window.percent}`),
  ...glance.value.plain.map(sentence),
].filter(Boolean).join(', '))
/** On a phone the details open inside the card, so the reading is not repeated above them. */
const folded = computed(() => !(open.value && inline.value))
let resizeObserver: ResizeObserver | undefined

async function toggle() {
  if (open.value) return close()
  inline.value = isPhoneWidth()
  position.value = { visibility: 'hidden' }
  open.value = true
  await nextTick()
  updatePosition()
  content.value?.querySelector<HTMLButtonElement>('.ag-usage-panel-head button')?.focus({ preventScroll: true })
}

function close(restoreFocus = false) {
  open.value = false
  if (restoreFocus) trigger.value?.focus({ preventScroll: true })
}

function resize() {
  const nextInline = isPhoneWidth()
  if (inline.value === nextInline) return updatePosition()
  const focused = document.activeElement
  const restore = focused instanceof HTMLElement && content.value?.contains(focused)
  position.value = { visibility: 'hidden' }
  inline.value = nextInline
  void nextTick(() => {
    if (!open.value) return
    updatePosition()
    if (restore) focused.focus({ preventScroll: true })
  })
}

function updatePosition() {
  if (!open.value || inline.value) return
  const anchor = root.value?.getBoundingClientRect()
  const panel = content.value?.getBoundingClientRect()
  if (!anchor || !panel) return
  const leftSpace = anchor.left - 24
  const rightSpace = innerWidth - anchor.right - 24
  if (leftSpace >= panel.width || rightSpace >= panel.width) {
    position.value = {
      left: `${leftSpace >= panel.width ? anchor.left - panel.width - 12 : anchor.right + 12}px`,
      top: `${Math.max(12, Math.min(anchor.top, innerHeight - Math.min(panel.height, innerHeight - 24) - 12))}px`,
      maxHeight: `${innerHeight - 24}px`,
      visibility: 'visible',
    }
    return
  }
  const belowSpace = Math.max(0, innerHeight - anchor.bottom - 24)
  const aboveSpace = Math.max(0, anchor.top - 24)
  const below = panel.height <= belowSpace || belowSpace >= aboveSpace
  position.value = {
    top: below ? `${anchor.bottom + 12}px` : 'auto',
    bottom: below ? 'auto' : `${innerHeight - anchor.top + 12}px`,
    left: `${Math.max(12, Math.min(anchor.left, innerWidth - panel.width - 12))}px`,
    maxHeight: `${below ? belowSpace : aboveSpace}px`,
    visibility: 'visible',
  }
}

function outsideClick(event: MouseEvent) {
  const target = event.target
  if (!(target instanceof Node) || root.value?.contains(target) || content.value?.contains(target)) return
  if (target instanceof Element && target.closest('.ag-help-tooltip, .modal-content')) return
  close()
}

function keydown(event: KeyboardEvent) {
  if (event.key === 'Escape' && !event.defaultPrevented && !event.isComposing && !document.querySelector('.modal-overlay')) close(true)
}

function scroll(event: Event) {
  if (event.target instanceof Node && content.value?.contains(event.target)) return
  const anchor = root.value?.getBoundingClientRect()
  if (anchor && (anchor.bottom < 0 || anchor.top > innerHeight || anchor.right < 0 || anchor.left > innerWidth)) close()
  else updatePosition()
}

function removeListeners() {
  resizeObserver?.disconnect()
  resizeObserver = undefined
  document.removeEventListener('click', outsideClick, true)
  document.removeEventListener('keydown', keydown)
  window.removeEventListener('resize', resize)
  window.removeEventListener('scroll', scroll, true)
}

watch(open, (value) => {
  if (!value) return removeListeners()
  if (content.value && typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(updatePosition)
    resizeObserver.observe(content.value)
  }
  document.addEventListener('click', outsideClick, true)
  document.addEventListener('keydown', keydown)
  window.addEventListener('resize', resize)
  window.addEventListener('scroll', scroll, true)
})
onBeforeUnmount(removeListeners)
</script>

<template>
  <div ref="root" class="ag-usage-preview">
    <!-- One room of the row: two lines at most, each a name, a meter and a figure on the same three lines in every row. The
         whole reading is the control that opens the details, so there is no button beside it. -->
    <button
      ref="trigger"
      type="button"
      class="ag-usage-glance"
      :aria-expanded="open"
      :aria-controls="panelId"
      aria-haspopup="dialog"
      :aria-label="[t(open ? 'admin.accounts.usageWindow.hideDetails' : 'admin.accounts.usageWindow.details'), props.accountName, reading].filter(Boolean).join(' · ')"
      data-testid="account-usage-trigger"
      @click="toggle"
    >
      <template v-if="folded">
        <span v-if="glance.alert" class="ag-usage-glance-note" :data-pair="glance.alert.value ? '' : undefined" :data-tone="glance.alert.tone" :title="sentence(glance.alert)">
          <span class="badge" :class="glance.alert.tone === 'crit' ? 'badge-danger' : 'badge-warning'"><span class="ag-usage-glance-word">{{ glance.alert.text }}</span></span>
          <span v-if="glance.alert.value" class="ag-usage-glance-value">{{ glance.alert.value }}</span>
        </span>
        <span v-for="window in glance.windows" :key="window.id" class="ag-usage-glance-line" :data-tone="window.tone" data-testid="account-usage-line">
          <span class="ag-usage-glance-name">{{ window.short }}</span>
          <span class="ag-usage-glance-track" :data-tone="window.tone"><i v-if="window.utilization !== null" :style="{ width: `${window.utilization}%` }"></i></span>
          <!-- Past healthy the signal's mark stands beside the figure, so that a glance down the column finds who needs a hand. -->
          <span class="ag-usage-glance-value"><i v-if="window.tone === 'warn' || window.tone === 'crit'" class="badge" :class="window.tone === 'crit' ? 'badge-danger' : 'badge-warning'" aria-hidden="true"></i>{{ window.percent }}</span>
        </span>
        <span v-for="note in glance.plain" :key="note.id" class="ag-usage-glance-note" :data-pair="note.value ? '' : undefined" :title="sentence(note)">
          <span class="ag-usage-glance-word">{{ note.text }}</span>
          <span v-if="note.detail" class="ag-usage-glance-detail">{{ note.detail }}</span>
          <span v-if="note.value" class="ag-usage-glance-value">{{ note.value }}</span>
        </span>
        <span v-if="glance.waiting" class="ag-usage-glance-note"><span class="inline-block h-3 w-24 animate-pulse rounded bg-gray-200 dark:bg-dark-600"></span></span>
        <span v-else-if="empty" class="ag-usage-glance-note">—</span>
      </template>
      <span class="ag-usage-glance-more" aria-hidden="true"><Icon name="chevronDown" size="sm" /></span>
    </button>
    <!-- Phones open the details in place, inside the card (owner, 7 December 2026); wider screens keep the anchored panel. -->
    <Teleport :to="floatingLayer()" :disabled="!open || inline">
      <div
        ref="content"
        :id="panelId"
        class="ag-usage-panel"
        :hidden="!open"
        :data-inline="open && inline ? 'true' : undefined"
        :style="open && !inline ? position : undefined"
        :role="open ? 'dialog' : undefined"
        :aria-label="open ? `${t('admin.accounts.columns.usageWindows')} · ${props.accountName}` : undefined"
      >
        <div v-if="open && !inline" class="ag-usage-panel-head">
          <strong>{{ props.accountName }}</strong>
          <button type="button" :aria-label="t('common.close')" @click="close(true)"><Icon name="x" size="md" aria-hidden="true" /></button>
        </div>
        <slot />
      </div>
    </Teleport>
  </div>
</template>

<style scoped>
/* ---- the row's room: a name, a meter, a figure; the two outer thirds are twins, so the meters stand on one axis. Both
   lines share the tracks: a figure with two decimals and its mark takes the room from both meters alike. A meter's words are
   captions (ag-composition.css §8); its two lines stand on the two lines of the row, 20px and 16px high. */
.ag-usage-preview { min-width: 0; width: 100%; }
:root body .ag-usage-glance:not(#ag) { display: grid; grid-template-columns: 48px minmax(0, 1fr) minmax(48px, max-content); column-gap: var(--ag-space-02); align-content: center; justify-items: stretch; box-sizing: border-box; width: 100%; max-width: 184px; min-height: 40px; margin-inline: auto; padding: 0; border: 0; background: transparent; font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); }
:root body .ag-usage-glance:not(#ag):not(#ag):not(#ag), :root body .ag-usage-glance :is(span, i):not(#ag):not(#ag):not(#ag) { font-size: var(--ag-type-caption); line-height: inherit; }
/* The meter takes half of the cell's side air. */
td > .ag-usage-preview { width: auto; margin-inline: calc(var(--ag-space-02) * -1); }
/* The surface answers, 4px round the lines, one step darker than the row's own (contract: row acts). */
:root body .ag-usage-glance:is(:hover, [aria-expanded='true']):not(#ag) { outline: var(--ag-space-02) solid var(--ag-selected); background: var(--ag-selected) !important; }
:root body .ag-usage-glance:focus-visible:not(#ag) { outline: var(--ag-focus) solid var(--ag-ink) !important; outline-offset: var(--ag-focus); }
.ag-usage-glance-line { display: grid; grid-column: 1 / -1; grid-template-columns: subgrid; align-items: center; height: 20px; font-variant-numeric: tabular-nums; }
:root body .ag-usage-glance > :is(.ag-usage-glance-line, .ag-usage-glance-note):not(#ag):not(#ag):not(#ag):not(#ag) { line-height: var(--ag-lead-body); }
:root body td .ag-usage-glance > :is(.ag-usage-glance-line, .ag-usage-glance-note) ~ :is(.ag-usage-glance-line, .ag-usage-glance-note):not(#ag):not(#ag):not(#ag):not(#ag) { height: 16px; line-height: var(--ag-lead-caption); }
.ag-usage-glance-name { text-align: left; white-space: nowrap; }
/* The figure is ink; its mark and its bar carry the signal's colour, as in the details. */
.ag-usage-glance-value { font-weight: 600; text-align: right; white-space: nowrap; }
.ag-usage-glance-line > .ag-usage-glance-value { display: flex; align-items: center; justify-content: flex-end; gap: var(--ag-space-02); }
.ag-usage-glance-track { position: relative; box-sizing: border-box; height: 8px; border: 1px solid var(--ag-rule); background: var(--ag-paper); }
/* The judged window's colour (owner, 6 December 2026): teal healthy, orange near its limit, coral past it, in the row and in the details. */
.ag-usage-glance-track > i { position: absolute; inset: 0 auto 0 0; background: var(--ag-series-1); }
.ag-usage-glance-track[data-tone='good'] > i { background: var(--ag-good); }
.ag-usage-glance-track[data-tone='warn'] > i { background: var(--ag-warn); }
.ag-usage-glance-track[data-tone='crit'] > i { background: var(--ag-crit); }
:root body .ag-usage-glance-note:not(#ag) { display: block; grid-column: 1 / -1; overflow: hidden; height: 20px; text-align: center; text-overflow: ellipsis; white-space: nowrap; font-variant-numeric: tabular-nums; }
/* A state or a balance with its figure keeps the edges of the windows above it: its name left, its figure right. */
:root body .ag-usage-glance-note[data-pair]:not(#ag):not(#ag) { display: flex; align-items: center; justify-content: space-between; gap: var(--ag-space-03); }
.ag-usage-glance-note[data-pair] > :first-child { min-width: 0; text-align: left; }
.ag-usage-glance-note[data-pair] > :not(:first-child) { flex: none; }
/* In a narrow row the longer English words leave no room for a third one; it is in the title and in the details. */
.ag-usage-preview { container-type: inline-size; }
@container (max-width: 160px) { :root[lang='en'] .ag-usage-glance-note[data-pair] > .ag-usage-glance-detail { display: none; } }
:root body .ag-usage-glance-note > .badge:not(#ag):not(#ag) { max-width: 100%; }
.ag-usage-glance-word { overflow: hidden; min-width: 0; text-overflow: ellipsis; }
:root body .ag-usage-glance-more:not(#ag) { display: none; }

/* ---- the panel: a title card, then rooms and floors from wall to wall */
:root body .ag-usage-panel[hidden]:not(#ag) { display: none; }
:root body .ag-usage-panel:not(#ag) { position: fixed; z-index: 45; box-sizing: border-box; width: min(480px, calc(100vw - 24px)); max-height: calc(100dvh - 24px); overflow: auto; overscroll-behavior: contain; border: 1px solid var(--ag-rule); background: var(--ag-paper); color: var(--ag-ink); font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); text-align: center; white-space: normal; }
.ag-usage-panel-head { position: sticky; top: 0; z-index: 1; display: grid; grid-template-columns: var(--ag-band) minmax(0, 1fr) var(--ag-band); align-items: stretch; min-height: var(--ag-band); border-bottom: 1px solid var(--ag-wall) !important; background: var(--ag-paper); }
.ag-usage-panel-head > strong { display: flex; grid-column: 2; align-items: center; justify-content: center; padding: var(--ag-space-03) 0; font-size: var(--ag-type-body); font-weight: 600; line-height: var(--ag-lead-body); overflow-wrap: anywhere; }
.ag-usage-panel-head > button { display: grid; place-items: center; min-height: var(--ag-band); }
.ag-usage-panel-head > button:hover { background: var(--ag-hover); }
.ag-usage-panel-head > button:focus-visible { outline: var(--ag-focus) solid var(--ag-ink); outline-offset: -4px; }

.ag-usage-panel :deep(.ag-usage-stack) { display: grid; grid-template-columns: minmax(0, 1fr); gap: 1px; min-width: 0; background: var(--ag-wall); }
.ag-usage-panel :deep(.ag-usage-stack:empty), .ag-usage-panel :deep(.ag-usage-windows:empty) { display: none; }
.ag-usage-panel :deep(.ag-usage-stack > :not(.ag-usage-stack, .ag-usage-windows, .ag-usage-grid, .ag-section, .ag-floor, .ag-rooms)) { background-color: var(--ag-paper); }
.ag-usage-panel :deep(.ag-usage-windows) { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 1px; background-color: var(--ag-wall); }
.ag-usage-panel :deep(.ag-usage-windows > *) { background: var(--ag-paper); }
.ag-usage-panel :deep(.ag-usage-windows > :last-child:nth-child(odd)) { grid-column: 1 / -1; }
/* Three windows without traffic are thirds. */
.ag-usage-panel :deep(.ag-usage-windows:has(> :nth-child(3):last-child):not(:has(.ag-usage-stats))) { grid-template-columns: repeat(3, minmax(0, 1fr)); }
.ag-usage-panel :deep(.ag-usage-windows:has(> :nth-child(3):last-child):not(:has(.ag-usage-stats)) > :last-child) { grid-column: auto; }

.ag-usage-panel :deep(.ag-usage-window) { display: grid; align-content: start; justify-items: center; gap: var(--ag-space-03); min-width: 0; margin: 0; padding: var(--ag-space-05); border: 0; }
.ag-usage-panel :deep(.ag-usage-window > *) { min-width: 0; max-width: 100%; }
.ag-usage-panel :deep(.ag-usage-window-heading) { display: grid; justify-items: center; gap: 0; }
.ag-usage-panel :deep(.ag-usage-window-heading > strong) { margin: 0; font-weight: 400; color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-2-share), transparent); }
:root body .ag-usage-panel :deep(.ag-usage-window-reading:not(#ag)) { position: relative; display: flex; align-items: center; justify-content: center; gap: var(--ag-space-03); font-size: var(--ag-type-heading); font-weight: 600; line-height: var(--ag-lead-heading); font-variant-numeric: tabular-nums; }
/* The mark hangs left of the figure; the figure keeps the axis. */
:root body .ag-usage-panel :deep(.ag-usage-window-reading > .badge:not(#ag)) { position: absolute; right: calc(100% + 8px); }
:root body .ag-usage-panel :deep(.ag-usage-window-reading[data-word]:not(#ag)) { font-size: var(--ag-type-body); }
.ag-usage-panel :deep(.ag-usage-meter) { box-sizing: border-box; width: 100%; height: 12px; margin: 0; }
.ag-usage-panel :deep(.ag-usage-recovery) { font-variant-numeric: tabular-nums; }
.ag-usage-panel :deep(.ag-usage-recovery > strong) { white-space: nowrap; }
.ag-usage-panel :deep(.ag-usage-hint) { cursor: help; text-decoration: underline dotted; text-underline-offset: 4px; }
.ag-usage-panel :deep(.ag-usage-stats) { display: grid; grid-template-columns: minmax(0, 1fr); gap: 0; width: 100%; margin: 0; padding: var(--ag-space-03) 0 0; border-top: 1px solid var(--ag-wall) !important; }
.ag-usage-panel :deep(.ag-usage-stats > div) { display: flex; align-items: baseline; justify-content: space-between; gap: var(--ag-space-03); min-height: 24px; line-height: var(--ag-lead-body); }
.ag-usage-panel :deep(.ag-usage-stats :is(dt, dd)) { margin: 0; font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); }
.ag-usage-panel :deep(.ag-usage-stats dt) { text-align: left; color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-2-share), transparent); }
.ag-usage-panel :deep(.ag-usage-stats dd) { flex: none; font-weight: 600; font-variant-numeric: tabular-nums; }

/* One thing said across the panel, on its axis. */
:root body .ag-usage-panel :deep(.ag-usage-band:not(#ag)) { display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: var(--ag-space-02) var(--ag-space-03); min-height: 44px; margin: 0; padding: var(--ag-space-03) var(--ag-space-05); font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); overflow-wrap: anywhere; }
/* What needs action: the state's mark, then its words as running text, so that a long reason breaks like a sentence. */
:root body .ag-usage-panel :deep(.ag-usage-band[data-tone='warn']:not(#ag)) { color: var(--ag-warn-ink) !important; }
:root body .ag-usage-panel :deep(.ag-usage-band[data-tone='crit']:not(#ag)) { color: var(--ag-crit-ink) !important; }
:root body .ag-usage-panel :deep(.ag-usage-band[data-tone]:not([data-tone='good'], [hidden]):not(#ag)) { display: block; padding-block: var(--ag-space-04); text-align: center; text-wrap: balance; }
.ag-usage-panel :deep(.ag-usage-band[data-tone]:not([data-tone='good'])::before) { content: ''; display: inline-block; width: 10px; height: 8px; margin-inline-end: var(--ag-space-03); background: currentColor; clip-path: polygon(50% 0, 100% 100%, 0 100%); }
.ag-usage-panel :deep(.ag-usage-band[data-tone='crit']:not([data-tone='good'])::before) { height: 10px; clip-path: polygon(20% 0, 50% 30%, 80% 0, 100% 20%, 70% 50%, 100% 80%, 80% 100%, 50% 70%, 20% 100%, 0 80%, 30% 50%, 0 20%); }
.ag-usage-panel :deep(.ag-usage-band[data-tone]:not([data-tone='good']) > * + *) { margin-inline-start: var(--ag-space-03); }
.ag-usage-panel :deep(.ag-usage-band > svg) { flex: none; width: 16px; height: 16px; }
.ag-usage-panel :deep(.ag-usage-band[hidden]) { display: none !important; }
:root body .ag-usage-panel :deep(.ag-usage-band > :is(a, button):not(#ag)) { min-height: 28px; padding: 0; border: 0 !important; font-size: var(--ag-type-caption) !important; font-weight: 600; text-decoration: underline; text-underline-offset: 4px; }
.ag-usage-panel :deep(.ag-usage-band > li) { flex: 1 0 40%; list-style: none; font-variant-numeric: tabular-nums; }
.ag-usage-panel :deep(.ag-figures dd) { overflow-wrap: anywhere; }
:root body .ag-usage-panel :deep(.ag-figures > div:not(#ag)) { padding-inline: var(--ag-space-03); }
:root body .ag-usage-panel :deep(.ag-figures[data-word] dd:not(#ag)) { font-size: var(--ag-type-body); line-height: var(--ag-lead-body); }

/* Figures over actions, column by column. A figure is a button: it asks the provider again. */
.ag-usage-panel :deep(.ag-usage-grid) { display: grid; grid-auto-flow: column; grid-auto-columns: minmax(0, 1fr); grid-template-rows: minmax(72px, auto) auto; gap: 1px; background: var(--ag-wall); }
.ag-usage-panel :deep(.ag-usage-refer) { display: grid; grid-row: span 2; grid-template-rows: subgrid; gap: 1px; min-width: 0; background: var(--ag-wall); }
:root body .ag-usage-panel :deep(.ag-usage-fact:not(#ag)) { display: grid; align-content: center; justify-items: center; gap: var(--ag-space-02); min-width: 0; padding: var(--ag-space-03); border: 0; background: var(--ag-paper); font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); }
.ag-usage-panel :deep(.ag-usage-fact > span) { color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-2-share), transparent); }
.ag-usage-panel :deep(.ag-usage-fact > strong) { max-width: 100%; font-size: var(--ag-type-body); font-weight: 600; line-height: var(--ag-lead-body); font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
:root body .ag-usage-panel :deep(.ag-usage-fact:hover:not(:disabled):not(#ag)) { background: var(--ag-hover); }
:root body .ag-usage-panel :deep(.ag-usage-fact:focus-visible:not(#ag)) { outline: var(--ag-focus) solid var(--ag-ink); outline-offset: -4px; }
/* What can be done is the floor under what is known: equal rooms; a room that is a fact and its refresh says both. The gap
   over it is its line already. */
.ag-usage-panel :deep(.ag-floor[data-bleed][data-bleed]) { border-top: 0 !important; }
:root body .ag-usage-panel :deep(:is(.ag-floor, .ag-usage-grid, .ag-usage-refer) > .btn:not(#ag):not(#ag)) { justify-content: center; width: 100%; min-width: 0; height: auto; min-height: var(--ag-band); gap: var(--ag-space-03); padding: var(--ag-space-02) var(--ag-space-03); border: 0 !important; font-size: var(--ag-type-body); white-space: normal; }
@media (min-width: 640px) { :root body .ag-usage-panel :deep(:is(.ag-floor, .ag-usage-grid, .ag-usage-refer) > .btn:not(#ag)) { padding-inline: var(--ag-space-02); white-space: nowrap; } }
/* Half of the smallest phone still holds "Refresh window" on one line. */
@media (max-width: 639px) { :root body .ag-usage-panel :deep(:is(.ag-floor, .ag-usage-grid, .ag-usage-refer) > .btn:not(#ag):not(#ag):not(#ag)) { padding-inline: var(--ag-space-02) !important; } }
:root body .ag-usage-panel :deep(.btn-secondary:not(#ag)) { background: var(--ag-paper) !important; }
:root body .ag-usage-panel :deep(.btn:disabled:not(#ag):not(#ag):not(#ag)) { border: 0 !important; opacity: 1 !important; background: var(--ag-paper) !important; color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-off-share), transparent) !important; }
.ag-usage-panel :deep(.btn > svg) { flex: none; width: 16px; height: 16px; }
/* Reading again is an icon alone everywhere (utils/refreshButtons.ts); here it fills its room like its neighbours. */
:root body .ag-usage-panel :deep([data-ag-refresh-only][data-ag-refresh-only]:not(#ag):not(#ag)) { width: 100% !important; height: auto !important; min-height: var(--ag-band) !important; background: var(--ag-paper) !important; }
.ag-usage-panel :deep(.btn > strong) { font-variant-numeric: tabular-nums; }

/* ---- cards: the reading takes the card's width; on a phone the details open in place under it. The mark that says so
   stands at the end of the section's own line, above the reading. */
:root body .data-card .ag-usage-glance:not(#ag) { max-width: none; min-height: 24px; }
:root body .data-card .ag-usage-glance-line:not(#ag) { height: 24px; }
:root body .data-card .ag-usage-glance-more:not(#ag) { position: absolute; top: 0; right: calc(var(--ag-space-04) * -1); display: grid; place-items: center; width: var(--ag-control); height: var(--ag-control); }
@media (min-width: 640px) { :root body .data-card .ag-usage-glance-more:not(#ag) { top: calc(var(--ag-space-04) * -1); } }
/* While the details are open the reading is folded away and the control is its mark, with a mark's own box. */
:root body .data-card .ag-usage-glance:not(#ag):has(> .ag-usage-glance-more:only-child) { position: absolute; top: 0; right: calc(var(--ag-space-04) * -1); width: var(--ag-control); min-height: var(--ag-control); outline: 0; }
:root body .data-card .ag-usage-glance > .ag-usage-glance-more:only-child:not(#ag) { position: static; }
.ag-usage-glance[aria-expanded='true'] .ag-usage-glance-more { transform: rotate(180deg); }
.ag-usage-glance:focus-visible > .ag-usage-glance-more:only-child { outline: var(--ag-focus) solid var(--ag-ink); outline-offset: -4px; }
/* Inside a phone card the rooms run from wall to wall, down to the card's own floor. The 4px over them make the line of the name
   a band of 40px, so the surface of its mark ends on their wall. */
:root body .ag-usage-panel[data-inline]:not(#ag) { position: static; z-index: auto; width: auto; max-height: none; margin: var(--ag-space-02) calc(var(--ag-space-05) * -1) calc(var(--ag-space-05) * -1 - 1px); overflow: visible; border-width: 1px 0; }
/* A window with its traffic needs the card's width; the others stay in halves or thirds. */
.ag-usage-panel[data-inline] :deep(.ag-usage-windows > :has(.ag-usage-stats)) { grid-column: 1 / -1; }
</style>
