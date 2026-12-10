<template>
  <div class="ag-shell min-h-screen bg-gray-50 dark:bg-dark-950" :data-zone="zone" :style="{ '--ag-header-height': `${headerHeight}px` }">

    <!-- Sidebar -->
    <AppSidebar />

    <!-- Main Content Area -->
    <div
      class="ag-app-main relative min-h-screen min-w-0"
      :class="[sidebarCollapsed ? 'lg:ml-0' : 'lg:ml-64']"
    >
      <!-- Header -->
      <AppHeader ref="headerRef" />

      <!-- Main Content -->
      <main class="ag-workspace p-4 md:p-6" :style="{ '--ag-sidebar-width': sidebarCollapsed ? '0px' : '256px' }">
        <HubTabs />
        <slot />
      </main>
    </div>

    <CommandPalette />
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useResizeObserver } from '@vueuse/core'
import { useRoute } from 'vue-router'
import { useAppStore } from '@/stores'
import { zoneForPath } from '@/navigation/zones'
import AppSidebar from './AppSidebar.vue'
import AppHeader from './AppHeader.vue'
import HubTabs from './HubTabs.vue'
import CommandPalette from './CommandPalette.vue'

const appStore = useAppStore()
const route = useRoute()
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
