<script setup lang="ts">
import { RouterView, useRouter, useRoute } from 'vue-router'
import { computed, defineAsyncComponent, onMounted, onBeforeUnmount, ref, watch } from 'vue'
import { drawsOwnFrame, shell, standsAlone } from '@/navigation/shell'
import Toast from '@/components/common/Toast.vue'
import NavigationProgress from '@/components/common/NavigationProgress.vue'
import AdminComplianceDialog from '@/components/admin/AdminComplianceDialog.vue'
import { resolveRouteDocumentTitle } from '@/router/title'
import AnnouncementPopup from '@/components/common/AnnouncementPopup.vue'
import { useAppStore, useAuthStore, useSubscriptionStore, useAnnouncementStore, useAdminComplianceStore, useAdminSettingsStore } from '@/stores'
import { getSetupStatus } from '@/api/setup'
import { updateFavicon } from '@/utils/branding'
import { FeatureFlags, isFeatureFlagEnabled } from '@/utils/featureFlags'
import { resolveSiteBillingMode } from '@/utils/siteBillingMode'
import { christmas, useChristmasTimer } from '@/components/seasonal/christmas'

const ChristmasSnow = defineAsyncComponent(() => import('@/components/seasonal/ChristmasSnow.vue'))
useChristmasTimer()
const SIGN_IN_ROUTES = new Set(['Login', 'Register', 'EmailVerify', 'ForgotPassword', 'ResetPassword'])
const LoginReminder = defineAsyncComponent(() => import('@/features/account-login/LoginReminder.vue'))
const CheckWarning = defineAsyncComponent(() => import('@/features/model-check/admin/CheckWarning.vue'))
const HarnessInbox = defineAsyncComponent(() => import('@/components/harness/HarnessInbox.vue'))
const router = useRouter()
const route = useRoute()
const appStore = useAppStore()
const authStore = useAuthStore()
const subscriptionStore = useSubscriptionStore()
const announcementStore = useAnnouncementStore()
const adminComplianceStore = useAdminComplianceStore()
const adminSettingsStore = useAdminSettingsStore()

watch(() => [route.name, authStore.harnessOwnerId, authStore.harnessApplicantId, authStore.harnessRecheckNeeded] as const, async ([name, owner, applicant]) => {
  if (name === 'Harness' && !owner && !applicant) {
    // Private content disappears synchronously. A peer token rotation can
    // restore this same route after a fresh /auth/me starts during the event.
    await authStore.awaitHarnessOwner()
    if (route.name !== 'Harness' || authStore.harnessOwnerId || authStore.harnessApplicantId || authStore.harnessRecheckNeeded) return
    void router.replace(authStore.isAuthenticated ? (authStore.isAdmin ? '/admin/dashboard' : '/dashboard') : '/login')
  }
}, { immediate: true })

function updateDocumentTitle() {
  const customMenuItems = [
    ...(appStore.cachedPublicSettings?.custom_menu_items ?? []),
    ...(authStore.isAdmin ? adminSettingsStore.customMenuItems : []),
  ]
  document.title = resolveRouteDocumentTitle(route, appStore.siteName, customMenuItems, {
    billingMode: resolveSiteBillingMode(appStore.cachedPublicSettings),
  })
}

// Watch for site settings changes and update favicon/title
watch(
  () => appStore.siteLogo,
  (newLogo) => {
    if (newLogo) {
      updateFavicon(newLogo)
    }
  },
  { immediate: true }
)

watch(
  [
    () => route.fullPath,
    () => route.meta.title,
    () => route.meta.titleKey,
    () => appStore.siteName,
    () => appStore.cachedPublicSettings?.custom_menu_items,
    () => appStore.cachedPublicSettings?.subscription_enabled,
    () => appStore.cachedPublicSettings?.payment_balance_disabled,
    () => authStore.isAdmin,
    () => adminSettingsStore.customMenuItems,
  ],
  updateDocumentTitle,
  { deep: true }
)

// Watch for authentication state and manage subscription data + announcements
function onVisibilityChange() {
  if (document.visibilityState === 'visible' && authStore.isAuthenticated) {
    announcementStore.fetchAnnouncements()
  }
}

function onAdminComplianceRequired(event: Event) {
  const detail = (event as CustomEvent<Record<string, string>>).detail || {}
  adminComplianceStore.requireAcknowledgement(detail)
}

// 订阅功能开关（opt-out）。关闭后不再预加载/轮询订阅接口；开关在登录后才到达时补启动，反向则清空。
const subscriptionFeatureEnabled = computed(() => isFeatureFlagEnabled(FeatureFlags.subscription))

