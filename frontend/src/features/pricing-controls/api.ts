import { apiClient } from '@/api/client'
export interface PricingVisibility { hidden_providers: string[]; updated_at?: string }
export interface PricingVisibilityResponse { policy: PricingVisibility; providers: Array<{ id: string; visible: boolean }> }
export async function getPricingVisibility() {
  const { data } = await apiClient.get<PricingVisibilityResponse>('/admin/settings/pricing-visibility')
  return data
}
export async function setPricingVisibility(provider: string, visible: boolean) {
  const { data } = await apiClient.put<PricingVisibility>('/admin/settings/pricing-visibility', { provider, visible })
  return data
}
