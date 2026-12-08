import { apiClient } from './client'
import type { AtlasRoute, AtlasWeather, WorldAtlas } from '@/components/town/atlas/atlasContract'

export interface TownAtlasReply { enabled: boolean; ready: boolean; atlas?: WorldAtlas; weather: AtlasWeather; day: number }

export async function getWorldAtlas(admin: boolean, signal?: AbortSignal): Promise<TownAtlasReply> {
  const { data } = await apiClient.get<TownAtlasReply>(admin ? '/admin/town/atlas' : '/town/atlas', { signal })
  return data
}
export async function getWorldRoute(to: string, signal?: AbortSignal): Promise<AtlasRoute> {
  const { data } = await apiClient.get<AtlasRoute>('/town/atlas/route', { params: { to }, signal })
  return data
}
