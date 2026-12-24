<template>
  <!-- A long dialog in views: its tabs stay on top while the view under them scrolls. Every view stays mounted, so what is
       typed in one is checked and sent whichever is open; a field the browser rejects opens the view that holds it, and
       every view with such a field says so on its tab until the field is right. -->
  <div ref="root" class="dialog-views" :style="tabs.length > 1 && height ? { minHeight: height } : undefined" @invalid.capture="reveal" @input="recheck" @change="recheck">
    <div v-if="tabs.length > 1" class="dialog-views-head">
      <ViewTabs :model-value="tabOf(view)" :id-base="idBase" :tabs="marked" :label="label" @update:model-value="view = $event" />
      <slot name="band" />
    </div>
    <div
      v-for="panel in shown"
      v-show="view === panel"
      :id="`${idBase}-panel-${panel}`"
      :key="panel"
      class="ag-sections"
      :role="tabs.length > 1 ? 'tabpanel' : undefined"
      :aria-labelledby="tabs.length > 1 ? `${idBase}-tab-${tabOf(panel)}` : undefined"
      :data-view="panel"
      :data-near="near.includes(panel) || undefined"
    >
      <slot :name="panel" />
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import ViewTabs from '@/components/common/ViewTabs.vue'

const props = defineProps<{
  tabs: Array<{ value: string; label: string; count?: number; alert?: { tone: 'warn' | 'crit'; text: string } }>
  label: string
  idBase: string
  /** When the last tab stands for several views (many platforms), all the views; the `band` slot then picks one. */
  panels?: string[]
}>()
const view = defineModel<string>({ required: true })
const shown = computed(() => props.panels ?? props.tabs.map(tab => tab.value))
const tabOf = (panel: string) => props.tabs.some(tab => tab.value === panel) ? panel : props.tabs[props.tabs.length - 1].value

// The dialog is as tall as its tallest view, up to the window: changing views never moves the tabs or the foot. Under a
// shorter view at least one empty band is left; a narrower rest would read as a slip, so the dialog grows, or, where the
// window ends, the last room of that view takes the rest. On a phone the dialog is the window, so the views fill its body.
const BAND = 48
const root = ref<HTMLElement | null>(null)
const height = ref('')
const near = ref<string[]>([])
let observer: ResizeObserver | undefined
let frame = 0
function measure() {
  if (!root.value || props.tabs.length < 2) return
  const head = (root.value.firstElementChild as HTMLElement).offsetHeight
  const heights = views().map(element => {
    // Its own height, not the one its last room was stretched to.
    const held = element.hasAttribute('data-near')
    if (held) element.removeAttribute('data-near')
    const own = head + element.offsetHeight
    if (held) element.setAttribute('data-near', 'true')
    if (element.style.display !== 'none') return own
    element.style.cssText = 'position: absolute; visibility: hidden; inset-inline: 0'
    const tall = head + element.offsetHeight
    element.style.cssText = 'display: none'
    return tall
  })
  const body = window.matchMedia?.('(max-width: 767px)').matches ? root.value.closest('.modal-body')?.clientHeight ?? 0 : 0
  const room = body || Math.floor(window.innerHeight * 0.9) - 100
  const slip = (tall: number) => next - tall > 0 && next - tall < BAND
  let next = body || Math.min(Math.max(...heights), room)
  for (let turn = 0; turn < heights.length; turn++) {
    const rest = heights.find(slip)
    if (rest == null || rest + BAND > room) break
    next = rest + BAND
  }
  height.value = body ? `${next}px` : `min(${next}px, 90dvh - 100px)`
  near.value = shown.value.filter((_, index) => heights[index] != null && slip(heights[index]))
}
const views = () => [...root.value?.querySelectorAll<HTMLElement>(':scope > [data-view]') ?? []]
function schedule() { cancelAnimationFrame(frame); frame = requestAnimationFrame(measure) }
function watchViews() {
  observer?.disconnect()
  for (const element of views()) observer?.observe(element)
  measure()
}
onMounted(() => {
  observer = new ResizeObserver(schedule)
  window.addEventListener('resize', schedule)
  watchViews()
})
// Every view opens at its beginning, however far the last one was scrolled.
watch(view, () => { const body = root.value?.closest('.modal-body'); if (body) body.scrollTop = 0 }, { flush: 'post' })
// A view may come later: a platform switched on in the first one.
watch(() => shown.value.join(), watchViews, { flush: 'post' })
onBeforeUnmount(() => { observer?.disconnect(); window.removeEventListener('resize', schedule); cancelAnimationFrame(frame) })

const { t } = useI18n()
const refused = ref<string[]>([])
const marked = computed(() => props.tabs.map(tab => tab.alert || !refused.value.some(panel => tabOf(panel) === tab.value)
  ? tab : { ...tab, alert: { tone: 'crit' as const, text: t('admin.groups.views.invalid') } }))
function recheck() {
  if (refused.value.length) refused.value = refused.value.filter(panel => views().some(element => element.dataset.view === panel && element.querySelector(':invalid')))
}
let revealing = false

async function reveal(event: Event) {
  const field = event.target as HTMLInputElement
  const holder = field.closest<HTMLElement>('[data-view]')?.dataset.view
  if (holder && !refused.value.includes(holder)) refused.value = [...refused.value, holder]
  if (revealing || !holder || holder === view.value) return
  // The browser checks every field in turn: the first one that fails decides which view opens.
  revealing = true
  view.value = holder
  await nextTick()
  revealing = false
  field.reportValidity()
}
</script>

<style scoped>
/* The outline closes a short view with a last wall; under a long one it falls behind the foot's own line. */
.dialog-views { position: relative; display: flex; flex-direction: column; margin: calc(var(--ag-pad-room) * -1); }
/* A form around it reaches the walls itself, so nothing in the form is wider than the form. */
:global(.modal-body > form:has(> .dialog-views)) { margin: calc(var(--ag-pad-room) * -1); }
:global(.modal-body > form > .dialog-views) { margin: 0; }
.dialog-views > .ag-sections { flex: none; outline: 1px solid var(--ag-wall); }
.dialog-views > .ag-sections[data-near] { display: flex; flex: 1 0 auto; flex-direction: column; outline: 0; }
.dialog-views > .ag-sections[data-near] > :deep(:last-child) { flex: 1 0 auto; }
/* The rest goes down to the last room of that section; anywhere else it would be bare ink. */
.dialog-views > .ag-sections[data-near] :deep(.ag-section:last-child > .ag-form.ag-form-bare) { display: flex; flex-direction: column; }
.dialog-views > .ag-sections[data-near] :deep(.ag-section:last-child > .ag-form.ag-form-bare > :nth-last-child(1 of :not(.input-hint))) { flex: 1 0 auto; }
:global(:root body .modal-content:has(.dialog-views-head):not(#ag)) { max-height: 90dvh; }
/* The line under the tabs is their own (second-level tabs are lines), so it stays with them. */
.dialog-views-head { position: sticky; z-index: 5; top: calc(var(--ag-pad-room) * -1); display: grid; grid-template-columns: minmax(0, 1fr); background: var(--ag-paper); }
.dialog-views > .ag-sections { container-type: inline-size; }
.dialog-views-head > :slotted(*) { background: var(--ag-paper); }
/* Rooms stacked in one section share walls too. */
.dialog-views :deep(.ag-form.ag-form-bare) { display: grid; grid-template-columns: minmax(0, 1fr); gap: 1px; background: var(--ag-wall); }
.dialog-views :deep(.ag-form-bare .ag-form:not(.ag-form-bare)) { background: var(--ag-paper); }
</style>
