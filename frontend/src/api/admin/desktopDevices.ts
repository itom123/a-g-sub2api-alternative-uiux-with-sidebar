import { apiClient } from '../client'

// Metadata only. Never load the API key management endpoint into this dialog.
export interface DesktopInstallation {
  device_id: string
  note: string
  last_login: string
  key_ids: number[]
}

export interface DesktopKeyOption {
  id: number
  name: string
  group_id: number
  group: string
}

export interface DesktopPolicy {
  user_id: number
  managed: boolean
  revision: number
  devices: DesktopInstallation[]
  keys: DesktopKeyOption[]
}

export type DesktopPolicyEdit = Pick<DesktopPolicy, 'managed' | 'revision'> &
  Pick<DesktopInstallation, 'device_id' | 'key_ids'>

export async function getDesktopPolicy(userId: number): Promise<DesktopPolicy> {
  return (await apiClient.get<DesktopPolicy>(`/admin/users/${userId}/desktop-devices`)).data
}

export async function setDesktopPolicy(userId: number, edit: DesktopPolicyEdit): Promise<DesktopPolicy> {
  return (await apiClient.put<DesktopPolicy>(`/admin/users/${userId}/desktop-devices`, edit)).data
}
