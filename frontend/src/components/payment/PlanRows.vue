<template>
  <!-- Plans side by side share the lines of their row (PlanRoom), so a row of them is one picture and one frame. Where they
       fill several rows, and for every plan on a phone, each row is a frame of its own, 16px apart, and stands free under
       the tabs: one plan's button never touches the next one's name. The slot is given the row too: only plans that stand
       beside each other keep a line for what a neighbour has. -->
  <div v-if="rows.length > 1" class="ag-frameless plan-rows">
    <div v-for="row in rows" :key="row[0].id" class="ag-rooms ag-frame pay-plans" :style="{ '--ag-rooms': row.length }">
      <template v-for="item in row" :key="item.id"><slot :item="item" :row="row" /></template>
    </div>
  </div>
  <div v-else class="ag-rooms pay-plans" :style="{ '--ag-rooms': items.length }">
    <template v-for="item in items" :key="item.id"><slot :item="item" :row="items" /></template>
  </div>
</template>

<script setup lang="ts" generic="Item extends { id: number }">
import { computed } from 'vue'
import { useMediaQuery } from '@vueuse/core'

const props = defineProps<{
  items: Item[]
  /** How many stand side by side on a wide window (rooms.ts, roomColumns). */
  columns: number
  /** The same below 1280px, where the open index takes its share; `columns` when left out. On a phone one. */
  narrow?: number
}>()
defineSlots<{ default?: (props: { item: Item; row: Item[] }) => unknown }>()

const phone = useMediaQuery('(max-width: 767px)')
const small = useMediaQuery('(max-width: 1279px)')
const rows = computed(() => {
  const abreast = phone.value ? 1 : small.value ? props.narrow ?? props.columns : props.columns
  return Array.from({ length: Math.ceil(props.items.length / abreast) }, (_, row) => props.items.slice(row * abreast, (row + 1) * abreast))
})
</script>

<style scoped>
.plan-rows { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--ag-gap-group); }
.pay-plans { align-items: stretch; }
</style>
