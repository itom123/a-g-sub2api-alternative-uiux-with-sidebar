<template>
  <!-- An address, cut where it reads: in a list the name first and the domain (and a deleted account) under it, on a card
       one line that breaks at the domain. -->
  <span class="ag-cell-lines usage-user">
    <template v-if="email">
      <span class="ag-cell-link">{{ name }}</span><wbr><span class="ag-cell-note"><span class="usage-domain">{{ domain }}</span><span v-if="deleted" class="usage-gone"> · {{ t('admin.usage.userDeletedBadge') }}</span></span>
    </template>
    <span v-else>#{{ id }}</span>
  </span>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const props = defineProps<{ id: number; email?: string | null; deleted?: boolean }>()
const { t } = useI18n()
const at = computed(() => props.email?.lastIndexOf('@') ?? -1)
const name = computed(() => at.value > 0 ? props.email!.slice(0, at.value) : props.email)
const domain = computed(() => at.value > 0 ? props.email!.slice(at.value) : '')
</script>

<style scoped>
/* At the left wall in a list's first column, on its axis in any other. */
.table-wrapper .usage-user { max-width: 100%; }
.table-wrapper td:first-child .usage-user { justify-items: start; text-align: left; }
.table-wrapper .usage-user > wbr { display: none; }
.table-wrapper .usage-user > span { max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
/* Where both do not fit, the domain gives way; that the account is gone is always said. */
.table-wrapper .ag-cell-lines.usage-user > .ag-cell-note { display: flex; }
.table-wrapper .usage-domain { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.table-wrapper .usage-gone { flex: none; white-space: pre; }
.data-card-list .usage-user { display: inline; text-align: start; }
:root body .data-card-list .usage-user > .ag-cell-note:not(#ag):not(#ag):not(#ag) { font-size: inherit; line-height: inherit; }
</style>
