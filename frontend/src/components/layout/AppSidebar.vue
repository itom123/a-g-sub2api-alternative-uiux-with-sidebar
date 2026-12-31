<template>
  <!-- The AG mark opens and closes the index. It is one button in the window's left corner, over the header and over the
       sidebar, so it never moves: not between the two states, not while the drawer slides, not from page to page
       (owner, 24 December 2026). The header and the sidebar's head keep its place free. -->
  <button
    ref="markRef"
    type="button"
    class="ag-sidebar-toggle"
    :aria-label="t('common.toggleMenu')"
    :aria-expanded="isDesktop ? !appStore.sidebarCollapsed : mobileOpen"
    aria-controls="app-sidebar"
    aria-keyshortcuts="Control+\\ Meta+\\"
    @click="toggleSidebar"
  >
    <!-- The glitching AG mark replaces the logo image everywhere (owner, 6 December 2026). -->
    <AgGlitchMark :size="36" decorative />
  </button>

  <aside
    id="app-sidebar"
    ref="sidebarRef"
    :inert="isDesktop ? appStore.sidebarCollapsed && !peeking : !mobileOpen"
    class="sidebar w-64"
    :class="[
      { 'ag-sidebar-hidden': appStore.sidebarCollapsed, 'ag-sidebar-peek': peeking, 'ag-sidebar-shut': shut },
      { '-translate-x-full lg:translate-x-0': !mobileOpen },
      { 'ag-glitch-in': glitching === 'in', 'ag-glitch-out': glitching === 'out' }
    ]"
  >
    <!-- The name beside the mark -->
    <div class="sidebar-header">
      <div class="sidebar-brand">
        <router-link
          :to="homePath"
          class="sidebar-brand-title text-lg font-bold text-gray-900 transition-colors hover:text-primary-600 dark:text-white dark:hover:text-primary-400"
          :aria-label="siteName"
          @click="handleMenuItemClick"
        >
          <GlitchText :text="siteName" />
        </router-link>
      </div>
    </div>

    <!-- Admins switch between the console and their own account instead of one long list. -->
    <div
      v-if="isAdmin && !authStore.isSimpleMode"
      class="ag-console-switch"
      role="group"
      :aria-label="t('nav.console.label')"
      data-testid="console-switch"
    >
      <button type="button" :aria-pressed="consoleView === 'admin'" @click="setConsoleView('admin')">
        {{ t('nav.console.admin') }}
      </button>
      <button type="button" :aria-pressed="consoleView === 'account'" @click="setConsoleView('account')">
        {{ t('nav.console.account') }}
      </button>
    </div>

    <!-- Navigation: one group per zone; the square and the active row carry the zone ink. -->
    <nav
      ref="sidebarNavRef"
      class="sidebar-nav scrollbar-hide"
      :aria-label="t('nav.mainNavigation')"
      @pointerenter.capture="onLinkIntent"
      @pointerleave.capture="onLinkIntent"
      @focus.capture="onLinkIntent"
      @blur.capture="onLinkIntent"
    >
      <div
        v-for="group in visibleGroups"
        :key="group.key"
        class="sidebar-section"
        :data-zone="group.zone"
        :role="group.label ? 'group' : undefined"
        :aria-labelledby="group.label ? `nav-section-${group.key}` : undefined"
      >
        <div v-if="group.label" :id="`nav-section-${group.key}`" class="sidebar-section-title ag-nav-zone-label">
          <span class="ag-zone-mark" aria-hidden="true"></span>
          <span class="sidebar-section-title-text">{{ group.label }}</span>
        </div>
        <template v-for="item in group.items" :key="item.path">
          <!-- Collapsible group (has children) -->
          <template v-if="item.children?.length">
            <button
              type="button"
              class="sidebar-link w-full"
              :class="{ 'sidebar-link-active': isGroupActive(item) && !isGroupExpanded(item) }"
              :aria-expanded="isGroupExpanded(item)"
              @click="handleGroupClick(item)"
            >
              <component :is="item.icon" class="h-5 w-5 flex-shrink-0" />
              <span class="sidebar-label sidebar-label-flex">
                <span class="min-w-0 truncate">{{ item.label }}</span>
                <ChevronDownIcon
                  class="h-4 w-4 flex-shrink-0"
                  :class="isGroupExpanded(item) ? 'rotate-180' : ''"
                />
              </span>
            </button>
            <div v-if="isGroupExpanded(item)" class="ml-4 pl-2">
              <router-link
                v-for="child in item.children"
                :key="child.path"
                :to="child.path"
                class="sidebar-link"
                :class="{ 'sidebar-link-active': route.path === child.path }"
                :aria-current="route.path === child.path ? 'page' : undefined"
                :data-prefetch-path="child.path"
                @click="handleMenuItemClick"
              >
                <component :is="child.icon" class="h-4 w-4 flex-shrink-0" />
                <span class="sidebar-label">{{ child.label }}</span>
              </router-link>
            </div>
          </template>
          <!-- Normal item (no children) -->
          <router-link
            v-else
            :to="item.query ? { path: item.path, query: item.query } : item.path"
            class="sidebar-link"
            :class="{ 'sidebar-link-active': isActive(item) }"
            :aria-current="isActive(item) ? 'page' : undefined"
            :data-prefetch-path="item.path"
            @click="handleMenuItemClick"
          >
            <span v-if="item.iconSvg" class="h-5 w-5 flex-shrink-0 sidebar-svg-icon" v-html="sanitizeSvg(item.iconSvg)"></span>
            <component v-else :is="item.icon" class="h-5 w-5 flex-shrink-0" />
            <span class="sidebar-label">{{ item.label }}</span>
          </router-link>
        </template>
      </div>
    </nav>

    <ApiStatus v-if="isDesktop ? !appStore.sidebarCollapsed || visited : mobileOpen" />

    <!-- Two view settings on one quiet row; the words are the buttons' names and tooltips. -->
    <div class="ag-sidebar-foot">
      <button
        type="button"
        class="ag-sidebar-foot-action"
        :title="isDark ? t('nav.lightMode') : t('nav.darkMode')"
        :aria-label="isDark ? t('nav.lightMode') : t('nav.darkMode')"
        @click="toggleTheme"
      >
        <SunIcon v-if="isDark" aria-hidden="true" />
        <MoonIcon v-else aria-hidden="true" />
      </button>
      <button
        type="button"
        class="ag-sidebar-foot-action"
        :title="`${peeking ? t('nav.expand') : t('nav.collapse')} (${SHORTCUT})`"
        :aria-label="peeking ? t('nav.expand') : t('nav.collapse')"
        @click="toggleSidebar"
      >
        <ChevronDoubleRightIcon v-if="peeking" aria-hidden="true" />
        <ChevronDoubleLeftIcon v-else aria-hidden="true" />
      </button>
    </div>
  </aside>

  <!-- Mobile Overlay: over the header (z-30), under the drawer (z-40), so the page behind is one quiet ground. -->
  <transition name="fade">
    <div
      v-if="mobileOpen"
      class="ag-modal-scrim fixed inset-0 z-[35] bg-black/50 lg:hidden"
      @click="closeMobile"
    ></div>
  </transition>
