<template>
  <!-- The address a set-up flow writes into the client (owner, 7 December 2026: endpoint list, CC Switch, Use Key and
       WorkBuddy should agree on routes). Only shown when more than one route is configured; Default is the configured
       default address. Choosing a route here changes only this set-up, never the key's group. -->
  <label v-if="routes.length > 1" class="ag-setup-route">
    <span>{{ t('keys.setupRoute.label') }}</span>
    <select :value="modelValue" data-testid="setup-route-select" @change="emit('update:modelValue', ($event.target as HTMLSelectElement).value)">
      <option v-for="route in routes" :key="route.endpoint || 'default'" :value="route.endpoint">{{ route.name }} · {{ (route.display ?? route.endpoint) ? (route.display ?? route.endpoint).replace(/^https?:\/\//i, '') : t('keys.setupRoute.thisSite') }}</option>
    </select>
  </label>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'

/** endpoint '' is the default route: the flow keeps its own base address and fallback; display names that address. */
export interface SetupRoute { name: string; endpoint: string; display?: string }
defineProps<{ routes: SetupRoute[]; modelValue: string }>()
const emit = defineEmits<{ 'update:modelValue': [value: string] }>()
const { t } = useI18n()
</script>
