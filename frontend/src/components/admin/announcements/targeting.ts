import type {
  AnnouncementCondition,
  AnnouncementConditionType,
  AnnouncementOperator,
  AnnouncementTargeting
} from '@/types'

/** What a condition is answered with. */
export type ConditionKind = 'users' | 'groups' | 'money' | 'days' | 'domains' | 'role'

export const CONDITION_KINDS: Record<AnnouncementConditionType, ConditionKind> = {
  user: 'users',
  subscription: 'groups',
  balance: 'money',
  recharged: 'money',
  registered_days: 'days',
  unused_days: 'days',
  email_domain: 'domains',
  role: 'role'
}
export const CONDITION_TYPES = Object.keys(CONDITION_KINDS) as AnnouncementConditionType[]

export const operatorsOf = (type: AnnouncementConditionType): AnnouncementOperator[] => {
  switch (CONDITION_KINDS[type]) {
    case 'money': return ['gte', 'gt', 'lte', 'lt', 'eq']
    case 'days': return ['gte', 'lte']
    default: return ['in', 'not_in']
  }
}

export const MAX_TARGET_USERS = 1000

export function newCondition(type: AnnouncementConditionType): AnnouncementCondition {
  const operator = operatorsOf(type)[0]
  switch (CONDITION_KINDS[type]) {
    case 'users': return { type, operator, user_ids: [] }
    case 'groups': return { type, operator, group_ids: [] }
    case 'domains': return { type, operator, values: [] }
    case 'role': return { type, operator, values: ['user'] }
    case 'days': return { type, operator, value: 30 }
    default: return { type, operator, value: 0 }
  }
}

export const targetingForUsers = (ids: number[]): AnnouncementTargeting => ({
  any_of: [{ all_of: [{ type: 'user', operator: 'in', user_ids: [...ids] }] }]
})

/** The first thing that keeps the rules from being saved, as a key under `bulk.audience.problems`. */
export function targetingProblem(targeting: AnnouncementTargeting | null | undefined): string {
  const groups = targeting?.any_of ?? []
  if (groups.length > 50) return 'tooManyGroups'
  for (const group of groups) {
    const conditions = group.all_of ?? []
    if (!conditions.length) return 'noCondition'
    if (conditions.length > 50) return 'tooManyConditions'
    for (const condition of conditions) {
      switch (CONDITION_KINDS[condition.type]) {
        case 'users':
          if (!condition.user_ids?.length) return 'noUser'
          if (condition.user_ids.length > MAX_TARGET_USERS) return 'tooManyUsers'
          break
        case 'groups':
          if (!condition.group_ids?.length) return 'noPackage'
          break
        case 'domains':
          if (!condition.values?.length || condition.values.some((value) => /[@\s]/.test(value))) return 'noDomain'
          if (condition.values.length > 100) return 'tooManyDomains'
          break
        case 'role':
          if (!condition.values?.length) return 'noRole'
          break
        case 'days': {
          const days = condition.value ?? 0
          if (!Number.isInteger(days) || days < 0 || days > 36500) return 'days'
          break
        }
        case 'money':
          if (!Number.isFinite(condition.value ?? 0)) return 'amount'
      }
    }
  }
  return ''
}

/** "example.com, @Example.org" as the domains it names. */
export const readDomains = (text: string): string[] =>
  [...new Set(text.split(/[\s,;，；、]+/).map((value) => value.trim().toLowerCase().replace(/^@/, '')).filter(Boolean))]
