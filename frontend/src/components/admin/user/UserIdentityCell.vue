<template>
  <!-- Who a row is about: the initial in its square, the address beside it, a second line under the address. In a table the
       address keeps to one line and shortens (its title is whole); on a card it is written out. -->
  <div class="ag-identity">
    <!-- Using AG_> now: a call in the last five minutes (owner, 6 December: "a green icon if they are using AG_>"). A square
         that breathes, flush on the outer lower right corner of the initial's square. -->
    <span class="ag-avatar-wrap">
      <div class="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary-100 dark:bg-primary-900/30">
        <span class="text-sm font-medium text-primary-700 dark:text-primary-300">{{ initial ?? name.charAt(0).toUpperCase() }}</span>
      </div>
      <span v-if="live" class="ag-live-dot ag-avatar-presence" data-testid="user-live" :title="t('admin.dashboard.activeNow')" />
    </span>
    <span class="ag-identity-lines">
      <span v-if="live" class="sr-only">{{ t('admin.dashboard.activeNow') }}</span>
      <RouterLink v-if="to" :to="to" :title="name" class="ag-identity-name ag-cell-link"><BreakingText :text="name" /></RouterLink>
      <button v-else-if="opens" type="button" :title="name" class="ag-identity-name ag-cell-link" @click="emit('open')"><span><BreakingText :text="name" /></span></button>
      <span v-else :title="name" class="ag-identity-name"><BreakingText :text="name" /></span>
      <span v-if="detail" :title="detail" class="ag-identity-detail">{{ detail }}</span>
    </span>
  </div>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import type { RouteLocationRaw } from 'vue-router'
import BreakingText from '@/components/common/BreakingText.vue'

defineProps<{
  name: string
  /** A smaller line under the name. */
  detail?: string
  /** The letter in the square when the name is not the user's own (a user without an address). */
  initial?: string
  live?: boolean
  /** The name leads to a page. */
  to?: RouteLocationRaw
  /** The name opens something on this page. */
  opens?: boolean
}>()
const emit = defineEmits<{ open: [] }>()
const { t } = useI18n()
</script>

<style scoped>
.ag-identity { display: grid; grid-template-columns: auto minmax(0, 1fr); align-items: center; gap: var(--ag-space-03); min-width: 0; }
.ag-identity-lines { display: grid; justify-items: start; min-width: 0; }
.ag-identity-lines > * { max-width: 100%; }
:root body .ag-identity-name:not(#ag) { overflow: hidden; line-height: var(--ag-lead-body); text-align: left; text-overflow: ellipsis; white-space: nowrap; }
.ag-identity-name > span { display: block; overflow: hidden; text-overflow: ellipsis; }
:root body .ag-identity-detail:not(#ag):not(#ag):not(#ag) { overflow: hidden; font-size: var(--ag-type-caption); font-weight: 400; line-height: var(--ag-lead-caption); text-overflow: ellipsis; white-space: nowrap; color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-2-share), transparent) !important; }
/* On a card the square, the check mark before it and a one-line address share one centre line. */
.data-card .ag-identity { align-items: start; }
.data-card .ag-identity-lines { align-content: center; min-height: 32px; }
:root body .data-card .ag-identity-name:not(#ag):not(#ag) { font-weight: 600; white-space: normal; overflow-wrap: anywhere; }
/* A row shortens the second line; a card writes it out. */
:root body .data-card .ag-identity-detail:not(#ag):not(#ag):not(#ag):not(#ag) { white-space: normal; overflow-wrap: anywhere; }
</style>
