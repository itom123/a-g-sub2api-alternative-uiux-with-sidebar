<template>
  <!-- C2. Which group opens which model (pack: H15, I05). A closed block is a yes, a line a no, a frame with a name says who
       answers instead. The row and the column of the pointer light up, and their blocks show the price. -->
  <div ref="root" class="ins ins-gates" :data-set="phase" :data-wide="groups.length > 6 || undefined" data-testid="instrument-gates" @pointerleave="clear" @keydown="moveBetween">
    <div class="ins-gates-scroll" tabindex="-1">
      <table :style="{ '--groups': groups.length }">
        <colgroup><col class="ins-gates-name" /><col v-for="group in groups" :key="group.id" /><col class="ins-gates-rest" /></colgroup>
        <thead><tr><td></td><th v-for="group in groups" :key="group.id" scope="col" :data-on="column === group.id || undefined" @pointerenter="column = group.id; board.point(null)"><RouterLink :to="{ path: '/model-plaza', query: { group: group.id } }" :title="copy.prices" @focus="column = group.id" @blur="column = null"><span>{{ group.name }}</span><strong>{{ group.rate }}×</strong></RouterLink></th><td></td></tr></thead>
        <tbody v-for="section in board.sections.value" :key="section.platform">
          <tr class="ins-density-provider"><th :colspan="groups.length + 2" scope="rowgroup"><header class="ins-head" data-alone><h3><PlatformIcon :platform="section.platform" size="md" aria-hidden="true" />{{ section.label }}</h3></header></th></tr>
          <tr v-for="(item, index) in section.items" :key="item.key" class="ins-gate-row" :data-ins="item.key" :data-on="board.active.value === item.key || undefined" :style="{ '--i': index }" tabindex="0" :aria-label="fill(copy.open, { model: item.name })" @click="board.open(item.key)" @keydown.enter.self.prevent="board.open(item.key)" @keydown.space.self.prevent="board.open(item.key)" @focus="board.point(item.key)" @blur="board.point(null)">
            <th scope="row"><ModelName :item="item" /></th>
            <td v-for="group in groups" :key="group.id" :data-on="column === group.id || undefined" @pointerenter="aim(item.key, group.id)">
              <span v-if="gate(item, group.id)" class="ins-gate" :data-routed="routed(item, group.id) || undefined" :title="routed(item, group.id) ? fill(copy.served, { model: gate(item, group.id)!.served! }) : undefined"><span class="sr-only">{{ copy.has }} </span><em v-if="routed(item, group.id)"><Icon name="arrowRight" size="xs" /><PlatformIcon :platform="gate(item, group.id)!.platform" size="sm" aria-hidden="true" /><span>{{ gate(item, group.id)!.served }}</span></em><b>{{ board.price(gate(item, group.id)!.prices.output) }}</b></span>
              <span v-else class="ins-gate-none"><span class="sr-only">{{ copy.hasNot }}</span></span>
            </td>
            <td aria-hidden="true"></td>
          </tr>
        </tbody>
      </table>
    </div>
    <UndrawnList />
    <footer class="ins-foot" aria-hidden="true"><span><i class="ins-key-gate" />{{ copy.has }}</span><span><i class="ins-key-routed" />{{ copy.answers }}</span><span><i class="ins-lamp" data-state="none" />{{ copy.hasNot }}</span></footer>
  </div>
</template>
<script setup lang="ts">
import { computed, ref } from 'vue'
import PlatformIcon from '@/components/common/PlatformIcon.vue'
import Icon from '@/components/icons/Icon.vue'
import type { ModelPlazaGroup } from '@/api/modelPlaza'
import { moveBetween, useBoard } from '../board'
import { groupFacts } from '../groups'
import type { Instrument } from '../instruments'
import { fill, useCopy } from '../messages'
import ModelName from '../parts/ModelName.vue'
import UndrawnList from '../parts/UndrawnList.vue'
import { useReveal } from '../reveal'

const props = defineProps<{ groups: ModelPlazaGroup[] }>()
const board = useBoard()
const copy = useCopy()
const root = ref<HTMLElement | null>(null)
const phase = useReveal(root)
const groups = computed(() => groupFacts(props.groups))
const column = ref<number | null>(null)
const gate = (item: Instrument, group: number) => item.offers.find(offer => offer.groupId === group)
const routed = (item: Instrument, group: number) => { const offer = gate(item, group); return Boolean(offer?.served && !item.served) }
function aim(key: string, group: number) { board.point(key); column.value = group }
function clear() { column.value = null; board.point(null) }
</script>
