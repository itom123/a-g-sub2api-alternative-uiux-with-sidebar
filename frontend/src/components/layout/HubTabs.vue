<template>
  <nav v-if="hub" class="ag-hub-tabs" :aria-label="t('nav.hubTabs')" data-testid="hub-tabs">
    <router-link
      v-for="tab in hub.tabs"
      :key="tab.path"
      :to="tab.path"
      class="ag-hub-tab"
      :aria-current="route.path === tab.path ? 'page' : undefined"
    >
      {{ t(tab.labelKey) }}
    </router-link>
  </nav>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { hubForPath } from '@/navigation/zones'

// Sibling pages that share one sidebar entry show their tabs here, above the page content.
const route = useRoute()
const { t } = useI18n()
const hub = computed(() => hubForPath(route.path ?? ''))
</script>
