<template>
  <header class="ag-app-header glass sticky top-0 z-30 border-y border-gray-200/50 dark:border-dark-700/50">
    <div class="ag-header-content flex items-center justify-between gap-3 px-4 md:px-6">
      <!-- Menu toggle -->
      <button
        type="button"
        @click="toggleMobileSidebar"
        class="ag-sidebar-toggle flex h-9 w-9 shrink-0 items-center justify-center"
        :class="{ 'lg:hidden': !appStore.sidebarCollapsed, 'ag-glitch-in': glitchingIn }"
        :aria-label="t('common.toggleMenu')"
        :aria-expanded="isDesktop ? !appStore.sidebarCollapsed : appStore.mobileOpen"
        aria-controls="app-sidebar"
      >
        <AgGlitchMark :size="36" decorative />
      </button>

      <!-- Location: zone / page. Below 1024px it wraps onto its own row under the actions. -->
      <div class="ag-header-location min-w-0 flex-1">
        <nav class="ag-breadcrumb" :aria-label="t('nav.breadcrumb')" data-testid="header-breadcrumb">
          <template v-if="sectionLabel">
            <span class="ag-breadcrumb-zone"><span class="ag-zone-mark" aria-hidden="true"></span>{{ sectionLabel }}</span>
            <span class="ag-breadcrumb-sep" aria-hidden="true">/</span>
          </template>
          <h1 class="ag-breadcrumb-page hidden lg:block" :title="pageTitle">{{ pageTitle }}</h1>
          <span class="ag-breadcrumb-page lg:hidden" aria-current="page">{{ pageTitle }}</span>
        </nav>
        <p v-if="pageDescription" class="ag-header-description hidden xl:block" :title="pageDescription">
          {{ pageDescription }}
        </p>
      </div>

      <!-- Right: the tools in one tight cluster (palette, notices, docs, language, rate), a rule, then the account
           readouts (plan, cash) and the account. Every panel hangs from the header's bottom rule (useHeaderPanel). -->
      <div class="ag-header-actions flex min-w-0 items-center justify-end">
        <div class="ag-header-tools">
          <!-- Command palette (Ctrl/⌘ K); phones navigate through the drawer -->
          <button
            type="button"
            class="ag-header-action hidden sm:inline-flex"
            :aria-keyshortcuts="shortcutLabel === '⌘K' ? 'Meta+k' : 'Control+k'"
            :title="`${t('nav.palette.open')} (${shortcutLabel})`"
            aria-haspopup="dialog"
            data-testid="palette-trigger"
            @click="openPalette"
          >
            <Icon name="search" size="sm" />
            <span class="sr-only 2xl:not-sr-only">{{ t('nav.palette.open') }}</span>
            <kbd class="ag-kbd hidden xl:inline">{{ shortcutLabel }}</kbd>
          </button>

          <div v-if="user" class="hidden xl:block"><AnnouncementBell class="ag-header-menu ag-header-menu-icon" /></div>

          <a
            v-if="docUrl"
            :href="docUrl"
            target="_blank"
            rel="noopener noreferrer"
            class="ag-header-action hidden xl:inline-flex"
            :aria-label="t('nav.docs')"
            :title="t('nav.docs')"
          >
            <Icon name="book" size="sm" />
            <span class="hidden 2xl:inline">{{ t('nav.docs') }}</span>
          </a>

          <div class="hidden xl:block"><LocaleSwitcher /></div>
          <div class="hidden xl:block"><CurrencyMenu /></div>
        </div>

        <!-- One rule parts the tools from the account readouts (no boxes; ag-system.css §4). -->
        <span v-if="user" class="ag-header-divider hidden sm:block" aria-hidden="true"></span>

        <!-- Subscription Progress (for users with active subscriptions; not mounted at all when the feature is off) -->
        <SubscriptionProgressMini v-if="user && subscriptionFeatureEnabled" />

        <!-- Cash: a two-line readout like the plan beside it, with available / frozen / total in a hanging panel. -->
        <div
          v-if="user"
          ref="cashRef"
          class="ag-header-cash"
          data-testid="header-cash-balance"
          @pointerenter="cashPanel.enter"
          @pointerleave="cashPanel.leave"
        >
          <button
            type="button"
            class="ag-header-readout"
            :aria-expanded="cashPanel.open.value"
            :aria-controls="cashPanel.open.value ? 'header-cash-panel' : undefined"
            aria-haspopup="dialog"
            @click="cashPanel.toggle"
          >
            <span class="ag-header-readout-caption">
              {{ t('subscriptionProgress.cashBalance') }}<span v-if="frozenBalance > 0" class="hidden xl:inline"> · {{ balanceFrozenLabel }}</span>
            </span>
            <span class="ag-header-readout-value ag-header-cash-value">{{ compactCash }}</span>
            <span v-if="compactCash !== formatHeaderMoney(availableBalance)" class="sr-only">{{ formatHeaderMoney(availableBalance) }}</span>
            <span v-if="frozenBalance > 0" class="sr-only xl:hidden">{{ balanceFrozenLabel }}</span>
          </button>
          <div
            v-if="cashPanel.open.value"
            id="header-cash-panel"
            class="ag-hang-panel"
            :style="[cashPanel.style.value, { '--ag-hang-width': '16rem' }]"
            role="dialog"
            :aria-label="t('subscriptionProgress.cashBalance')"
          >
            <p class="ag-hang-head"><span><span class="ag-hang-prompt" aria-hidden="true">&gt;</span>{{ t('subscriptionProgress.cashBalance') }}</span></p>
            <dl class="ag-hang-rows">
              <div><dt>{{ balanceAvailableText }}</dt><dd>{{ formatHeaderMoney(availableBalance) }}</dd></div>
              <div><dt>{{ balanceFrozenText }}</dt><dd :class="{ 'ag-hang-frozen': frozenBalance > 0 }">{{ formatHeaderMoney(frozenBalance) }}</dd></div>
              <div data-total="true"><dt>{{ balanceTotalText }}</dt><dd data-strong="true">{{ formatHeaderMoney(totalBalance) }}</dd></div>
            </dl>
            <router-link to="/dashboard" class="ag-hang-foot" @click="cashPanel.close()"><Icon name="arrowRight" size="sm" aria-hidden="true" />{{ t('dashboard.title') }}</router-link>
          </div>
        </div>

        <!-- Account: a square ink tile with the initials; its menu hangs from the header like the other panels. -->
        <div v-if="user" class="relative shrink-0" ref="dropdownRef">
          <button
            @click="accountPanel.toggle"
            class="ag-header-control ag-header-account"
            :aria-label="[t('common.userMenu'), avatarUrl ? '' : userInitials, displayName, t('admin.users.roles.' + user.role)].filter(Boolean).join(' ')"
            :aria-expanded="accountPanel.open.value"
            aria-haspopup="dialog"
            :aria-controls="accountPanel.open.value ? 'header-account-panel' : undefined"
          >
            <span class="ag-avatar-tile">
              <img v-if="avatarUrl" :src="avatarUrl" :alt="displayName">
              <span v-else>{{ userInitials }}</span>
            </span>
            <span class="hidden max-w-48 text-left 2xl:block">
              <span class="block truncate text-sm font-semibold" :title="displayName">{{ displayName }}</span>
              <span class="ag-header-account-role block text-xs">{{ t('admin.users.roles.' + user.role) }}</span>
            </span>
          </button>

          <div
            v-if="accountPanel.open.value"
            id="header-account-panel"
            role="dialog"
            :aria-label="t('common.userMenu')"
            class="ag-hang-panel ag-hang-menu"
            data-flush="true"
            :style="[accountPanel.style.value, { '--ag-hang-width': '16rem' }]"
          >
            <div class="ag-hang-menu-user">
              <div class="break-words text-sm font-semibold">{{ displayName }}</div>
              <div class="ag-header-account-role break-words text-xs">{{ user.email }}</div>
            </div>

            <!-- Cash (phones only: the readout is narrow there) -->
            <div class="ag-hang-menu-user sm:hidden">
              <div class="ag-header-account-role text-xs">{{ t('subscriptionProgress.cashBalance') }}</div>
              <div class="text-sm font-semibold">{{ formatHeaderMoney(availableBalance) }}</div>
              <div v-if="frozenBalance > 0" class="ag-hang-frozen mt-1 text-xs">{{ balanceFrozenText }} {{ formatHeaderMoney(frozenBalance) }}</div>
            </div>

            <div class="ag-hang-menu-tools xl:hidden">
              <LocaleSwitcher />
              <CurrencyMenu embedded />
              <AnnouncementBell />
            </div>
            <div class="ag-hang-menu-section">
              <a v-if="docUrl" :href="docUrl" target="_blank" rel="noopener noreferrer" class="dropdown-item xl:hidden" @click="closeDropdown">
                <Icon name="book" size="sm" />{{ t('nav.docs') }}
              </a>
              <router-link to="/profile" @click="closeDropdown" class="dropdown-item">
                <Icon name="userCircle" size="sm" />
                {{ t('nav.profile') }}
              </router-link>
              <router-link to="/keys" @click="closeDropdown" class="dropdown-item">
                <Icon name="key" size="sm" />
                {{ t('nav.apiKeys') }}
              </router-link>
            </div>

            <!-- Contact Support (only show if configured) -->
            <div v-if="contactInfo" class="ag-hang-menu-user">
              <div class="flex items-center gap-2 text-xs">
                <Icon name="chat" size="compact" class="flex-shrink-0" />
                <span class="ag-header-account-role">{{ t('common.contactSupport') }}:</span>
                <span class="font-medium">{{ contactInfo }}</span>
              </div>
            </div>

            <div class="ag-hang-menu-section">
              <button @click="handleLogout" class="dropdown-item" data-tone="crit">
                <Icon name="logout" size="sm" />
                {{ t('nav.logout') }}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  </header>
