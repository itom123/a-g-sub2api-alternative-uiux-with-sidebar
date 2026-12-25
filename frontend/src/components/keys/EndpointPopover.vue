<script setup lang="ts">
import Icon from '@/components/icons/Icon.vue'
import { computed, onBeforeUnmount, ref, useId } from 'vue'
import { useElementSize } from '@vueuse/core'
import { useI18n } from 'vue-i18n'
import { useClipboard } from '@/composables/useClipboard'
import type { CustomEndpoint } from '@/types'
import AddressText from './AddressText.vue'

const props = defineProps<{
  apiBaseUrl: string
  customEndpoints: CustomEndpoint[]
  /** At the foot of the window, over a page that scrolls. */
  dock?: boolean
  /** One line only: something else needs the window now. */
  fold?: boolean
}>()

const { t } = useI18n()
const { copyToClipboard } = useClipboard()
const copiedEndpoint = ref<string | null>(null)
const expanded = ref(false)
const plate = ref<HTMLElement | null>(null)
// Known before it is measured, so a phone never sees the open plate first.
const { width } = useElementSize(plate, { width: window.innerWidth, height: 0 })
const folded = computed(() => Boolean(props.dock) && (Boolean(props.fold) || width.value < 560) && allEndpoints.value.length > 1)
const titleId = useId()

let copiedResetTimer: number | undefined

const allEndpoints = computed(() => {
  const items: Array<{ name: string; endpoint: string; description: string; isDefault: boolean }> = []
  if (props.apiBaseUrl) {
    items.push({
      name: t('keys.endpoints.default'),
      endpoint: props.apiBaseUrl,
      description: '',
      isDefault: true,
    })
  }
  for (const ep of props.customEndpoints) {
    items.push({ ...ep, isDefault: false })
  }
  return items
})

// Rooms of one width and no half-empty last row: up to four in a line; an odd count from five on gives the default
// route the first line to itself.
const lead = computed(() => allEndpoints.value.length > 4 && allEndpoints.value.length % 2 === 1)
const columns = computed(() => {
  const count = allEndpoints.value.length - (lead.value ? 1 : 0)
  return count <= 4 ? count : [4, 3, 2].find((size) => count % size === 0) ?? 2
})

async function copy(url: string) {
  const success = await copyToClipboard(url, t('keys.endpoints.copied'))
  if (!success) return

  copiedEndpoint.value = url
  if (copiedResetTimer !== undefined) {
    window.clearTimeout(copiedResetTimer)
  }
  copiedResetTimer = window.setTimeout(() => {
    if (copiedEndpoint.value === url) {
      copiedEndpoint.value = null
    }
  }, 1800)
}

function tooltipHint(endpoint: string): string {
  return copiedEndpoint.value === endpoint
    ? t('keys.endpoints.copiedHint')
    : t('keys.endpoints.clickToCopy')
}

