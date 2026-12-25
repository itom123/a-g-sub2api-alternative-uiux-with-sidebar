<template>
  <!-- Not a part of any design: the bar of the preview build that changes between them. -->
  <Teleport :to="floatingLayer()">
    <nav class="ins-lab" :style="{ '--ins-lab-side': `${side}px` }" :aria-label="zh ? '设计方案' : 'Designs'">
      <button type="button" class="ins-lab-step" :aria-label="zh ? '上一个方案' : 'Previous design'" title="[" @click="step(-1)"><Icon name="chevronLeft" size="sm" /></button>
      <div class="ins-lab-pages"><RouterLink v-for="entry in PAGES" :key="entry.id" :to="entry.path" :data-on="entry.id === page || undefined">{{ zh ? entry.name.zh : entry.name.en }}</RouterLink></div>
      <div class="ins-lab-designs"><button v-for="entry in designs" :key="entry[0]" type="button" :data-on="entry[0] === design || undefined" :aria-current="entry[0] === design || undefined" @click="choose(entry[0])"><b>{{ entry[0] }}</b><span>{{ zh ? entry[1] : entry[2] }}</span></button></div>
      <button type="button" class="ins-lab-viewer" :title="zh ? '切换数据视角' : 'Change whose data is shown'" @click="look">{{ viewer === 'owner' ? (zh ? '我的数据' : 'My data') : (zh ? '客户数据' : 'Customer data') }}</button>
      <button type="button" class="ins-lab-step" :aria-label="zh ? '下一个方案' : 'Next design'" title="]" @click="step(1)"><Icon name="chevronRight" size="sm" /></button>
    </nav>
  </Teleport>
</template>
<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import Icon from '@/components/icons/Icon.vue'
import { floatingLayer } from '@/utils/floatingLayer'
import { PAGES, useDesign, type PageId } from './designs'

const props = defineProps<{ page: PageId }>()
const { locale } = useI18n()
const router = useRouter()
const zh = computed(() => locale.value.startsWith('zh'))
const { designs, design, choose } = useDesign(props.page)
const viewer = /ag_lab_viewer=customer/.test(document.cookie) ? 'customer' : 'owner'
function look() { document.cookie = `ag_lab_viewer=${viewer === 'owner' ? 'customer' : 'owner'}; path=/`; location.reload() }
/** Through all designs of all pages, one after the other. */
function step(by: number) {
  const all = PAGES.flatMap(entry => entry.designs.map(item => ({ path: entry.path, id: item[0] as string })))
  const next = all[(all.findIndex(entry => entry.id === design.value) + by + all.length) % all.length]!
  void router.push({ path: next.path, query: { design: next.id } })
}
function key(event: KeyboardEvent) {
  if (event.ctrlKey || event.metaKey || event.altKey || (event.target as HTMLElement).closest?.('input, textarea, [contenteditable]')) return
  if (event.key === '[') step(-1)
  if (event.key === ']') step(1)
}
/** The bar stands on the axis of the page, beside the sidebar and not under it. */
const side = ref(0)
let watcher: ResizeObserver | undefined
onMounted(() => {
  window.addEventListener('keydown', key)
  const main = document.querySelector('main.ag-workspace')
  if (!main) return
  watcher = new ResizeObserver(() => { side.value = Math.round(main.getBoundingClientRect().left) })
  watcher.observe(main)
})
onBeforeUnmount(() => { window.removeEventListener('keydown', key); watcher?.disconnect() })
</script>
<style>
:root body .ins-lab:not(#ag) { position: fixed; z-index: 29; bottom: var(--ag-space-05); left: calc(50% + var(--ins-lab-side) / 2); display: flex; max-width: calc(100vw - var(--ins-lab-side) - 2 * var(--ag-space-05)); transform: translateX(-50%); background: var(--ag-ink); color: var(--ag-paper) !important; outline: 1px solid var(--ag-paper); }
:root body .ins-lab :not(#ag) { color: inherit !important; border-color: color-mix(in srgb, var(--ag-paper) 28%, var(--ag-ink)) !important; }
:root body .ins-lab :is(a, button):not(#ag) { display: inline-flex; align-items: center; justify-content: center; gap: var(--ag-space-03); min-height: var(--ag-band); padding: 0 var(--ag-space-04); border: 0; background: transparent; font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); text-decoration: none; white-space: nowrap; cursor: pointer; }
:root body .ins-lab :is(a, button):hover:not(#ag) { background: var(--ag-ink-hover) !important; }
:root body .ins-lab [data-on]:not(#ag) { background: var(--ag-paper) !important; color: var(--ag-ink) !important; }
:root body .ins-lab :is(a, button):focus-visible:not(#ag) { outline: 2px solid var(--ag-paper) !important; outline-offset: -4px; }
.ins-lab-pages, .ins-lab-designs { display: flex; min-width: 0; overflow-x: auto; scrollbar-width: none; border-left: 1px solid; }
:root body .ins-lab .ins-lab-viewer:not(#ag) { flex: none; }
.ins-lab-viewer, .ins-lab-step:last-child { border-left: 1px solid !important; }
:root body .ins-lab .ins-lab-step:not(#ag) { flex: none; width: var(--ag-band); padding: 0; }
main.ag-workspace { padding-bottom: var(--ag-space-12) !important; }
:root body .ins-beam:not(#ag):not(#ag) { bottom: var(--ag-size-xl); }
@media (max-width: 1679px) { .ins-lab-designs button:not([data-on]) > span { display: none; } }
@media (max-width: 767px) { :root body .ins-lab:not(#ag) { left: 0; bottom: 0; width: 100vw; max-width: none; transform: none; flex-wrap: wrap; } .ins-lab-pages { order: -1; flex: 1 0 100%; border: 0; border-bottom: 1px solid; } .ins-lab-pages > a { flex: 1; } .ins-lab-designs { flex: 1; } .ins-lab-designs > button { flex: 1; } :root body .ins-lab :is(a, button):not(#ag) { padding-inline: var(--ag-space-02); min-height: var(--ag-control); } main.ag-workspace { padding-bottom: calc(2 * var(--ag-size-xl)) !important; } :root body .ins-beam:not(#ag):not(#ag) { bottom: 80px; } }
</style>
