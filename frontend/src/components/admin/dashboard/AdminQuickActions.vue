<template>
  <section v-if="actions.length" class="card ag-quick-actions" data-testid="dashboard-quick-actions">
    <h2 class="ag-card-title">{{ t('admin.dashboard.quickActions') }}</h2>
    <ul class="ag-quick-grid" :data-count="actions.length">
      <li v-for="action in actions" :key="action.path">
        <router-link :to="action.path" class="ag-quick-tile" :data-zone="zoneForPath(action.path)">
          <span class="ag-quick-icon" aria-hidden="true">
            <component :is="action.entry.icon" v-if="action.entry.icon" />
          </span>
          <span class="ag-quick-copy">
            <span class="ag-quick-name">{{ action.entry.label }}</span>
            <span class="ag-quick-desc">{{ t(`admin.dashboard.quickDesc.${action.desc}`) }}</span>
          </span>
          <Icon name="chevronRight" size="sm" class="ag-quick-arrow" aria-hidden="true" />
        </router-link>
      </li>
    </ul>
  </section>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'
import { paletteEntries } from '@/navigation/palette'
import { zoneForPath } from '@/navigation/zones'
import { pickQuickActions } from './quickActions'

const { t } = useI18n()
// The sidebar publishes every page this console can open (with its gates applied) to the command palette.
const actions = computed(() => pickQuickActions(paletteEntries.value))
</script>