</template>

<script setup lang="ts">
import AgGlitchMark from '@/components/brand/AgGlitchMark.vue'
import ApiStatus from './ApiStatus.vue'
import GlitchText from '@/components/brand/GlitchText.vue'
import { glitchNow } from '@/components/brand/glitchClock'
import { useRoutePrefetch } from '@/composables/useRoutePrefetch'
import { useModalScrollLock } from '@/composables/useModalScrollLock'
import { useSidebarPeek } from '@/composables/useSidebarPeek'
import { useDark, useMediaQuery } from '@vueuse/core'
import { computed, h, nextTick, onBeforeUnmount, onMounted, ref, watch, watchEffect } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { glaudAPI } from '@/api/glaud'
import { getOpenClawLifecycle } from '@/api/openclaw'
import { extensionAccessCache } from './extensionAccess'
import { useAdminSettingsStore, useAppStore, useAuthStore } from '@/stores'
import Icon from '@/components/icons/Icon.vue'
import { sanitizeSvg } from '@/utils/sanitize'
import { FeatureFlags, isFeatureFlagEnabled, makeSidebarFlag } from '@/utils/featureFlags'
import { resolveSiteBillingMode } from '@/utils/siteBillingMode'
import { useBatchImageAccess } from '@/composables/useBatchImageAccess'
import { paymentAPI } from '@/api/payment'
import { useTelegramAvailability } from '@/composables/useTelegramAvailability'
import { ADMIN_SECTIONS, CUSTOMER_SECTIONS, SECTIONS, hubForPath, sectionForPath, type NavSection, type ZoneId } from '@/navigation/zones'
import { paletteEntries, type PaletteEntry } from '@/navigation/palette'

// Pages are grouped by zone (navigation/zones.ts). Items keep their order inside a group;
// items without a section belong to the unlabelled home group at the top.
interface NavItem {
  path: string
  label: string
  icon: unknown
  iconSvg?: string
  section?: NavSection
  query?: Record<string, string>
  /** Extra path prefixes that mark this entry active (hub entries cover their sibling tabs). */
  activePaths?: string[]
  hideInSimpleMode?: boolean
  children?: NavItem[]
  /**
   * When true, the parent item only toggles the expand/collapse state and
   * does NOT navigate to its `path`. The `path` is purely a stable key.
   */
  expandOnly?: boolean
  /**
   * 可选的功能开关 getter。返回 false 时菜单项被隐藏；返回 undefined/true 时显示。
   * 宽容策略（undefined → 显示）避免 public settings 未加载完成时菜单闪烁消失。
   * Getter 里访问的 reactive 来源（store / composable）会被 computed 自动追踪，
   * 开关切换时菜单自动更新。
   */
  featureFlag?: () => boolean | undefined
}

const subscriptionAccess = ref<boolean | undefined>(undefined)

// applyFeatureFlags 递归过滤掉 featureFlag() === false 的节点（含子节点）。
// 使用 `!== false` 宽容语义：undefined（设置未加载）或 true 都视为显示。
function applyFeatureFlags(items: NavItem[]): NavItem[] {
  const out: NavItem[] = []
  for (const item of items) {
    if (!isAdmin.value && subscriptionAccess.value !== true && (item.path === '/subscriptions' || item.path === '/subscription')) continue
    if (item.featureFlag && item.featureFlag() === false) continue
    if (item.children) {
      out.push({ ...item, children: applyFeatureFlags(item.children) })
    } else {
      out.push(item)
    }
  }
  return out
}

const { t } = useI18n()

