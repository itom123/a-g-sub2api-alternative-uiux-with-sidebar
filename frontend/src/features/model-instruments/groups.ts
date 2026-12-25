import { formatCny } from '@/utils/currency'
import { fill, useCopy } from './messages'
import type { ModelPlazaGroup } from '@/api/modelPlaza'
import { groupDisplayName } from '@/utils/groupDisplayName'
import { platformLabel } from '@/utils/platformColors'

/** Where `groupDisplayName` has cut the provider from the name and nothing else says it. */
export const nameWithoutProvider = (name: string, platform: string) => name !== groupDisplayName(name, platform)
/** A group's name in running text, whole again. */
export const groupTitle = (name: string, platform: string) => nameWithoutProvider(name, platform) ? `${platformLabel(platform)} ${groupDisplayName(name, platform)}` : name

export interface GroupFacts { id: number; name: string; raw: string; platform: string; rate: number; kind: 'metered' | 'subscription' | 'exclusive'; count: number; routes: number }
/** The groups of the reader: pay as you go first, then the exclusive ones, then subscriptions; the lowest rate first. */
export function groupFacts(groups: ModelPlazaGroup[]): GroupFacts[] {
  const order = { metered: 0, exclusive: 1, subscription: 2 }
  return groups.map(group => {
    const models = group.models.filter(model => model.name !== '__other__')
    return {
      id: group.id, name: groupDisplayName(group.name, group.platform), raw: group.name, platform: group.platform, rate: group.user_rate_multiplier ?? group.rate_multiplier,
      kind: group.subscription_type === 'subscription' ? 'subscription' as const : group.is_exclusive ? 'exclusive' as const : 'metered' as const,
      count: models.length, routes: models.filter(model => model.served_model).length,
    }
  }).sort((a, b) => order[a.kind] - order[b.kind] || a.rate - b.rate || a.id - b.id)
}

/**
 * What the owner wrote of a group, without a list of routes ("a → b") and the sentence that announces it: such a list is
 * written by hand and grows old, and the wires and the names on the dial show the routes as they are.
 */
export function groupNote(description: string | undefined): string {
  const lines = (description ?? '').split('\n').map(line => line.trim()).filter(Boolean)
  const kept = lines.filter(line => !/→|->|=>/.test(line)).join('\n')
  return kept.length === lines.join('\n').length ? kept : kept.replace(/[^。.!！?？\n]*[:：]\s*$/, '').trim()
}

/** What a group allows, in words: its quota, its pace, how hard a model may think, its own peak hours. */
export function useGroupFacts() {
  const copy = useCopy()
  return (group: ModelPlazaGroup): string[] => {
    const limits = ([[copy.value.day, group.daily_limit_usd], [copy.value.week, group.weekly_limit_usd], [copy.value.month, group.monthly_limit_usd]] as const)
      .filter(([, value]) => value != null && value >= 0).map(([word, value]) => `${word} ${formatCny(value!, 0)}`)
    return [
      limits.length ? `${copy.value.quota} ${limits.join(' / ')}` : '', group.rpm_limit ? fill(copy.value.rpm, { n: group.rpm_limit }) : '',
      group.max_reasoning_effort ? fill(copy.value.effortLimit, { level: group.max_reasoning_effort }) : '',
      group.peak_rate_enabled ? fill(copy.value.groupPeak, { hours: `${group.peak_start}–${group.peak_end}`, rate: group.peak_rate_multiplier }) : '',
    ].filter(Boolean)
  }
}
