import { ref, shallowRef } from 'vue'
import type { NavSection } from './zones'

/** One destination the command palette can open. The sidebar publishes the visible set. */
export interface PaletteEntry {
  path: string
  query?: Record<string, string>
  label: string
  section: NavSection
  icon?: unknown
  /** Which sidebar list the entry comes from; admins see both. */
  view: 'customer' | 'admin' | 'account'
}

export const paletteEntries = shallowRef<PaletteEntry[]>([])
export const paletteOpen = ref(false)

export function openPalette(): void {
  paletteOpen.value = true
}

export function closePalette(): void {
  paletteOpen.value = false
}