const route = useRoute()
const router = useRouter()
const prefetch = useRoutePrefetch(router)
let linkTimer: ReturnType<typeof setTimeout> | undefined
let pendingPath: string | undefined

function cancelLink() {
  clearTimeout(linkTimer)
  pendingPath = undefined
  prefetch.cancelPendingPrefetch()
}

// Capture these events once on the navigation panel. A move between the
// label and the icon must not restart the delay or cancel a keyboard focus.
function onLinkIntent(event: PointerEvent | FocusEvent) {
  if (!(event.target instanceof HTMLAnchorElement)) return
  const path = event.target.dataset.prefetchPath
  if (!path || ('pointerType' in event && event.pointerType === 'touch')) return
  if (event.type === 'pointerleave' || event.type === 'blur') {
    if (path === pendingPath) cancelLink()
    return
  }
  cancelLink()
  pendingPath = path
  linkTimer = setTimeout(() => prefetch.triggerPrefetch(route, path), 150)
}

onBeforeUnmount(cancelLink)
const appStore = useAppStore()
const authStore = useAuthStore()
const adminSettingsStore = useAdminSettingsStore()
const { canUseBatchImage, refreshBatchImageAccess } = useBatchImageAccess()
const { telegramAvailable } = useTelegramAvailability()

// The desktop sidebar is either fully visible or hidden.
const isDesktop = useMediaQuery('(min-width: 1024px)')
const mobileOpen = computed(() => appStore.mobileOpen)
const isAdmin = computed(() => authStore.isAdmin)
const sidebarRef = ref<HTMLElement | null>(null)
const markRef = ref<HTMLButtonElement | null>(null)
const sidebarNavRef = ref<HTMLElement | null>(null)
// The closed sidebar visits while the mouse is at the left edge. After its first visit the API status stays loaded.
const { peeking, end: endPeek } = useSidebarPeek(computed(() => isDesktop.value && appStore.sidebarCollapsed), sidebarRef, markRef)
const visited = ref(false)
// Closed by a press: it has torn away and does not slide out as well.
const shut = ref(appStore.sidebarCollapsed)
watch(peeking, (here) => { if (here) { visited.value = true; shut.value = false } })
const isDark = useDark({ storageKey: 'theme', valueDark: 'dark', valueLight: 'light' })

const homePath = computed(() => (isAdmin.value ? '/admin/dashboard' : '/dashboard'))

// Per-group expand/collapse overrides. A group with no entry follows the
// automatic behavior (expanded while the active route is one of its children);
// a chevron click records the user's choice, which wins over the automatic
// state so an active group can still be collapsed manually.
const groupExpandOverrides = ref<Map<string, boolean>>(new Map())

// Site settings from appStore (cached, no flicker)
const siteName = computed(() => appStore.siteName)

// The `_` in the wordmark (AG_>) is the live cursor: it takes the current zone's ink.

// Navigation shares the angular interface glyphs; every destination has its own.
const DashboardIcon = { render: () => h(Icon, { name: 'grid' }) }
const KeyIcon = { render: () => h(Icon, { name: 'key' }) }
const LinkIcon = { render: () => h(Icon, { name: 'link' }) }
const BatchImageIcon = { render: () => h(Icon, { name: 'camera' }) }
const OpsIcon = { render: () => h(Icon, { name: 'navOps' }) }
const UsageIcon = { render: () => h(Icon, { name: 'navUsage' }) }
const ModelCheckIcon = { render: () => h(Icon, { name: 'navModelCheck' }) }
const ForecastIcon = { render: () => h(Icon, { name: 'trendingUp' }) }
const GroupsIcon = { render: () => h(Icon, { name: 'navGroups' }) }
const ModelStatusIcon = { render: () => h(Icon, { name: 'navModelStatus' }) }
const ChannelMonitorIcon = { render: () => h(Icon, { name: 'signal' }) }
const AuditLogIcon = { render: () => h(Icon, { name: 'auditLog' }) }
const TenantsIcon = { render: () => h(Icon, { name: 'navTenants' }) }
const RouteIcon = { render: () => h(Icon, { name: 'railway' }) }
const PlazaIcon = { render: () => h(Icon, { name: 'sparkles' }) }
const TopUpIcon = { render: () => h(Icon, { name: 'banknote' }) }
const PlanIcon = { render: () => h(Icon, { name: 'badge' }) }
const OrdersIcon = { render: () => h(Icon, { name: 'clipboard' }) }
const TicketIcon = { render: () => h(Icon, { name: 'ticket' }) }
const ReferralIcon = { render: () => h(Icon, { name: 'userPlus' }) }
const ProfileIcon = { render: () => h(Icon, { name: 'userCircle' }) }
const UsersIcon = { render: () => h(Icon, { name: 'users' }) }
const DatabaseIcon = { render: () => h(Icon, { name: 'database' }) }
const ServerIcon = { render: () => h(Icon, { name: 'server' }) }
const PluginIcon = { render: () => h(Icon, { name: 'cube' }) }
const BellIcon = { render: () => h(Icon, { name: 'bell' }) }
const ChatIcon = { render: () => h(Icon, { name: 'chat' }) }
const CogIcon = { render: () => h(Icon, { name: 'cog' }) }
const SunIcon = { render: () => h(Icon, { name: 'sun' }) }
const MoonIcon = { render: () => h(Icon, { name: 'moon' }) }
const ChevronDoubleLeftIcon = { render: () => h(Icon, { name: 'doubleLeft' }) }
const ChevronDoubleRightIcon = { render: () => h(Icon, { name: 'doubleRight' }) }
const SafetyIcon = { render: () => h(Icon, { name: 'shieldX' }) }
const PriceTagIcon = { render: () => h(Icon, { name: 'priceTag' }) }
const ChevronDownIcon = { render: () => h(Icon, { name: 'chevronDown' }) }
const GlaudIcon = { render: () => h(Icon, { name: 'waveform' }) }
const PageIcon = { render: () => h(Icon, { name: 'document' }) }

