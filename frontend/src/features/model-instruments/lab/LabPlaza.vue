<template>
  <component :is="views[design]" :key="design" />
  <ModelSheet />
  <DesignChooser page="plaza" />
</template>
<script setup lang="ts">
import '../instruments.css'
import { computed, type Component } from 'vue'
import type { ModelPlazaGroup } from '@/api/modelPlaza'
import { provideBoard } from '../board'
import { buildSections, undrawnModels } from '../instruments'
import ModelSheet from '../parts/ModelSheet.vue'
import { useModelStatuses } from '../status'
import PlazaBalance from '../views/PlazaBalance.vue'
import PlazaDensity from '../views/PlazaDensity.vue'
import PlazaDials from '../views/PlazaDials.vue'
import PlazaDrawer from '../views/PlazaDrawer.vue'
import PlazaPlate from '../views/PlazaPlate.vue'
import PlazaRuler from '../views/PlazaRuler.vue'
import DesignChooser from './DesignChooser.vue'
import { useDesign } from './designs'

const props = defineProps<{ groups: ModelPlazaGroup[] }>()
const { design } = useDesign('plaza')
const views: Record<string, Component> = { A1: PlazaRuler, A2: PlazaPlate, A3: PlazaDrawer, A4: PlazaDensity, A5: PlazaBalance, A6: PlazaDials }
const { statuses } = useModelStatuses('24h')
provideBoard(computed(() => buildSections(props.groups)), statuses, computed(() => undrawnModels(props.groups)))
</script>
