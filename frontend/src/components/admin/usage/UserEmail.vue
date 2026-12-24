<template>
  <!-- An address, cut where it reads: in a list the name first and the domain (and a deleted account) under it, on a card
       one line that breaks at the domain. -->
  <span class="ag-cell-lines usage-user">
    <template v-if="email">
      <span class="ag-cell-link">{{ name }}</span><wbr><span class="ag-cell-note">{{ domain }}<template v-if="deleted"> · {{ t('admin.usage.userDeletedBadge') }}</template></span>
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
.table-wrapper .usage-user { justify-items: start; max-width: 100%; text-align: left; }
.table-wrapper .usage-user > wbr { display: none; }
.table-wrapper .usage-user > span { max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.data-card-list .usage-user { display: inline; }
:root body .data-card-list .usage-user > .ag-cell-note:not(#ag):not(#ag):not(#ag) { font-size: inherit; line-height: inherit; }
</style>