</template>

<script setup lang="ts">
import AgGlitchMark from '@/components/brand/AgGlitchMark.vue'
import { useMediaQuery } from '@vueuse/core'
import { formatCompactBalance, formatSubscriptionMoney as formatHeaderMoney } from '@/utils/subscriptionQuota'

import { ref, computed, onBeforeUnmount, watch } from 'vue'
import { glitchNow } from '@/components/brand/glitchClock'
import { useRouter, useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { useAppStore, useAuthStore } from '@/stores'
import { useAdminSettingsStore } from '@/stores/adminSettings'
import LocaleSwitcher from '@/components/common/LocaleSwitcher.vue'
import SubscriptionProgressMini from '@/components/common/SubscriptionProgressMini.vue'
import AnnouncementBell from '@/components/common/AnnouncementBell.vue'
import Icon from '@/components/icons/Icon.vue'
import CurrencyMenu from '@/components/common/CurrencyMenu.vue'
import { sanitizeUrl } from '@/utils/url'
import { FeatureFlags, isFeatureFlagEnabled } from '@/utils/featureFlags'
import { resolveRouteMetaKeys } from '@/router/title'
import { resolveSiteBillingMode } from '@/utils/siteBillingMode'
import { SECTIONS, sectionForPath } from '@/navigation/zones'
import { openPalette } from '@/navigation/palette'
import { useHeaderPanel } from '@/composables/useHeaderPanel'

const router = useRouter()
const route = useRoute()
const { t, locale } = useI18n()
const appStore = useAppStore()
const authStore = useAuthStore()
const adminSettingsStore = useAdminSettingsStore()

const user = computed(() => authStore.user)
const isDesktop = useMediaQuery('(min-width: 1024px)')
const dropdownRef = ref<HTMLElement | null>(null)
const cashRef = ref<HTMLElement | null>(null)
const accountPanel = useHeaderPanel(dropdownRef)
const cashPanel = useHeaderPanel(cashRef)
const contactInfo = computed(() => appStore.contactInfo)
const docUrl = computed(() => sanitizeUrl(appStore.docUrl))
const avatarUrl = computed(() => user.value?.avatar_url?.trim() || '')
const availableBalance = computed(() => Number(user.value?.balance || 0))
const frozenBalance = computed(() => Number(user.value?.frozen_balance || 0))
const totalBalance = computed(() => availableBalance.value + frozenBalance.value)
const balanceAvailableText = computed(() => t('common.availableBalance') === 'common.availableBalance' ? '可用余额' : t('common.availableBalance'))
const balanceFrozenText = computed(() => t('common.frozenBalance') === 'common.frozenBalance' ? '冻结金额' : t('common.frozenBalance'))
const balanceTotalText = computed(() => t('common.totalBalance') === 'common.totalBalance' ? '总余额' : t('common.totalBalance'))
const balanceFrozenLabel = computed(() => `${balanceFrozenText.value} ${formatHeaderMoney(frozenBalance.value)}`)

const compactCash = computed(() => formatCompactBalance(availableBalance.value, locale.value))

const userInitials = computed(() => {
  if (!user.value) return ''
  // Prefer username, fallback to email
  if (user.value.username) {
    return user.value.username.substring(0, 2).toUpperCase()
  }
  if (user.value.email) {
    // Get the part before @ and take first 2 chars
    const localPart = user.value.email.split('@')[0]
    return localPart.substring(0, 2).toUpperCase()
  }
  return ''
})

const displayName = computed(() => {
  if (!user.value) return ''
  return user.value.username || user.value.email?.split('@')[0] || ''
})

// 订阅功能关闭时不挂载顶栏订阅徽章（组件 onMounted 会拉取订阅接口）。
const subscriptionFeatureEnabled = computed(() => isFeatureFlagEnabled(FeatureFlags.subscription))

// /purchase 的标题/描述随站点计费模式切换，与 document.title 共用同一解析。
const routeMetaKeys = computed(() => resolveRouteMetaKeys(route, {
  billingMode: resolveSiteBillingMode(appStore.cachedPublicSettings),
}))

const pageTitle = computed(() => {
  // For custom pages, use the menu item's label instead of generic "自定义页面"
  if (route.name === 'CustomPage') {
    const id = route.params.id as string
    const publicItems = appStore.cachedPublicSettings?.custom_menu_items ?? []
    const menuItem = publicItems.find((item) => item.id === id)
      ?? (authStore.isAdmin ? adminSettingsStore.customMenuItems.find((item) => item.id === id) : undefined)
    if (menuItem?.label) return menuItem.label
  }
  const titleKey = routeMetaKeys.value.titleKey
  if (titleKey) {
    return t(titleKey)
  }
  return (route.meta.title as string) || ''
})

// The breadcrumb names the page's zone section (navigation/zones.ts); home pages show the title only.
const sectionLabel = computed(() => {
  const section = sectionForPath(route.path ?? '')
  const key = section ? SECTIONS[section].labelKey : ''
  return key ? t(key) : ''
})

const shortcutLabel = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent || '') ? '⌘K' : 'Ctrl K'

