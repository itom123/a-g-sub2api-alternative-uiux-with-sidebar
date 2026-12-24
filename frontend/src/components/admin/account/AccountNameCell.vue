<template>
  <div class="ag-account-name" :data-card="mobile ? '' : undefined">
    <!-- Two lines: the name, and the address it signs in with. In a row a long one ends in dots (whole in its title); on a
         card both wrap. A key's name leads to its provider's page. -->
    <a v-if="homepage" :href="homepage" :title="`${name} · ${homepage}`" target="_blank" rel="noopener noreferrer" class="ag-account-name-line ag-cell-link">{{ name }}</a>
    <RecordName v-else-if="mobile" :name="name" />
    <span v-else class="ag-account-name-line" :title="name">{{ name }}</span>
    <span v-if="email" class="ag-account-mail" :title="[email, organisation].filter(Boolean).join(' · ')"><BreakingText :text="email" /></span>
  </div>
</template>

<script setup lang="ts">
import BreakingText from '@/components/common/BreakingText.vue'
import RecordName from '@/components/common/RecordName.vue'

defineProps<{ name: string; email?: string; organisation?: string; homepage?: string; mobile?: boolean }>()
</script>

<style scoped>
.ag-account-name { display: grid; grid-template-columns: minmax(0, 1fr); justify-items: start; min-width: 0; }
:root body .ag-account-name > :is(.ag-account-name-line, .ag-account-mail):not(#ag) { overflow: hidden; max-width: 100%; text-overflow: ellipsis; white-space: nowrap; }
:root body .ag-account-name > .ag-account-name-line:not(#ag):not(#ag):not(#ag) { font-size: var(--ag-type-body); font-weight: 600; line-height: var(--ag-lead-body); }
:root body .ag-account-name > .ag-account-mail:not(#ag):not(#ag):not(#ag) { font-size: var(--ag-type-caption); font-weight: 400; line-height: var(--ag-lead-caption); color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-2-share), transparent) !important; }
:root body .ag-account-name[data-card] > :is(.ag-account-name-line, .ag-account-mail):not(#ag) { overflow: visible; overflow-wrap: anywhere; white-space: normal; }
:root body .ag-account-name[data-card] > .ag-account-mail:not(#ag) { overflow-wrap: break-word; }
</style>