const MCPIcon = { render: () => h(Icon, { name: 'mcp' }) }

// Public-settings flags go through the registry in utils/featureFlags.ts,
// which handles the opt-in vs opt-out fallback when settings haven't loaded
// yet. Admin-only flags (not in public settings) stay inline below.
const flagChannelMonitor = makeSidebarFlag(FeatureFlags.channelMonitor)
const flagPayment = makeSidebarFlag(FeatureFlags.payment)
const flagAvailableChannels = makeSidebarFlag(FeatureFlags.availableChannels)
const flagSubscription = makeSidebarFlag(FeatureFlags.subscription)
const flagModelPlaza = makeSidebarFlag(FeatureFlags.modelPlaza)
const flagModelCheckPage = () => isAdmin.value || isFeatureFlagEnabled(FeatureFlags.modelCheckPage)

// 购买入口文案随站点计费模式切换：仅充值 → 「充值」，仅订阅 → 「订阅」，否则「充值与套餐」。
const purchaseNavLabel = computed(() => {
  if (!isAdmin.value && subscriptionAccess.value !== true) return t('nav.recharge')
  switch (resolveSiteBillingMode(appStore.cachedPublicSettings)) {
    case 'recharge_only':
      return t('nav.recharge')
    case 'subscription_only':
      return t('nav.subscribe')
    default:
      return t('nav.buySubscription')
  }
})
const flagAffiliate = makeSidebarFlag(FeatureFlags.affiliate)
const flagRiskControl = makeSidebarFlag(FeatureFlags.riskControl)
const flagPluginManagement = makeSidebarFlag(FeatureFlags.pluginManagement)
const flagMCP = makeSidebarFlag(FeatureFlags.mcp)
const flagOpsMonitoring = () => adminSettingsStore.opsMonitoringEnabled
const flagAdminPayment = () => adminSettingsStore.paymentEnabled
const flagBatchImageAccess = () => canUseBatchImage.value
// Every page mounts its own AppLayout, so the sidebar is rebuilt on each navigation. What it last learnt about the
// extensions lives in a module-level cache (extensionAccessCache) keyed by the user, so a rebuilt sidebar starts from
// it instead of "not approved" (owner, 6 December: OpenClaw 工作区 flashed to 申请 for ~50 ms on every click, and the
// 用量小镇 entry blinked out). It is still re-checked in the background; only a different user starts from scratch.
const extensionAccess = computed(()=>extensionAccessCache.value && extensionAccessCache.value.userId===authStore.user?.id ? extensionAccessCache.value : {glaud:false,clawhub:false})
const applicationsEnabled = computed(() => authStore.isAdmin || authStore.user?.applications_enabled === true)
let extensionRevision=0
let extensionTimer: ReturnType<typeof setInterval>
async function refreshExtensionAccess() {
  const id=authStore.user?.id,revision=++extensionRevision
  if (!applicationsEnabled.value) { extensionAccessCache.value = null; return }
  if(!id){extensionAccessCache.value=null;return}
  const [glaud,claw]=await Promise.allSettled([glaudAPI.state(),getOpenClawLifecycle()])
  if(revision!==extensionRevision || authStore.user?.id!==id)return
  extensionAccessCache.value={userId:id,glaud:glaud.status==='fulfilled' && glaud.value.access==='approved',clawhub:claw.status==='fulfilled' && claw.value.self_service_enabled===true}
}
function extensionLabel(key:string,approved:boolean){return approved ? t(key) : t('glaud.applyForTool',{tool:key === 'glaud.navTitle' ? 'Glaud' : 'ClawHub'})}
watch([() => authStore.user?.id, applicationsEnabled], ([id]) => {
  // A different (or no) user starts from nothing; the same user keeps what the last sidebar learnt.
  if(extensionAccessCache.value?.userId!==id){extensionAccessCache.value=null}
  void refreshExtensionAccess()
},{immediate:true})
onMounted(()=>{extensionTimer=setInterval(()=>{if(!document.hidden)void refreshExtensionAccess()},30000)})
onBeforeUnmount(()=>{extensionRevision++;clearInterval(extensionTimer)})
const flagTelegram = () => telegramAvailable.value