const pageDescription = computed(() => {
  const descKey = routeMetaKeys.value.descriptionKey
  if (descKey) {
    return t(descKey)
  }
  return (route.meta.description as string) || ''
})

// Closing the sidebar: the mark appears here in its place and tears in with the glitch (the open case is AppSidebar's).
const glitchingIn = ref(false)
let glitchTimer: ReturnType<typeof setTimeout> | undefined
watch(() => appStore.sidebarCollapsed, (collapsed) => {
  if (!collapsed || !isDesktop.value) return
  glitchingIn.value = true
  glitchNow()
  if (glitchTimer) clearTimeout(glitchTimer)
  glitchTimer = setTimeout(() => { glitchingIn.value = false }, 360)
})

function toggleMobileSidebar() {
  if (isDesktop.value) appStore.toggleSidebar()
  else appStore.toggleMobileSidebar()
}

function closeDropdown() {
  accountPanel.close()
}

async function handleLogout() {
  closeDropdown()
  try {
    await authStore.logout()
  } catch (error) {
    // Ignore logout errors - still redirect to login
    console.error('Logout error:', error)
  }
  await router.push('/login')
}

onBeforeUnmount(() => {
  if (glitchTimer) clearTimeout(glitchTimer)
})
</script>

<style scoped>
.ag-header-actions { max-width: calc(100% - 3rem); }
.ag-header-cash-value { overflow-wrap: anywhere; }
.ag-header-account-role { color: color-mix(in srgb, currentColor 72%, transparent) !important; }
.ag-hang-frozen { color: var(--ag-warn-ink, currentColor) !important; }
@media (max-width: 639px) {
  .ag-header-actions { gap: 0.25rem; }
  .ag-header-cash { max-width: 7rem; line-height: 1.3; }
}
</style>
