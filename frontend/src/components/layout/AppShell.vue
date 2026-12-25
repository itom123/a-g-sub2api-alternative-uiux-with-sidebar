<template>
  <!-- One sidebar and one header for the whole visit. Every page used to bring its own, so each click took the window down
       and built it again (owner, 25 December 2026). Only <main> changes, and usePageStage changes it without a flash. -->
  <div
    :class="{ 'ag-shell min-h-screen bg-gray-50 dark:bg-dark-950': !bare }"
    :data-zone="bare ? undefined : zone"
    :style="bare ? undefined : { '--ag-header-height': `${headerHeight}px` }"
  >
    <AppSidebar v-if="!bare" />

    <div
      :class="bare ? undefined : ['ag-app-main relative min-h-screen min-w-0', sidebarCollapsed ? 'lg:ml-0' : 'lg:ml-64']"
    >
      <AppHeader v-if="!bare" ref="headerRef" />

      <Transition :css="false" @leave="stage.onLeave" @before-enter="stage.onBeforeEnter" @enter="stage.onEnter">
        <main
          ref="pageRef"
          :key="pageKey"
          :class="bare ? undefined : 'ag-workspace p-4 md:p-6'"
          :role="bare ? 'presentation' : undefined"
          :data-zone="bare ? undefined : zone"
          :style="bare ? undefined : { '--ag-sidebar-width': sidebarCollapsed ? '0px' : '256px' }"
        >
          <HubTabs v-if="!bare" />
          <slot><component :is="page" /></slot>
        </main>
      </Transition>
    </div>

    <CommandPalette v-if="!bare" />
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, provide, ref, watch, type VNode } from 'vue'
import { useResizeObserver } from '@vueuse/core'
import { useRoute } from 'vue-router'
import { useAppStore } from '@/stores'
import { zoneForPath } from '@/navigation/zones'
import { IN_SHELL } from './inShell'
import { useSteadyScroll } from '@/composables/useSteadyScroll'
import { usePageStage } from '@/composables/usePageStage'
import { closeHeaderPanels } from '@/composables/useHeaderPanel'
import AppSidebar from './AppSidebar.vue'
import AppHeader from './AppHeader.vue'
import HubTabs from './HubTabs.vue'
import CommandPalette from './CommandPalette.vue'

const props = withDefaults(defineProps<{
  /** The page from RouterView. Without one, the slot is the page (AppLayout.vue on its own). */
  page?: VNode
  /** The page draws its own frame: no sidebar, no header, no margins. */
  bare?: boolean
  /** False: the page before leaves the screen at once (private content). */
  hold?: boolean
}>(), { page: undefined, bare: false, hold: true })

provide(IN_SHELL, true)

const appStore = useAppStore()
const route = useRoute()
const stage = usePageStage(() => props.hold && !props.bare)
onBeforeUnmount(stage.show)
const pageRef = ref<HTMLElement | null>(null)
useSteadyScroll(pageRef)

// A page is new when its component is: the same page with another query stays as it is, as in RouterView.
let last: unknown
let count = 0
const pageKey = computed(() => {
  const type = props.page?.type
  if (type !== last) { last = type; count += 1 }
  return count
})

// What hung open belongs to the page that was left.
watch(() => route.path, closeHeaderPanels)

const headerRef = ref<InstanceType<typeof AppHeader> | null>(null)
const headerHeight = ref(64)
// The mobile header has two rows and can grow with translated labels or text zoom.
useResizeObserver(computed(() => headerRef.value?.$el as HTMLElement | undefined), ([entry]) => {
  if (entry) headerHeight.value = entry.target.getBoundingClientRect().height
})
const sidebarCollapsed = computed(() => appStore.sidebarCollapsed)
// Every element below inherits the page's zone ink and tint (styles/ag-system.css).
const zone = computed(() => zoneForPath(route.path ?? ''))
</script>

<style>
/* The page that is being built: in its place and at its size, not on the screen, and not a reason for a scrollbar. */
.ag-app-main:has(> main[data-coming]) { overflow: clip; }
.ag-app-main > main[data-coming] { position: absolute; inset: var(--ag-header-height) 0 auto; opacity: 0; pointer-events: none; }
</style>
