import { apiClient } from '../client'

export type HarnessApplicationAdmin = { user_id: number; email: string; username: string; revision: number; status: 'pending' | 'approved' | 'rejected' | 'revoked'; reason: string; requested_at: string; updated_at: string }
export async function list(): Promise<HarnessApplicationAdmin[]> { return (await apiClient.get<HarnessApplicationAdmin[]>('/admin/harness/applications')).data }
export async function decide(user_id: number, action: 'approve' | 'reject' | 'revoke', revision: number): Promise<HarnessApplicationAdmin> { return (await apiClient.post<HarnessApplicationAdmin>('/admin/harness/applications/decision', { user_id, action, revision })).data }
export default { list, decide }
