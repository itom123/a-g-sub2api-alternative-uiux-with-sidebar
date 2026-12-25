import { computed, inject, provide, type ComputedRef, type InjectionKey, type Ref } from 'vue'
import type { MonitorRange } from '@/api/channelMonitorV2'
import { platformLabel } from '@/utils/platformColors'
import type { ModelStatus, StripCell } from './status'

export interface StatusSection { platform: string; label: string; items: ModelStatus[] }
export interface StatusBoard {
  range: Ref<MonitorRange>
  sections: ComputedRef<StatusSection[]>
  /** The parts of the range, the same for every model. */
  parts: ComputedRef<StripCell[]>
  span: ComputedRef<number>
  now: Ref<number>
  old: ComputedRef<boolean>
}
const KEY: InjectionKey<StatusBoard> = Symbol('model-status-board')

/** The busiest provider first; within one, the models that answered most of the range, so full strips stand on top. */
export function statusSections(statuses: Iterable<ModelStatus>): StatusSection[] {
  const groups = new Map<string, ModelStatus[]>()
  for (const status of statuses) groups.set(status.platform, [...(groups.get(status.platform) ?? []), status])
  const seen = (status: ModelStatus) => status.cells.filter(cell => cell.state !== 'none').length
  return [...groups].map(([platform, items]) => ({
    platform, label: platformLabel(platform),
    items: items.sort((a, b) => Number(b.state === 'issue') - Number(a.state === 'issue') || seen(b) - seen(a) || a.model.localeCompare(b.model)),
  })).sort((a, b) => b.items.length - a.items.length || a.label.localeCompare(b.label))
}
export function provideStatusBoard(input: { range: Ref<MonitorRange>; shown: ComputedRef<ModelStatus[]>; now: Ref<number>; old: ComputedRef<boolean> }): StatusBoard {
  const sections = computed(() => statusSections(input.shown.value))
  const parts = computed(() => input.shown.value[0]?.cells ?? [])
  const span = computed(() => parts.value.length ? parts.value[parts.value.length - 1]!.end - parts.value[0]!.start : 0)
  const board = { range: input.range, sections, parts, span, now: input.now, old: input.old }
  provide(KEY, board)
  return board
}
export function useStatusBoard(): StatusBoard {
  const board = inject(KEY)
  if (!board) throw new Error('A status instrument stands on a status board')
  return board
}
export const statusKey = (status: Pick<ModelStatus, 'platform' | 'model'>) => `${status.platform}:${status.model}`
