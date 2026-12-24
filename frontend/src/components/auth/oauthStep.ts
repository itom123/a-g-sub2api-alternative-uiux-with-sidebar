/** Where an external sign-in stands; every provider goes through the same steps in the same frame. */
export type OAuthStep = 'wait' | 'invitation' | 'profile' | 'choose' | 'create' | 'bind' | 'totp' | 'failed'

export function oauthStep(state: {
  processing: boolean
  invitation: boolean
  profile: boolean
  choose: boolean
  create: boolean
  bind: boolean
  totp: boolean
}): OAuthStep {
  if (state.invitation) return 'invitation'
  if (state.choose) return 'choose'
  if (state.profile) return 'profile'
  if (state.create) return 'create'
  if (state.bind) return 'bind'
  if (state.totp) return 'totp'
  return state.processing ? 'wait' : 'failed'
}