// buildSelfNavItems 构造用户自己的导航项（用户端主菜单和管理员的"我的账户"共享这组声明）。
// withDashboard=true 时包含「用量与余额」(/dashboard)，它是紫色「用量」分区的第一项（owner, 6 December 2026）。
//
// 分区顺序：接入 → 应用 → 用量 → 钱包 → 账户（见 navigation/zones.ts）。
// /subscription 与 /purchase 渲染同一个 PaymentView，因此只保留「充值与套餐」一个入口。
function buildSelfNavItems(withDashboard: boolean): NavItem[] {
  const items: NavItem[] = []
  items.push(
    { path: '/keys', label: t('nav.apiKeys'), icon: KeyIcon, section: 'connect' },
    { path: '/available-channels', label: t('nav.availableChannels'), icon: RouteIcon, featureFlag: flagAvailableChannels, section: 'connect' },
    { path: '/model-plaza', query: { embedded: '1' }, label: t('nav.modelPlaza'), icon: PlazaIcon, featureFlag: flagModelPlaza, section: 'connect' },
    { path: '/settings/mcp', label: t('mcp.title'), icon: MCPIcon, featureFlag: flagMCP, section: 'connect' },
    ...(applicationsEnabled.value ? [{ path: '/connections', label: extensionLabel('nav.openclawWorkspace',extensionAccess.value.clawhub), icon: LinkIcon, section: 'apps' as const }] : []),
    ...(applicationsEnabled.value ? [{ path: '/glaud', label: extensionLabel('glaud.navTitle',extensionAccess.value.glaud), icon: GlaudIcon, section: 'apps' as const }] : []),
    ...(applicationsEnabled.value ? [{ path: '/harness', label: t(authStore.harnessOwnerId ? 'harness.title' : 'harness.applicationTitle'), icon: PluginIcon, section: 'apps' as const,
      featureFlag: () => Boolean(authStore.harnessOwnerId || authStore.harnessApplicantId) }] : []),
    ...(applicationsEnabled.value ? [{ path: '/batch-image', label: t('nav.batchImage'), icon: BatchImageIcon, hideInSimpleMode: true, featureFlag: flagBatchImageAccess, section: 'apps' as const }] : []),
    ...(withDashboard ? [{ path: '/dashboard', label: t('dashboard.title'), icon: DashboardIcon, section: 'usage' as const }] : []),
    { path: '/usage', label: t('nav.usage'), icon: UsageIcon, hideInSimpleMode: true, section: 'usage' },
    { path: '/monitor', label: t('nav.channelStatus'), icon: ModelStatusIcon, featureFlag: flagChannelMonitor, section: 'usage' },
    { path: '/weekly-check', label: t('nav.modelCheck'), icon: ModelCheckIcon, featureFlag: flagModelCheckPage, section: 'usage' },
    { path: '/purchase', label: purchaseNavLabel.value, icon: TopUpIcon, activePaths: ['/purchase', '/subscription'], hideInSimpleMode: true, featureFlag: flagPayment, section: 'wallet' },
    { path: '/subscriptions', label: t('nav.mySubscriptions'), icon: PlanIcon, hideInSimpleMode: true, featureFlag: flagSubscription, section: 'wallet' },
    { path: '/orders', label: t('nav.myOrders'), icon: OrdersIcon, hideInSimpleMode: true, featureFlag: flagPayment, section: 'wallet' },
    { path: '/redeem', label: t('nav.redeem'), icon: TicketIcon, hideInSimpleMode: true, section: 'wallet' },
    { path: '/affiliate', label: t('nav.affiliate'), icon: ReferralIcon, hideInSimpleMode: true, featureFlag: flagAffiliate, section: 'wallet' },
    { path: '/profile', label: t('nav.profile'), icon: ProfileIcon, section: 'account' },
    { path: '/telegram', label: t('nav.telegram'), icon: ChatIcon, featureFlag: flagTelegram, section: 'account' },
    ...customMenuItemsForUser.value.map((item): NavItem => ({
      path: `/custom/${item.id}`,
      label: item.label,
      icon: PageIcon,
      iconSvg: item.icon_svg,
      section: 'account',
    })),
  )
  return items
}

// groupNav places items into their zone sections in the role's section order.
interface NavGroup {
  key: string
  section: NavSection
  zone: ZoneId
  label: string
  items: NavItem[]
}
function groupNav(items: NavItem[], order: readonly NavSection[], fallback: NavSection): NavGroup[] {
  const bySection = new Map<NavSection, NavItem[]>()
  for (const item of items) {
    const section = item.section ?? fallback
    bySection.set(section, [...(bySection.get(section) ?? []), item])
  }
  const sections = [...order, ...[...bySection.keys()].filter((section) => !order.includes(section))]
  return sections
    .filter((section) => bySection.get(section)?.length)
    .map((section) => ({
      key: section,
      section,
      zone: SECTIONS[section].zone,
      label: SECTIONS[section].labelKey ? t(SECTIONS[section].labelKey) : '',
      items: bySection.get(section)!,
    }))
}

// finalizeNav 合并三重过滤：featureFlag 过滤 + simple 模式过滤。
function finalizeNav(items: NavItem[]): NavItem[] {
  const visible = applyFeatureFlags(items)
  return authStore.isSimpleMode ? visible.filter(item => !item.hideInSimpleMode) : visible
}

// User navigation items (for regular users)
const userNavItems = computed((): NavItem[] => finalizeNav(buildSelfNavItems(true)))

// Personal navigation items (the admin's "我的账户" view). It includes the
// 用量与余额 page (/dashboard), which shows the admin's own account usage; the
// global admin dashboard stays in the console view.
// Admins reach 可用分组 from this view just like regular users — there is no
// separate admin entry, since the page is purely a user-facing view.
const personalNavItems = computed((): NavItem[] => finalizeNav(buildSelfNavItems(true)))

// Custom menu items filtered by visibility
const customMenuItemsForUser = computed(() => {
  const items = appStore.cachedPublicSettings?.custom_menu_items ?? []
  return items
    .filter((item) => item.visibility === 'user')
    .sort((a, b) => a.sort_order - b.sort_order)
})

