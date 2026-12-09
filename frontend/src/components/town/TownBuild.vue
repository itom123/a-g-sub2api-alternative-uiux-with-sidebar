<template>
  <!-- 施工 (stage 4): the player's own building. With a tool in hand the map's taps and strokes become orders, never
       changes to the town on screen: the town builds them at its next call, with its own coins and goods, within its
       编制 and the homes its use keeps. Orders on their way stand as ghosts where they will go. -->
  <section class="ag-town-build" data-testid="town-build" :aria-label="t('town.build.title')">
    <header class="ag-town-build-head">
      <p class="account-caption">{{ t('town.build.title') }}</p>
      <button type="button" class="btn btn-secondary btn-sm" data-testid="town-build-close" @click="close">{{ t('town.build.close') }}</button>
    </header>
    <div class="ag-town-build-tools" role="toolbar" :aria-label="t('town.build.toolsLabel')">
      <button v-for="b in basics" :key="b.key" type="button" class="btn btn-secondary btn-sm" :aria-pressed="selected === b.key" :data-tool="b.key" @click="pick(b.key, b.tool)">
        {{ t(`town.build.tools.${b.key}`) }}
      </button>
    </div>
    <ul class="ag-town-build-kinds" data-testid="town-build-kinds">
      <li v-for="k in palette" :key="k.kind" :data-kind="k.kind" :data-state="stateOf(k)">
        <button type="button" :aria-pressed="selected === k.kind" :disabled="stateOf(k) !== 'ok'" @click="pick(k.kind, { tool: 'place', kind: k.kind })">
          <b>{{ t(`town.kinds.${k.kind}`) }}</b>
          <small>{{ cost(k) }}</small>
          <small v-if="quotaOf(k.kind)" :data-tone="stateOf(k) === 'full' ? 'warn' : undefined">{{ t('town.build.quota', quotaOf(k.kind)!) }}</small>
          <small v-if="stateOf(k) === 'locked'">{{ k.unlock.citizens > 0 ? t('town.build.lockedCitizens', { count: k.unlock.citizens }) : t('town.build.locked', { count: k.unlock.residents }) }}</small>
        </button>
      </li>
    </ul>
    <p class="ag-town-note">{{ selected ? t('town.build.placing') : t('town.build.hint') }}</p>
    <p v-if="status" class="ag-town-line" role="status" data-testid="town-build-status">{{ status }}</p>
  </section>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import type { TownQuota } from '@/api/town'
import type { TownPaletteKind, TownTool } from './town'

const props = defineProps<{
  palette: TownPaletteKind[]
  quota?: TownQuota | null
  /** How the last order went (sent, waiting, built, refused and why). */
  status?: string
}>()
const emit = defineEmits<{ tool: [tool: TownTool | null]; close: [] }>()
const { t } = useI18n()

const basics: Array<{ key: string; tool: TownTool }> = [
  { key: 'home', tool: { tool: 'home' } },
  { key: 'road', tool: { tool: 'road' } },
  { key: 'pave', tool: { tool: 'pave' } },
  { key: 'lawn', tool: { tool: 'ground', ground: 'lawn' } },
  { key: 'flowers', tool: { tool: 'ground', ground: 'flowers' } },
  { key: 'bulldoze', tool: { tool: 'bulldoze' } }
]
const selected = ref<string | null>(null)
function pick(key: string, tool: TownTool) {
  if (selected.value === key) { selected.value = null; emit('tool', null); return }
  selected.value = key
  emit('tool', tool)
}
function close() {
  selected.value = null
  emit('tool', null)
  emit('close')
}
const quotaOf = (kind: string) => {
  const k = props.quota?.kinds.find((q) => q.kind === kind)
  return k ? { used: k.used, cap: k.cap } : null
}
/** Locked (the town lacks the people yet), full (its 编制 is used up), or ready to place. */
const stateOf = (k: TownPaletteKind) => (k.locked ? 'locked' : (quotaOf(k.kind)?.used ?? 0) >= (quotaOf(k.kind)?.cap ?? Infinity) ? 'full' : 'ok')
const cost = (k: TownPaletteKind) => [t('town.build.coins', { count: k.coins }), ...Object.entries(k.materials).filter(([, n]) => n > 0).map(([g, n]) => `${t(`town.goods.${g}`)} ${n}`)].join(' · ')
defineExpose({ clear: () => { selected.value = null } })
</script>
