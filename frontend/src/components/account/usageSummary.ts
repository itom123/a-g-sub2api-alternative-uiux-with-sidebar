import { computed, inject, onBeforeUnmount, useId, type ComputedRef, type InjectionKey, type Ref } from 'vue'

export interface UsageSummary {
  /** The window's full name, as the details say it. */
  label: string
  /** Its name in a table row: the column already says that these are usage windows. */
  short: string
  caption: string
  percent: string
  utilization: number | null
  /** How close the window is to its limit, 0 to 100, whichever way it counts; none without a measurement. */
  load: number | null
  /** good / warn / crit by the window's thresholds; none without a measurement. */
  tone?: 'good' | 'warn' | 'crit'
}

/** What a row says besides its windows: a state that needs action (with a tone), a balance, today's traffic. */
export interface UsageNote {
  text: string
  /** Its figure stands at the right edge, like a window's percentage; a detail between the two. */
  value?: string
  detail?: string
  /** The whole sentence, when the text is its short form. */
  title?: string
  tone?: 'warn' | 'crit'
  /** Usage is still being read: the row keeps its place. */
  pending?: boolean
}

// The table row shares measurements with the mounted detail controls.
export const accountUsageSummaryKey: InjectionKey<Map<string, ComputedRef<UsageSummary>>> = Symbol('account-usage-summary')
export const accountUsageNotesKey: InjectionKey<Map<string, ComputedRef<UsageNote | null>>> = Symbol('account-usage-notes')
/** The part that is on screen while the details are folded away; loading waits for it, not for the hidden details. */
export const accountUsageAnchorKey: InjectionKey<Ref<HTMLElement | null>> = Symbol('account-usage-anchor')

/** Says one thing in the account's row for as long as the calling component lives. */
export function useUsageNote(note: () => UsageNote | null | undefined | false) {
  const notes = inject(accountUsageNotesKey, null)
  if (!notes) return
  const id = useId()
  notes.set(id, computed(() => note() || null))
  onBeforeUnmount(() => notes.delete(id))
}