const customMenuItemsForAdmin = computed(() => {
  return adminSettingsStore.customMenuItems
    .filter((item) => item.visibility === 'admin')
    .sort((a, b) => a.sort_order - b.sort_order)
})

// Admin navigation items. Sibling pages merge into hub entries; their tabs appear at the top
// of each page (HubTabs.vue), so every page stays one click away.
const adminNavItems = computed((): NavItem[] => {
  const baseItems: NavItem[] = [
    { path: '/admin/dashboard', label: t('nav.dashboard'), icon: DashboardIcon, section: 'monitor' },
    { path: '/admin/ops', label: t('nav.ops'), icon: OpsIcon, featureFlag: flagOpsMonitoring, section: 'monitor' },
    { path: '/admin/channels/monitor', label: t('nav.channelMonitor'), icon: ChannelMonitorIcon, featureFlag: flagChannelMonitor, section: 'monitor' },
    { path: '/admin/usage', label: t('nav.usage'), icon: UsageIcon, section: 'monitor' },
    { path: '/admin/accounts', label: t('nav.accounts'), icon: DatabaseIcon, section: 'upstream' },
    { path: '/admin/groups', label: t('nav.groups'), icon: GroupsIcon, section: 'upstream' },
    { path: '/admin/channels/pricing', label: t('nav.channelPricing'), icon: PriceTagIcon, hideInSimpleMode: true, section: 'upstream' },
    { path: '/admin/proxies', label: t('nav.proxies'), icon: ServerIcon, section: 'upstream' },
    { path: '/admin/plugins', label: t('nav.plugins'), icon: PluginIcon, featureFlag: flagPluginManagement, section: 'upstream' },
    { path: '/admin/openclaw', label: t('nav.openclawFleet'), icon: TenantsIcon, section: 'apps' },
    { path: '/admin/glaud', label: t('glaud.adminTitle'), icon: GlaudIcon, section: 'apps' },
    { path: '/admin/harness-applications', label: t('harness.adminTitle'), icon: PluginIcon, section: 'apps' },
    { path: '/admin/telegram', label: t('nav.telegramBot'), icon: ChatIcon, section: 'apps' },
    { path: '/admin/orders/dashboard', label: t('nav.ordersHub'), icon: OrdersIcon, activePaths: ['/admin/orders'], hideInSimpleMode: true, featureFlag: flagAdminPayment, section: 'revenue' },
    // 「仅充值」站点连管理端的「订阅」入口也一并收起（路由本身不拦截）。
    { path: '/admin/subscriptions', label: t('nav.subscriptions'), icon: PlanIcon, hideInSimpleMode: true, featureFlag: flagSubscription, section: 'revenue' },
    { path: '/admin/redeem', label: t('nav.codesHub'), icon: TicketIcon, activePaths: ['/admin/redeem', '/admin/promo-codes'], hideInSimpleMode: true, section: 'revenue' },
    { path: '/admin/affiliates/invites', label: t('nav.affiliateManagement'), icon: ReferralIcon, activePaths: ['/admin/affiliates'], hideInSimpleMode: true, featureFlag: flagAffiliate, section: 'revenue' },
    { path: '/admin/users', label: t('nav.users'), icon: UsersIcon, hideInSimpleMode: true, section: 'customers' },
    // 积极度: customer engagement analytics and forecasts.
    { path: '/admin/engagement', label: t('engagement.navTitle'), icon: ForecastIcon, section: 'customers' },
    { path: '/admin/announcements', label: t('nav.announcements'), icon: BellIcon, section: 'customers' },
    { path: '/admin/risk-control', label: t('nav.contentSafety'), icon: SafetyIcon, activePaths: ['/admin/risk-control', '/admin/prompt-audit'], featureFlag: flagRiskControl, section: 'system' },
    { path: '/admin/audit-logs', label: t('nav.auditLogs'), icon: AuditLogIcon, hideInSimpleMode: true, section: 'system' },
  ]

  const visible = applyFeatureFlags(baseItems)

  // 简单模式下，管理员自己的 API 密钥（接入）与系统设置一并放入同一列表
  if (authStore.isSimpleMode) {
    const filtered = visible.filter(item => !item.hideInSimpleMode)
    filtered.push({ path: '/keys', label: t('nav.apiKeys'), icon: KeyIcon, section: 'connect' })
    filtered.push(...applyFeatureFlags(buildSelfNavItems(false).filter(item =>
      item.path === '/available-channels' || item.path === '/monitor' || item.path === '/weekly-check')))
    if (flagMCP()) filtered.push({ path: '/settings/mcp', label: t('mcp.title'), icon: MCPIcon, section: 'connect' })
    filtered.push({ path: '/admin/settings', label: t('nav.settings'), icon: CogIcon, section: 'system' })
    for (const cm of customMenuItemsForAdmin.value) {
      filtered.push({ path: `/custom/${cm.id}`, label: cm.label, icon: PageIcon, iconSvg: cm.icon_svg, section: 'system' })
    }
    return filtered
  }

  visible.push({ path: '/admin/settings', label: t('nav.settings'), icon: CogIcon, section: 'system' })
  for (const cm of customMenuItemsForAdmin.value) {
    visible.push({ path: `/custom/${cm.id}`, label: cm.label, icon: PageIcon, iconSvg: cm.icon_svg, section: 'system' })
  }
  return visible
})

