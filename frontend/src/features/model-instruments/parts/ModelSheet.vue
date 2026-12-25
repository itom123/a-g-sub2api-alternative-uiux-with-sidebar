<template>
  <BaseDialog :show="Boolean(board.opened.value)" :title="shown?.name ?? ''" width="normal" @close="board.close()">
    <ModelDetail v-if="shown" :key="`${shown.key}:${board.within.value}`" :item="shown" :start="board.within.value" />
    <template #footer>
      <button type="button" class="btn btn-secondary" @click="shown && board.copy(shown.name)"><Icon :name="done ? 'check' : 'copy'" size="sm" />{{ done ? copy.copied : copy.copy }}</button>
      <RouterLink to="/keys" class="btn btn-primary"><Icon name="key" size="sm" />{{ copy.createKey }}</RouterLink>
    </template>
  </BaseDialog>
</template>
<script setup lang="ts">
import { computed, shallowRef, watch } from 'vue'
import BaseDialog from '@/components/common/BaseDialog.vue'
import Icon from '@/components/icons/Icon.vue'
import { useBoard } from '../board'
import type { Instrument } from '../instruments'
import { useCopy } from '../messages'
import ModelDetail from './ModelDetail.vue'

const board = useBoard()
const copy = useCopy()
/** The last model stays in the sheet while it closes; an empty sheet would jump. */
const shown = shallowRef<Instrument | null>(null)
watch(board.opened, item => { if (item) shown.value = item }, { immediate: true })
const done = computed(() => shown.value != null && board.copied.value === shown.value.name)
</script>
