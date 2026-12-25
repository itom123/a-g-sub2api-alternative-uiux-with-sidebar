import type { ModelPlazaGroup } from '@/api/modelPlaza'
import { groupDisplayName } from '@/utils/groupDisplayName'

export interface GroupFacts { id: number; name: string; rate: number; kind: 'metered' | 'subscription' | 'exclusive'; count: number; routes: number }
/** The groups of the reader: pay as you go first, then the exclusive ones, then subscriptions; the lowest rate first. */
export function groupFacts(groups: ModelPlazaGroup[]): GroupFacts[] {
  const order = { metered: 0, exclusive: 1, subscription: 2 }
  return groups.map(group => {
    const models = group.models.filter(model => model.name !== '__other__')
    return {
      id: group.id, name: groupDisplayName(group.name, group.platform), rate: group.user_rate_multiplier ?? group.rate_multiplier,
      kind: group.subscription_type === 'subscription' ? 'subscription' as const : group.is_exclusive ? 'exclusive' as const : 'metered' as const,
      count: models.length, routes: models.filter(model => model.served_model).length,
    }
  }).sort((a, b) => order[a.kind] - order[b.kind] || a.rate - b.rate || a.id - b.id)
}