// Admin console view: follows the route (any /admin page → console; a personal page → my
// account) and remembers a manual switch for this browser tab.
type ConsoleView = 'admin' | 'account'
const CONSOLE_VIEW_KEY = 'ag_console_view'
function storedConsoleView(): ConsoleView {
  try {
    return sessionStorage.getItem(CONSOLE_VIEW_KEY) === 'account' ? 'account' : 'admin'
  } catch {
    return 'admin'
  }
}
function consoleViewForPath(path: string): ConsoleView | null {
  if (path.startsWith('/admin')) return 'admin'
  return sectionForPath(path) ? 'account' : null
}
const consoleView = ref<ConsoleView>(consoleViewForPath(route.path) ?? storedConsoleView())
watch(() => route.path, (path) => {
  const view = consoleViewForPath(path)
  if (view) consoleView.value = view
})
function setConsoleView(view: ConsoleView) {
  consoleView.value = view
  try {
    sessionStorage.setItem(CONSOLE_VIEW_KEY, view)
  } catch {
    // Session storage can be unavailable (private mode); the switch still works for this page.
  }
}

const visibleGroups = computed((): NavGroup[] => {
  if (!isAdmin.value) {
    return appStore.backendModeEnabled ? [] : groupNav(userNavItems.value, CUSTOMER_SECTIONS, 'home')
  }
  if (authStore.isSimpleMode) return groupNav(adminNavItems.value, ADMIN_SECTIONS, 'system')
  return consoleView.value === 'admin'
    ? groupNav(adminNavItems.value, ADMIN_SECTIONS, 'system')
    : groupNav(personalNavItems.value, CUSTOMER_SECTIONS, 'home')
})

// The command palette searches everything this user can open, including the hidden console view.
watchEffect(() => {
  const entries: PaletteEntry[] = []
  const add = (items: NavItem[], view: PaletteEntry['view'], fallback: NavSection) => {
    for (const item of items) {
      if (item.path === '/weekly-check') continue
      if (item.children?.length) {
        for (const child of item.children) entries.push({ path: child.path, label: child.label, section: item.section ?? fallback, icon: child.icon, view })
      } else {
        entries.push({ path: item.path, query: item.query, label: item.label, section: item.section ?? fallback, icon: item.icon, view })
        // Hub entries also expose each tab, so "订单" finds the orders tab directly.
        for (const tab of hubForPath(item.path)?.tabs ?? []) {
          if (tab.path !== item.path) entries.push({ path: tab.path, label: `${item.label} · ${t(tab.labelKey)}`, section: item.section ?? fallback, icon: item.icon, view })
        }
      }
    }
  }
  if (!isAdmin.value) {
    if (!appStore.backendModeEnabled) add(userNavItems.value, 'customer', 'home')
  } else {
    add(adminNavItems.value, 'admin', 'system')
    if (!authStore.isSimpleMode) add(personalNavItems.value, 'account', 'home')
  }
  paletteEntries.value = entries
})

function toggleSidebar() {
  glitchNow()
  if (isDesktop.value) appStore.toggleSidebar()
  else appStore.toggleMobileSidebar()
}

function toggleTheme() {
  isDark.value = !isDark.value
  document.documentElement.classList.toggle('dark', isDark.value)
  localStorage.setItem('theme', isDark.value ? 'dark' : 'light')
}

function closeMobile() {
  appStore.setMobileOpen(false)
}

function handleMenuItemClick() {
  cancelLink()
  if (mobileOpen.value) {
    setTimeout(() => {
      appStore.setMobileOpen(false)
    }, 150)
  }
}

function pathMatches(path: string, prefix: string): boolean {
  return path === prefix || path.startsWith(prefix + '/')
}

function isActive(item: NavItem): boolean {
  if (item.activePaths?.length) return item.activePaths.some((prefix) => pathMatches(route.path, prefix))
  return pathMatches(route.path, item.path)
}

function isGroupActive(item: NavItem): boolean {
  if (!item.children) return false
  return item.children.some(child => route.path === child.path)
}

function isGroupExpanded(item: NavItem): boolean {
  const override = groupExpandOverrides.value.get(item.path)
  if (override !== undefined) return override
  return isGroupActive(item)
}

function toggleGroup(item: NavItem) {
  groupExpandOverrides.value.set(item.path, !isGroupExpanded(item))
}

/**
 * Click handler for collapsible parent items.
 * - When `expandOnly` is true: only toggle expand state.
 * - Otherwise: navigate to the parent path (router-link semantics) and ensure the group is expanded.
 */
function handleGroupClick(item: NavItem) {
  if (item.expandOnly) {
    toggleGroup(item)
    return
  }
  // Push to path and ensure expanded
  if (route.path !== item.path) {
    router.push(item.path)
  }
  groupExpandOverrides.value.set(item.path, true)
}

// Initialize theme
const savedTheme = localStorage.getItem('theme')
if (
  savedTheme === 'dark' ||
  (!savedTheme && window.matchMedia('(prefers-color-scheme: dark)').matches)
) {
  isDark.value = true
  document.documentElement.classList.add('dark')
}

// Fetch admin settings (for feature-gated nav items like Ops).
watch(
  isAdmin,
  (v) => {
    if (v) {
      adminSettingsStore.fetch()
    }
  },
  { immediate: true }
)