function startSubscriptionSync() {
  subscriptionStore.fetchActiveSubscriptions().catch((error) => {
    console.error('Failed to preload subscriptions:', error)
  })
  subscriptionStore.startPolling()
}

watch(() => authStore.user?.id, (id, previous) => {
  if (previous == null || id === previous) return
  subscriptionStore.clear()
  if (id != null && subscriptionFeatureEnabled.value) startSubscriptionSync()
})

watch(() => [route.name, authStore.user?.applications_enabled, authStore.isAdmin] as const, ([name, enabled, admin]) => {
  if (['Connections', 'Glaud', 'BatchImageGuide'].includes(String(name)) && !admin && enabled !== true) void router.replace('/dashboard')
}, { immediate: true })

watch(subscriptionFeatureEnabled, (enabled) => {
  if (!authStore.isAuthenticated) return
  if (enabled) {
    startSubscriptionSync()
  } else {
    subscriptionStore.clear()
  }
})

watch(
  () => authStore.isAuthenticated,
  (isAuthenticated, oldValue) => {
    if (isAuthenticated) {
      if (authStore.isAdmin) {
        adminComplianceStore.fetchStatus().catch((error) => {
          console.error('Failed to fetch admin compliance status:', error)
        })
      }

      // User logged in: preload subscriptions and start polling (skipped when the
      // subscription feature is switched off; see the flag watcher below)
      if (subscriptionFeatureEnabled.value) {
        startSubscriptionSync()
      }

      // Announcements: new login vs page refresh restore
      if (oldValue === false) {
        // New login: delay 3s then force fetch
        setTimeout(() => announcementStore.fetchAnnouncements(true), 3000)
      } else {
        // Page refresh restore (oldValue was undefined)
        announcementStore.fetchAnnouncements()
      }

      // Register visibility change listener
      document.addEventListener('visibilitychange', onVisibilityChange)
    } else {
      // User logged out: clear data and stop polling
      subscriptionStore.clear()
      announcementStore.reset()
      adminComplianceStore.reset()
      document.removeEventListener('visibilitychange', onVisibilityChange)
    }
  },
  { immediate: true }
)

// The private words of a harness never stay on the screen once their owner is gone.
const leftHarness = ref(false)
router.beforeResolve((_to, from) => { leftHarness.value = from.name === 'Harness' })

// Route change trigger (throttled by store)
router.afterEach(() => {
  if (authStore.isAuthenticated) {
    announcementStore.fetchAnnouncements()
  }
})

onBeforeUnmount(() => {
  document.removeEventListener('visibilitychange', onVisibilityChange)
  window.removeEventListener('admin-compliance-required', onAdminComplianceRequired)
  window.removeEventListener('storage', authStore.onAuthStorage)
})

onMounted(async () => {
  window.addEventListener('admin-compliance-required', onAdminComplianceRequired)
  window.addEventListener('storage', authStore.onAuthStorage)

  // Check if setup is needed
  try {
    const status = await getSetupStatus()
    if (status.needs_setup && route.path !== '/setup') {
      router.replace('/setup')
      return
    }
  } catch {
    // If setup endpoint fails, assume normal mode and continue
  }

  // Load public settings into appStore (will be cached for other components)
  await appStore.fetchPublicSettings()

  // Re-resolve document title now that site settings are available
  updateDocumentTitle()
})
</script>

<template>
  <NavigationProgress />
  <RouterView v-slot="{ Component, route: place }">
    <component
      :is="shell"
      v-if="Component && shell && !standsAlone(place)"
      :page="Component"
      :bare="drawsOwnFrame(place, authStore)"
      :hold="authStore.isAuthenticated && (!leftHarness || Boolean(authStore.harnessOwnerId))"
    />
    <component :is="Component" v-else />
  </RouterView>
  <ChristmasSnow v-if="christmas" :sparse="SIGN_IN_ROUTES.has(String(route.name))" />
  <Toast />
  <AnnouncementPopup />
  <LoginReminder v-if="authStore.isAuthenticated && authStore.isAdmin && route.path.startsWith('/admin') && !adminComplianceStore.shouldShow" />
  <CheckWarning v-if="authStore.isAuthenticated && authStore.isAdmin && route.path.startsWith('/admin') && !adminComplianceStore.shouldShow" />
  <HarnessInbox v-if="authStore.harnessOwnerId" />
  <AdminComplianceDialog />
</template>
