import type { SelectOption } from '@/components/common/Select.vue'
import type { MemberMode } from '@/utils/bulkRun'
import type { Group } from '@/types'

interface FieldBase {
  key: string
  label: string
  /** The value all chosen rows have now; the field starts with it. */
  initial?: unknown
  hint?: string
  /** Part of every change: it has no tick. */
  always?: boolean
}

/** One thing a bulk edit can change. It is sent only while it is ticked. */
export type BulkField = FieldBase & (
  | { kind: 'select'; options: SelectOption[] }
  /** Two or three words side by side. */
  | { kind: 'choice'; options: SelectOption[] }
  | { kind: 'switch' }
  /** `none` names the tick that takes the value away (sent as null): no limit, never. */
  | { kind: 'number'; min?: number; above?: number; max?: number; step?: number | 'any'; integer?: boolean; none?: string }
  /** `whole`: in whole yuan, as its own form asks for it. */
  | { kind: 'money'; min?: number; above?: number; whole?: boolean; none?: string }
  /** A moment, sent as Unix seconds. */
  | { kind: 'moment'; none?: string }
  /** An empty text is a slip, not a wish: `none` is the tick that empties it on every row. */
  | { kind: 'text'; maxLength?: number; lines?: number; none?: string }
  /** Add to, take from or replace a list of groups. */
  | { kind: 'groups'; groups: Array<Group & { account_count?: number }>; modes?: MemberMode[] }
  /** The page draws the field itself: slot `field-<key>`. */
  | { kind: 'slot'; check?: (value: unknown) => string }
)

const GROUP_MODES: MemberMode[] = ['add', 'remove', 'replace']
export const groupModes = (field: Extract<BulkField, { kind: 'groups' }>): MemberMode[] => field.modes ?? GROUP_MODES

export type BulkValues = Record<string, any>