// What the menu offers can change with what was done on a page (a plan bought, a feature switched on).
function refreshAccess() {
  void refreshBatchImageAccess()
  if (!isAdmin.value) {
    void paymentAPI.getSubscriptionAccess()
      .then((res) => { subscriptionAccess.value = res.data.allowed })
      .catch(() => { subscriptionAccess.value = false })
  }
  if (isAdmin.value) {
    adminSettingsStore.fetch()
  }
}
// The row of the page is on the screen, also after a direct visit or Ctrl K (no scroll if it is already visible).
function showActive() {
  void nextTick(() => {
    const active = sidebarNavRef.value?.querySelector<HTMLElement>('.sidebar-link-active')
    if (active && typeof active.scrollIntoView === 'function') active.scrollIntoView({ block: 'nearest' })
  })
}
watch(() => route.path, () => {
  // A page opened from the visiting sidebar starts without it.
  if (peeking.value) endPeek()
  refreshAccess()
  showActive()
})
onMounted(() => {
  refreshAccess()
  // The sidebar is built again only after a page that stands alone. Set before the first paint (onMounted runs before
  // it), not on the next tick: that painted one frame at the top first (owner, 6 December: no flicker).
  if (appStore.sidebarScrollTop > 0 && sidebarNavRef.value) {
    sidebarNavRef.value.scrollTop = appStore.sidebarScrollTop
  }
  showActive()
})

onBeforeUnmount(() => {
  if (sidebarNavRef.value) {
    appStore.sidebarScrollTop = sidebarNavRef.value.scrollTop
  }
})
useModalScrollLock(mobileOpen)
// Opening the sidebar from the AG mark: the layout changes in one step (no per-frame margin animation, which made every
// chart relayout and dropped frames) and the sidebar tears in with the mark's glitch (owner, 6 December 2026). Only a
// toggle animates; a page change does not. The mark itself glitches where it stands. Every press glitches, also when the
// sidebar was already visiting and when it goes (owner, 25 December 2026); only a visit slides.
const glitching = ref<'in' | 'out' | null>(null)
let glitchTimer: ReturnType<typeof setTimeout> | undefined
watch(() => appStore.sidebarCollapsed, (collapsed) => {
  endPeek()
  // Closed from its own foot: the focus goes to the mark instead of getting lost with the button.
  if (collapsed && sidebarRef.value?.contains(document.activeElement)) markRef.value?.focus({ preventScroll: true })
  shut.value = collapsed
  glitching.value = collapsed ? 'out' : 'in'
  if (glitchTimer) clearTimeout(glitchTimer)
  glitchTimer = setTimeout(() => { glitching.value = null }, 360)
})
onBeforeUnmount(() => { if (glitchTimer) clearTimeout(glitchTimer) })

watch(isDesktop, (desktop) => {
  if (desktop) closeMobile()
})
// The mark is the drawer's first control: it holds the focus when the drawer opens and has it back when it closes.
watch(mobileOpen, () => markRef.value?.focus({ preventScroll: true }))
// Ctrl+\ or Cmd+\ opens and closes the sidebar, as in Notion (owner, 25 December 2026).
const SHORTCUT = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent || '') ? '⌘\\' : 'Ctrl \\'
function handleShortcut(event: KeyboardEvent) {
  if (event.key !== '\\' || !(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey || event.repeat || event.defaultPrevented) return
  if (document.querySelector('[aria-modal="true"]')) return
  event.preventDefault()
  toggleSidebar()
}
function handleDrawerKey(event: KeyboardEvent) {
  if (!(mobileOpen.value || peeking.value) || event.defaultPrevented || event.isComposing || event.keyCode === 229) return
  if (document.querySelector('[aria-modal="true"]')) return
  if (peeking.value) {
    if (event.key === 'Escape') endPeek()
    return
  }
  if (event.key === 'Escape') closeMobile()
  if (event.key !== 'Tab') return
  const elements = [markRef.value, ...(sidebarRef.value?.querySelectorAll<HTMLElement>('a[href], button:not(:disabled)') || [])]
    .filter((el): el is HTMLElement => !!el && el.getClientRects().length > 0)
  const first = elements[0], last = elements[elements.length - 1]
  if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus() }
  else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus() }
}
onMounted(() => {
  document.addEventListener('keydown', handleDrawerKey)
  document.addEventListener('keydown', handleShortcut)
})
onBeforeUnmount(() => {
  document.removeEventListener('keydown', handleDrawerKey)
  document.removeEventListener('keydown', handleShortcut)
})

</script>

<style scoped>
.sidebar-brand {
  min-width: 0;
  flex: 1 1 auto;
  white-space: nowrap;
  transition:
    max-width var(--ag-moderate-02) var(--ag-ease),
    opacity var(--ag-fast-02) var(--ag-ease),
    transform var(--ag-fast-02) var(--ag-ease);
  max-width: 12rem;
}


.sidebar-brand-title {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}


.sidebar-section-title {
  position: relative;
  display: flex;
  align-items: center;
  min-height: 1.25rem;
  overflow: hidden;
  white-space: nowrap;
}

.sidebar-section-title-text {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.sidebar-label {
  display: block;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 12rem;
}

.sidebar-label-flex {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--ag-space-03);
}


/* Custom SVG icon in sidebar: constrain size without overriding uploaded SVG colors */
.sidebar-svg-icon {
  color: currentColor;
}

.sidebar-svg-icon :deep(svg) {
  display: block;
  width: 100%;
  height: 100%;
}
</style>
