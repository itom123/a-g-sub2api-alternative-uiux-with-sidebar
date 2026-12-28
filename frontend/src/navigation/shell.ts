import { shallowRef, type Component } from 'vue'
import type { RouteLocationNormalizedLoaded } from 'vue-router'

/** Pages that stand alone, without the sidebar and the header. Every other page is drawn inside AppShell (App.vue). */
const ALONE = new Set([
  'Setup', 'Home', 'Login', 'Register', 'EmailVerify', 'OAuthCallback', 'LinuxDoOAuthCallback', 'WeChatOAuthCallback',
  'WeChatPaymentOAuthCallback', 'DingTalkOAuthCallback', 'dingtalk-email-completion', 'OIDCOAuthCallback', 'ForgotPassword',
  'ResetPassword', 'KeyUsage', 'LegalDocument', 'ConnectLanding', 'DesktopAuthorize', 'MCPOAuthAuthorize', 'PaymentResult',
  'StripePopup', 'NotFound',
])

type Place = Pick<RouteLocationNormalizedLoaded, 'name' | 'query'>

export const standsAlone = (route: Place): boolean => !route.name || ALONE.has(String(route.name))

/** Pages of the shell that draw their own frame for now: the wall of Ops, a payment window, the harness and the plaza of a visitor. */
export function drawsOwnFrame(route: Place, account: { isAuthenticated: boolean; harnessOwnerId: unknown; harnessApplicantId?: number | null }): boolean {
  if (route.name === 'AdminOps') return route.query.fullscreen === '1' || route.query.fullscreen === 'true'
  if (route.name === 'StripePayment') return Boolean(route.query.method)
  if (route.name === 'Harness') return !account.harnessOwnerId && !account.harnessApplicantId
  return route.name === 'ModelPlaza' && !account.isAuthenticated
}

/** AppShell, once it is here. The router waits for it with the page's own code, so the sign-in pages stay light. */
export const shell = shallowRef<Component | null>(null)
export async function loadShell(): Promise<void> {
  shell.value ??= (await import('@/components/layout/AppShell.vue')).default
}
