<template>
  <!-- One room of a page or dialog that sets something (ag-composition.css §12): its name in a band across the frame,
       a control of the whole room in either outer quarter, its fields in twin columns, its buttons as its floor. With
       `v-model:open` it folds: rare settings wait behind their name. -->
  <section class="ag-section" :aria-labelledby="titleId">
    <TitleCard :title="title" :title-id="titleId" :level="level" plain>
      <template #left><slot name="left" /></template>
      <template #right>
        <slot name="right">
          <button
            v-if="open !== undefined"
            type="button"
            class="btn btn-secondary"
            data-fold
            :aria-expanded="open"
            :aria-controls="bodyId"
            :aria-labelledby="titleId"
            @click="open = !open"
          >
            <Icon name="chevronDown" size="md" :class="open && 'rotate-180'" aria-hidden="true" />
          </button>
        </slot>
      </template>
    </TitleCard>
    <div v-if="$slots.default" v-show="open !== false" :id="bodyId" class="ag-form" :class="{ 'ag-form-bare': bare }" @invalid.capture="reveal"><slot /></div>
    <div v-if="$slots.foot" class="ag-floor"><slot name="foot" /></div>
  </section>
</template>

<script setup lang="ts">
import { useId } from 'vue'
import Icon from '@/components/icons/Icon.vue'
import TitleCard from './TitleCard.vue'

withDefaults(defineProps<{
  title: string
  level?: 2 | 3 | 4
  /** The content brings its own rooms (a table, rooms, readings) and touches the walls. */
  bare?: boolean
}>(), { level: 3 })
/** Without `v-model:open` the section does not fold. */
const open = defineModel<boolean | undefined>('open', { default: undefined })
const titleId = useId()
const bodyId = useId()

/** A field in a folded section can stop its form from being sent, and the browser cannot show why on a hidden field. */
function reveal(event: Event) {
  if (open.value !== false) return
  open.value = true
  ;(event.currentTarget as HTMLElement).style.display = ''
}
</script>