/** The address as read on the page: the host and any path, without the scheme every route shares. */
function displayAddress(endpoint: string): string {
  return endpoint.replace(/^https?:\/\//i, '').replace(/\/$/, '')
}

function speedTestUrl(endpoint: string): string {
  return `https://www.tcptest.cn/http/${encodeURIComponent(endpoint)}`
}

onBeforeUnmount(() => {
  if (copiedResetTimer !== undefined) {
    window.clearTimeout(copiedResetTimer)
  }
})
</script>

<template>
  <!-- Where requests go: every route is a room of one band, and every room is the same mirror: measure on the left wall,
       copy on the right, the route's name over its address between them. The address leaves out the scheme all routes
       share; copy takes the full one. On phones the other routes fold behind one room. One heading and one shape for all
       (owner, 7 December 2026: the default address wore the section's title and a badge, and wrapped onto three lines). -->
  <section v-if="allEndpoints.length > 0" ref="plate" class="ep" :data-dock="dock || undefined" :data-fold="folded || undefined" :data-expanded="expanded ? 'true' : undefined" :aria-labelledby="titleId">
    <h2 :id="titleId" class="ep-title">{{ t('keys.endpoints.title') }}</h2>
    <div class="ep-band">
      <ul class="ep-rooms" :style="{ '--ag-rooms': columns }" :data-lead="lead || undefined">
        <li v-for="(item, index) in allEndpoints" :key="index" class="ep-room" :data-default="item.isDefault ? 'true' : undefined" :data-extra="index > 0 ? 'true' : undefined">
          <a
            :href="speedTestUrl(item.endpoint)"
            target="_blank"
            rel="noopener noreferrer"
            class="ep-mark ep-test"
            :title="t('keys.endpoints.speedTest')"
            :aria-label="`${t('keys.endpoints.speedTest')} · ${item.name}`"
          >
            <Icon name="bolt" size="sm" />
          </a>
          <span class="ep-name">{{ item.name }}</span>
          <code
            class="ep-address"
            role="button"
            tabindex="0"
            :aria-label="`${item.name} · ${item.endpoint}`"
            @click="copy(item.endpoint)"
            @keydown.enter.prevent="copy(item.endpoint)"
            @keydown.space.prevent="copy(item.endpoint)"
          ><AddressText :value="displayAddress(item.endpoint)" /></code>
          <small v-if="item.description" class="ep-about">{{ item.description }}</small>
          <button type="button" class="ep-mark ep-copy" :aria-label="tooltipHint(item.endpoint)" @click="copy(item.endpoint)">
            <Icon :name="copiedEndpoint === item.endpoint ? 'check' : 'copy'" size="sm" />
          </button>
          <p class="input-hint" role="tooltip"><template v-if="item.description">{{ item.description }}<br /></template>{{ item.endpoint }}<br />{{ tooltipHint(item.endpoint) }}</p>
        </li>
      </ul>
      <button
        v-if="allEndpoints.length > 1"
        type="button"
        class="ep-toggle"
        :aria-expanded="expanded"
        data-testid="endpoints-toggle"
        @click="expanded = !expanded"
      >
        <span>{{ expanded ? t('keys.endpoints.fewer') : t('keys.endpoints.allRoutes', { count: allEndpoints.length }) }}</span>
        <Icon :name="expanded ? 'chevronDown' : 'chevronUp'" size="compact" aria-hidden="true" />
      </button>
    </div>
  </section>
</template>

<style scoped>
/* Under the count of the list it draws its own wall; under an empty list the frame has one there already. */
.ep:not(:first-child) { border-top: 1px solid var(--ag-wall) !important; }
.ep-rooms { display: grid; grid-template-columns: repeat(var(--ag-rooms), minmax(0, 1fr)); gap: 1px; margin: 0; padding: 0; list-style: none; background: var(--ag-wall); }
.ep-rooms[data-lead] > .ep-room:first-child { grid-column: 1 / -1; }
.ep-title { position: absolute; width: 1px; height: 1px; margin: 0; overflow: hidden; clip-path: inset(50%); }
.ep-room { container-type: inline-size; display: grid; grid-template-columns: var(--ag-size-lg) minmax(0, 1fr) var(--ag-size-lg); grid-template-rows: auto auto; align-content: center; min-height: var(--ag-row-list-tall); padding-block: var(--ag-space-03); background: var(--ag-paper); text-align: center; }
.ep-mark { display: inline-flex; grid-row: 1 / span 2; align-items: center; justify-content: center; width: var(--ag-control); height: var(--ag-control); place-self: center; }
.ep-mark:hover { background: var(--ag-hover); }
.ep-name { grid-column: 2; grid-row: 1; font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-2-share), transparent) !important; }
:root body .ep-address:not(#ag) { grid-column: 2; grid-row: 2; padding: 0; background: transparent !important; font-size: var(--ag-type-body); font-variant-ligatures: none; line-height: var(--ag-lead-body); cursor: pointer; }
/* A narrow room keeps an address of usual length on one line, and all rooms are equally narrow; a longer one breaks after
   its own signs. */
@container (max-width: 300px) { :root body .ep-address:not(#ag):not(#ag) { font-size: var(--ag-type-caption); } }
.ep-address:is(:hover, :focus-visible) { text-decoration: underline; text-underline-offset: 4px; }
.ep-test { grid-column: 1; }
.ep-copy { grid-column: 3; }
.ep-toggle { display: none; }
/* The plate stands at the foot of the frame: what a route says about itself hangs above it. */
@media (min-width: 1024px) { :root body .ep-room:is(:hover, :has(:focus-visible)) > .input-hint:not(#ag):not(#ag):not(#ag) { top: auto; bottom: calc(100% + 4px); } }
/* What a route says about itself takes the whole room. */
:root body .ep-room > .input-hint:not(#ag) { grid-column: 1 / -1; text-align: center; }
/* A finger gets no hint here: the press has copied the address already, and a line that opens would push the room away from
   under it (owner, 25 December 2026). What the route says about itself stands under its address instead. */
.ep-about { display: none; grid-column: 2; grid-row: 3; font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-2-share), transparent) !important; }
@media (hover: none) {
  :root body .ep-room > .input-hint:not(#ag):not(#ag) { display: none; }
  .ep-about { display: block; }
  .ep-room:has(> .ep-about) > .ep-mark { grid-row: 1 / span 3; }
}
/* The dock measures itself, not the window: beside the index a wide window leaves it a narrow column. */
.ep[data-dock] { container: ep / inline-size; position: sticky; bottom: 0; z-index: 10; margin-top: var(--ag-gap-section); padding-bottom: env(safe-area-inset-bottom); background: var(--ag-paper); }
@container ep (max-width: 959px) {
  /* Pairs; an odd first route, the default one, takes the whole line. */
  .ep-rooms { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .ep-room:first-child:nth-last-child(odd) { grid-column: 1 / -1; }
}
/* A phone, or a list with something chosen, keeps one line: the default route and the chevron at its right. Both stay
   where they are; the other routes open above them. */
.ep[data-fold] .ep-band { display: grid; grid-template-columns: minmax(0, 1fr) var(--ag-size-lg); gap: 1px; background: var(--ag-wall); }
.ep[data-fold] .ep-rooms { display: contents; }
.ep[data-fold] .ep-room[data-extra] { grid-column: 1 / -1; }
.ep[data-fold] .ep-room:not([data-extra]) { grid-column: 1; order: 1; }
.ep[data-fold]:not([data-expanded]) .ep-room[data-extra] { display: none; }
.ep[data-fold] .ep-toggle { display: grid; order: 2; place-items: center; background: var(--ag-paper); }
.ep[data-fold] .ep-toggle > span { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
</style>
