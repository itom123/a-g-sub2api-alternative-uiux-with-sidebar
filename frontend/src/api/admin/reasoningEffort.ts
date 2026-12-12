import { apiClient } from '../client';
import type { ReasoningEffortMapping } from '@/types';

export interface GlobalReasoningEffortSettings {
  enabled: boolean;
  mappings: ReasoningEffortMapping[];
}

export async function getGlobalReasoningEffortSettings() {
  const { data } = await apiClient.get<GlobalReasoningEffortSettings>('/admin/settings/reasoning-effort');
  return data;
}

export async function updateGlobalReasoningEffortSettings(settings: GlobalReasoningEffortSettings) {
  const { data } = await apiClient.put<GlobalReasoningEffortSettings>('/admin/settings/reasoning-effort', settings);
  return data;
}
