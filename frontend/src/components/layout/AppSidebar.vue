<template>
  <aside
    id="app-sidebar"
    ref="sidebarRef"
    :inert="isDesktop ? appStore.sidebarCollapsed : !mobileOpen"
    class="sidebar w-64"
    :class="[
      { 'ag-sidebar-hidden': appStore.sidebarCollapsed },
      { '-translate-x-full lg:translate-x-0': !mobileOpen }
    ]"
  >
    <!-- Logo/Brand -->
    <div class="sidebar-header">
      <!-- Custom Logo or Default Logo -->
      <button
        type="button"
        class="sidebar-logo flex h-9 w-9 items-center justify-center"
        :aria-label="t('nav.collapse')"
        aria-controls="app-sidebar"
        aria-expanded="true"
        @click="toggleSidebar"
      >
        <img v-if="settingsLoaded" :src="siteLogo || '/logo.svg'" alt="AG" class="h-full w-full object-contain" />
      </button>
      <div class="sidebar-brand">
        <router-link
          :to="homePath"
          class="sidebar-brand-title text-lg font-bold text-gray-900 transition-colors hover:text-primary-600 dark:text-white dark:hover:text-primary-400"
          @click="handleMenuItemClick"
        >
          {{ siteName }}
        </router-link>
        <!-- Version Badge -->
        <VersionBadge :version="siteVersion" :show-label="false" />
      </div>
    </div>

    <!-- Navigation -->
    <nav ref="sidebarNavRef" class="sidebar-nav scrollbar-hide">
      <!-- Admin View: Admin menu first, then personal menu -->
      <template v-if="isAdmin">
        <!-- Admin Section -->
        <div class="sidebar-section">
          <template v-for="item in adminNavItems" :key="item.path">
            <!-- Collapsible group (has children) -->
            <template v-if="item.children?.length">
              <button
                type="button"
                class="sidebar-link mb-1 w-full"
                :class="{
                  'sidebar-link-active': isGroupActive(item) && !isGroupExpanded(item),
                }"
                @click="handleGroupClick(item)"
              >
                <component :is="item.icon" class="h-5 w-5 flex-shrink-0" />
                <span
                  class="sidebar-label sidebar-label-flex"
                >
                  <span class="min-w-0 truncate">{{ item.label }}</span>
                  <ChevronDownIcon
                    class="h-4 w-4 flex-shrink-0 transition-transform duration-200"
                    :class="isGroupExpanded(item) ? 'rotate-180' : ''"
                  />
                </span>
              </button>
              <!-- Children -->
              <div v-if="isGroupExpanded(item)" class="mb-1 ml-4 border-l border-gray-200 pl-2 dark:border-dark-600">
                <router-link
                  v-for="child in item.children"
                  :key="child.path"
                  :to="child.path"
                  class="sidebar-link mb-0.5 py-1.5 text-sm"
                  :class="{ 'sidebar-link-active': route.path === child.path }"
                  @click="handleMenuItemClick"
                >
                  <component :is="child.icon" class="h-4 w-4 flex-shrink-0" />
                  <span>{{ child.label }}</span>
                </router-link>
              </div>
            </template>
            <!-- Normal item (no children) -->
            <router-link
              v-else
              :to="item.path"
              class="sidebar-link mb-1"
              :class="{ 'sidebar-link-active': isActive(item.path) }"
              @click="handleMenuItemClick"
            >
              <span v-if="item.iconSvg" class="h-5 w-5 flex-shrink-0 sidebar-svg-icon" v-html="sanitizeSvg(item.iconSvg)"></span>
              <component v-else :is="item.icon" class="h-5 w-5 flex-shrink-0" />
              <span class="sidebar-label">{{ item.label }}</span>
            </router-link>
          </template>
        </div>

        <!-- Personal Section for Admin (hidden in simple mode) -->
        <div v-if="!authStore.isSimpleMode" class="sidebar-section">
          <div class="sidebar-section-title">
            <span class="sidebar-section-title-text">
              {{ t('nav.myAccount') }}
            </span>
          </div>

          <router-link
            v-for="item in personalNavItems"
            :key="item.path"
            :to="item.path"
            class="sidebar-link mb-1"
            :class="{ 'sidebar-link-active': isActive(item.path) }"
            @click="handleMenuItemClick"
          >
            <span v-if="item.iconSvg" class="h-5 w-5 flex-shrink-0 sidebar-svg-icon" v-html="sanitizeSvg(item.iconSvg)"></span>
            <component v-else :is="item.icon" class="h-5 w-5 flex-shrink-0" />
            <span class="sidebar-label">{{ item.label }}</span>
          </router-link>
        </div>
      </template>

      <!-- Regular User View -->
      <template v-else-if="!appStore.backendModeEnabled">
        <div
          v-for="group in userNavGroups"
          :key="group.key"
          class="sidebar-section"
          :role="group.label ? 'group' : undefined"
          :aria-labelledby="group.label ? `nav-section-${group.key}` : undefined"
        >
          <div v-if="group.label" :id="`nav-section-${group.key}`" class="sidebar-section-title">
            <span class="sidebar-section-title-text">{{ group.label }}</span>
          </div>
          <router-link
            v-for="item in group.items"
            :key="item.path"
            :to="item.path"
            class="sidebar-link mb-1"
            :class="{ 'sidebar-link-active': isActive(item.path) }"
            @click="handleMenuItemClick"
          >
            <span v-if="item.iconSvg" class="h-5 w-5 flex-shrink-0 sidebar-svg-icon" v-html="sanitizeSvg(item.iconSvg)"></span>
            <component v-else :is="item.icon" class="h-5 w-5 flex-shrink-0" />
            <span class="sidebar-label">{{ item.label }}</span>
          </router-link>
        </div>
      </template>
    </nav>

    <!-- Bottom Section -->
    <div class="mt-auto border-t border-gray-100 p-3 dark:border-dark-800">
      <!-- Theme Toggle -->
      <button
        @click="toggleTheme"
        class="sidebar-link mb-2 w-full"
        :title="isDark ? t('nav.lightMode') : t('nav.darkMode')"
      >
        <SunIcon v-if="isDark" class="h-5 w-5 flex-shrink-0 text-amber-500" />
        <MoonIcon v-else class="h-5 w-5 flex-shrink-0" />
        <span class="sidebar-label">{{
          isDark ? t('nav.lightMode') : t('nav.darkMode')
        }}</span>
      </button>

      <!-- Collapse Button -->
      <button
        @click="toggleSidebar"
        class="sidebar-link w-full"
        :title="t('nav.collapse')"
      >
        <ChevronDoubleLeftIcon class="h-5 w-5 flex-shrink-0" />
        <span class="sidebar-label">{{ t('nav.collapse') }}</span>
      </button>
    </div>
  </aside>

  <!-- Mobile Overlay -->
  <transition name="fade">
    <div
      v-if="mobileOpen"
      class="ag-modal-scrim fixed inset-0 z-30 bg-black/50 lg:hidden"
      @click="closeMobile"
    ></div>
  </transition>
</template>

<script setup lang="ts">
import { useModalScrollLock } from '@/composables/useModalScrollLock'
import { useDark, useMediaQuery } from '@vueuse/core'
import { computed, h, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { glaudAPI } from '@/api/glaud'
import { getOpenClawLifecycle } from '@/api/openclaw'
import { useAdminSettingsStore, useAppStore, useAuthStore } from '@/stores'
import VersionBadge from '@/components/common/VersionBadge.vue'
import Icon from '@/components/icons/Icon.vue'
import { sanitizeSvg } from '@/utils/sanitize'
import { sanitizeUrl } from '@/utils/url'
import { FeatureFlags, makeSidebarFlag } from '@/utils/featureFlags'
import { resolveSiteBillingMode } from '@/utils/siteBillingMode'
import { useBatchImageAccess } from '@/composables/useBatchImageAccess'
import { paymentAPI } from '@/api/payment'
import { useTelegramAvailability } from '@/composables/useTelegramAvailability'

// Short labels for runs of related user pages. Items keep their order; a label is shown
// where a run starts. Items without a section (the pages opened most) have no label.
type NavSection = 'tools' | 'usage' | 'billing' | 'account'

interface NavItem {
  path: string
  label: string
  icon: unknown
  iconSvg?: string
  section?: NavSection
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
const sidebarNavRef = ref<HTMLElement | null>(null)
const isDark = useDark({ storageKey: 'theme', valueDark: 'dark', valueLight: 'light' })

const homePath = computed(() => (isAdmin.value ? '/admin/dashboard' : '/dashboard'))

// Per-group expand/collapse overrides. A group with no entry follows the
// automatic behavior (expanded while the active route is one of its children);
// a chevron click records the user's choice, which wins over the automatic
// state so an active group can still be collapsed manually.
const groupExpandOverrides = ref<Map<string, boolean>>(new Map())

// Site settings from appStore (cached, no flicker)
const siteName = computed(() => appStore.siteName)
const siteLogo = computed(() => sanitizeUrl(appStore.siteLogo || '', { allowRelative: true, allowDataUrl: true }))
const siteVersion = computed(() => appStore.siteVersion)
const settingsLoaded = computed(() => appStore.publicSettingsLoaded)

// Navigation shares the angular interface glyphs.
const DashboardIcon = { render: () => h(Icon, { name: 'grid' }) }
const KeyIcon = { render: () => h(Icon, { name: 'key' }) }
const LinkIcon = { render: () => h(Icon, { name: 'link' }) }
const BatchImageIcon = { render: () => h(Icon, { name: 'camera' }) }
const ChartIcon = { render: () => h(Icon, { name: 'chartBar' }) }
const OpsIcon = { render: () => h(Icon, { name: 'navOps' }) }
const UsageIcon = { render: () => h(Icon, { name: 'navUsage' }) }
const GroupsIcon = { render: () => h(Icon, { name: 'navGroups' }) }
const ModelStatusIcon = { render: () => h(Icon, { name: 'navModelStatus' }) }
const AuditLogIcon = { render: () => h(Icon, { name: 'auditLog' }) }
const TenantsIcon = { render: () => h(Icon, { name: 'navTenants' }) }
const RouteIcon = { render: () => h(Icon, { name: 'railway' }) }
const GiftIcon = { render: () => h(Icon, { name: 'gift' }) }
const UserIcon = { render: () => h(Icon, { name: 'user' }) }
const UsersIcon = { render: () => h(Icon, { name: 'users' }) }
const CreditCardIcon = { render: () => h(Icon, { name: 'creditCard' }) }
const RechargeSubscriptionIcon = { render: () => h(Icon, { name: 'creditCard' }) }
const GlobeIcon = { render: () => h(Icon, { name: 'globe' }) }
const ServerIcon = { render: () => h(Icon, { name: 'server' }) }
const PluginIcon = { render: () => h(Icon, { name: 'cube' }) }
const BellIcon = { render: () => h(Icon, { name: 'bell' }) }
const ChatIcon = { render: () => h(Icon, { name: 'chat' }) }
const TicketIcon = { render: () => h(Icon, { name: 'ticket' }) }
const CogIcon = { render: () => h(Icon, { name: 'cog' }) }
const SunIcon = { render: () => h(Icon, { name: 'sun' }) }
const MoonIcon = { render: () => h(Icon, { name: 'moon' }) }
const ChevronDoubleLeftIcon = { render: () => h(Icon, { name: 'doubleLeft' }) }
const OrderIcon = { render: () => h(Icon, { name: 'document' }) }
const OrderListIcon = { render: () => h(Icon, { name: 'clipboard' }) }
const ShieldIcon = { render: () => h(Icon, { name: 'shield' }) }
const PriceTagIcon = { render: () => h(Icon, { name: 'priceTag' }) }
const ChevronDownIcon = { render: () => h(Icon, { name: 'chevronDown' }) }
const GlaudIcon = { render: () => h(Icon, { name: 'waveform' }) }

const MCPIcon = { render: () => h(Icon, { name: 'mcp' }) }

// Public-settings flags go through the registry in utils/featureFlags.ts,
// which handles the opt-in vs opt-out fallback when settings haven't loaded
// yet. Admin-only flags (not in public settings) stay inline below.
const flagChannelMonitor = makeSidebarFlag(FeatureFlags.channelMonitor)
const flagPayment = makeSidebarFlag(FeatureFlags.payment)
const flagAvailableChannels = makeSidebarFlag(FeatureFlags.availableChannels)
const flagSubscription = makeSidebarFlag(FeatureFlags.subscription)

// 购买入口文案随站点计费模式切换：仅充值 → 「充值」，仅订阅 → 「订阅」，否则「充值/订阅」。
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
const extensionAccess = ref({glaud:false,clawhub:false})
let extensionRevision=0
let extensionTimer: ReturnType<typeof setInterval>
async function refreshExtensionAccess() {
  const id=authStore.user?.id,revision=++extensionRevision
  if(!id){extensionAccess.value={glaud:false,clawhub:false};return}
  const [glaud,claw]=await Promise.allSettled([glaudAPI.state(),getOpenClawLifecycle()])
  if(revision!==extensionRevision || authStore.user?.id!==id)return
  extensionAccess.value={glaud:glaud.status==='fulfilled' && glaud.value.access==='approved',clawhub:claw.status==='fulfilled' && claw.value.self_service_enabled===true}
}
function extensionLabel(key:string,approved:boolean){return approved ? t(key) : t('glaud.applyForTool',{tool:key === 'glaud.navTitle' ? 'Glaud' : 'ClawHub'})}
watch(()=>authStore.user?.id,()=>{extensionAccess.value={glaud:false,clawhub:false};void refreshExtensionAccess()},{immediate:true})
onMounted(()=>{extensionTimer=setInterval(()=>{if(!document.hidden)void refreshExtensionAccess()},30000)})
onBeforeUnmount(()=>{extensionRevision++;clearInterval(extensionTimer)})
const flagTelegram = () => telegramAvailable.value

// buildSelfNavItems 构造用户自己的导航项（用户端主菜单和管理员的"我的账户"子菜单共享这组声明）。
// withDashboard=true 时包含「用量与余额」(/dashboard)；用户端主菜单与管理员的"我的账户"都包含它。
//
// 条目顺序：密钥 → 用量 → 可用渠道 → 渠道状态 → 订阅/支付 → 兑换/资料。
// 可用渠道紧挨渠道状态之上，让用户"先看自己能用什么、再看对应状态"。
function buildSelfNavItems(withDashboard: boolean): NavItem[] {
  const items: NavItem[] = []
  if (withDashboard) {
    items.push({ path: '/dashboard', label: t('dashboard.title'), icon: DashboardIcon })
  }
  items.push(
    { path: '/keys', label: t('nav.apiKeys'), icon: KeyIcon },
    { path: '/connections', label: extensionLabel('nav.openclawWorkspace',extensionAccess.value.clawhub), icon: LinkIcon, section: 'tools' },
    { path: '/glaud', label: extensionLabel('glaud.navTitle',extensionAccess.value.glaud), icon: GlaudIcon, section: 'tools' },
    { path: '/batch-image', label: t('nav.batchImage'), icon: BatchImageIcon, hideInSimpleMode: true, featureFlag: flagBatchImageAccess, section: 'tools' },
    { path: '/usage', label: t('nav.usage'), icon: UsageIcon, hideInSimpleMode: true, section: 'usage' },
    { path: '/available-channels', label: t('nav.availableChannels'), icon: RouteIcon, hideInSimpleMode: true, featureFlag: flagAvailableChannels, section: 'usage' },
    { path: '/monitor', label: t('nav.channelStatus'), icon: ModelStatusIcon, featureFlag: flagChannelMonitor, section: 'usage' },
    { path: '/subscription', label: t('nav.subscribe'), icon: CreditCardIcon, hideInSimpleMode: true, featureFlag: flagSubscription, section: 'billing' },
    { path: '/subscriptions', label: t('nav.mySubscriptions'), icon: CreditCardIcon, hideInSimpleMode: true, featureFlag: flagSubscription, section: 'billing' },
    { path: '/purchase', label: purchaseNavLabel.value, icon: RechargeSubscriptionIcon, hideInSimpleMode: true, featureFlag: flagPayment, section: 'billing' },
    { path: '/orders', label: t('nav.myOrders'), icon: OrderListIcon, hideInSimpleMode: true, featureFlag: flagPayment, section: 'billing' },
    { path: '/redeem', label: t('nav.redeem'), icon: GiftIcon, hideInSimpleMode: true, section: 'billing' },
    { path: '/affiliate', label: t('nav.affiliate'), icon: UsersIcon, hideInSimpleMode: true, featureFlag: flagAffiliate, section: 'billing' },
    { path: '/telegram', label: t('nav.telegram'), icon: ChatIcon, featureFlag: flagTelegram, section: 'account' },
    { path: '/profile', label: t('nav.profile'), icon: UserIcon, section: 'account' },
    { path: '/settings/mcp', label: t('mcp.title'), icon: MCPIcon, featureFlag: flagMCP, section: 'account' },
    ...customMenuItemsForUser.value.map((item): NavItem => ({
      path: `/custom/${item.id}`,
      label: item.label,
      icon: null,
      iconSvg: item.icon_svg,
      section: 'account',
    })),
  )
  return items
}

// groupNav splits a nav list into consecutive runs that share a section, so the rendered
// order is always the item order. Each run after the first unlabelled one gets its label.
interface NavGroup {
  key: string
  section: NavSection | ''
  label: string
  items: NavItem[]
}
function groupNav(items: NavItem[]): NavGroup[] {
  const groups: NavGroup[] = []
  for (const item of items) {
    const section = item.section ?? ''
    const last = groups[groups.length - 1]
    if (last && last.section === section) {
      last.items.push(item)
    } else {
      groups.push({ key: `${section || 'main'}-${groups.length}`, section, label: section ? t(`nav.sections.${section}`) : '', items: [item] })
    }
  }
  return groups
}

// finalizeNav 合并三重过滤：featureFlag 过滤 + simple 模式过滤。
function finalizeNav(items: NavItem[]): NavItem[] {
  const visible = applyFeatureFlags(items)
  return authStore.isSimpleMode ? visible.filter(item => !item.hideInSimpleMode) : visible
}

// User navigation items (for regular users)
const userNavItems = computed((): NavItem[] => finalizeNav(buildSelfNavItems(true)))
const userNavGroups = computed(() => groupNav(userNavItems.value))

// Personal navigation items (for admin's "My Account" section). It includes the
// 用量与余额 page (/dashboard), which shows the admin's own account usage; the
// global admin dashboard stays under the admin section.
// Admins access 可用渠道 from this section just like regular users — there is no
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

// Admin navigation items
const adminNavItems = computed((): NavItem[] => {
  const baseItems: NavItem[] = [
    { path: '/admin/dashboard', label: t('nav.dashboard'), icon: DashboardIcon },
    { path: '/admin/glaud', label: t('glaud.adminTitle'), icon: GlaudIcon },
    { path: '/admin/openclaw', label: t('nav.openclawFleet'), icon: TenantsIcon },
    { path: '/admin/ops', label: t('nav.ops'), icon: OpsIcon, featureFlag: flagOpsMonitoring },
    { path: '/admin/users', label: t('nav.users'), icon: UsersIcon, hideInSimpleMode: true },
    { path: '/admin/groups', label: t('nav.groups'), icon: GroupsIcon },
    {
      path: '/admin/channels',
      label: t('nav.channelManagement'),
      icon: RouteIcon,
      hideInSimpleMode: true,
      expandOnly: true,
      children: [
        { path: '/admin/channels/pricing', label: t('nav.channelPricing'), icon: PriceTagIcon },
        { path: '/admin/channels/monitor', label: t('nav.channelMonitor'), icon: ModelStatusIcon, featureFlag: flagChannelMonitor },
      ],
    },
    // 「仅充值」站点连管理端的「订阅管理」入口也一并收起（路由本身不拦截）。
    { path: '/admin/subscriptions', label: t('nav.subscriptions'), icon: CreditCardIcon, hideInSimpleMode: true, featureFlag: flagSubscription },
    { path: '/admin/accounts', label: t('nav.accounts'), icon: GlobeIcon },
    { path: '/admin/plugins', label: t('nav.plugins'), icon: PluginIcon, featureFlag: flagPluginManagement },
    { path: '/admin/announcements', label: t('nav.announcements'), icon: BellIcon },
    { path: '/admin/telegram', label: t('nav.telegramBot'), icon: ChatIcon },
    { path: '/admin/proxies', label: t('nav.proxies'), icon: ServerIcon },
    {
      path: '/admin/security-audit',
      label: t('nav.securityAudit'),
      icon: ShieldIcon,
      expandOnly: true,
      featureFlag: flagRiskControl,
      children: [
        { path: '/admin/risk-control', label: t('nav.contentModeration'), icon: ShieldIcon },
        { path: '/admin/prompt-audit', label: t('nav.promptAudit'), icon: ShieldIcon },
      ],
    },
    { path: '/admin/redeem', label: t('nav.redeemCodes'), icon: TicketIcon, hideInSimpleMode: true },
    { path: '/admin/promo-codes', label: t('nav.promoCodes'), icon: GiftIcon, hideInSimpleMode: true },
    {
      path: '/admin/affiliates',
      label: t('nav.affiliateManagement'),
      icon: UsersIcon,
      hideInSimpleMode: true,
      expandOnly: true,
      featureFlag: flagAffiliate,
      children: [
        { path: '/admin/affiliates/invites', label: t('nav.affiliateInviteRecords'), icon: UsersIcon },
        { path: '/admin/affiliates/rebates', label: t('nav.affiliateRebateRecords'), icon: OrderIcon },
        { path: '/admin/affiliates/transfers', label: t('nav.affiliateTransferRecords'), icon: CreditCardIcon },
      ],
    },
    {
      path: '/admin/orders',
      label: t('nav.orderManagement'),
      icon: OrderIcon,
      hideInSimpleMode: true,
      expandOnly: true,
      featureFlag: flagAdminPayment,
      children: [
        { path: '/admin/orders/dashboard', label: t('nav.paymentDashboard'), icon: ChartIcon },
        { path: '/admin/orders', label: t('nav.orderManagement'), icon: OrderIcon },
        { path: '/admin/orders/plans', label: t('nav.paymentPlans'), icon: CreditCardIcon },
      ],
    },
    { path: '/admin/usage', label: t('nav.usage'), icon: UsageIcon },
    { path: '/admin/audit-logs', label: t('nav.auditLogs'), icon: AuditLogIcon, hideInSimpleMode: true }
  ]

  const visible = applyFeatureFlags(baseItems)

  // 简单模式下，在系统设置前插入 API密钥
  if (authStore.isSimpleMode) {
    const filtered = visible.filter(item => !item.hideInSimpleMode)
    filtered.push({ path: '/keys', label: t('nav.apiKeys'), icon: KeyIcon })
    if (flagMCP()) filtered.push({ path: '/settings/mcp', label: t('mcp.title'), icon: MCPIcon })
    filtered.push({ path: '/admin/settings', label: t('nav.settings'), icon: CogIcon })
    for (const cm of customMenuItemsForAdmin.value) {
      filtered.push({ path: `/custom/${cm.id}`, label: cm.label, icon: null, iconSvg: cm.icon_svg })
    }
    return filtered
  }

  visible.push({ path: '/admin/settings', label: t('nav.settings'), icon: CogIcon })
  for (const cm of customMenuItemsForAdmin.value) {
    visible.push({ path: `/custom/${cm.id}`, label: cm.label, icon: null, iconSvg: cm.icon_svg })
  }
  return visible
})

function toggleSidebar() {
  if (isDesktop.value) appStore.toggleSidebar()
  else appStore.setMobileOpen(false)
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
  if (mobileOpen.value) {
    setTimeout(() => {
      appStore.setMobileOpen(false)
    }, 150)
  }
}

function isActive(path: string): boolean {
  return route.path === path || route.path.startsWith(path + '/')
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
 * - Otherwise (default, e.g. /admin/orders): navigate to the parent path
 *   (router-link semantics) and ensure the group is expanded.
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

onMounted(() => {
  void refreshBatchImageAccess()
  if (!isAdmin.value) {
    void paymentAPI.getSubscriptionAccess()
      .then((res) => { subscriptionAccess.value = res.data.allowed })
      .catch(() => { subscriptionAccess.value = false })
  }
  if (isAdmin.value) {
    adminSettingsStore.fetch()
  }
  // Restore sidebar scroll position after route change re-mounts the component
  if (appStore.sidebarScrollTop > 0 && sidebarNavRef.value) {
    void nextTick(() => {
      if (sidebarNavRef.value) {
        sidebarNavRef.value.scrollTop = appStore.sidebarScrollTop
      }
    })
  }
})

onBeforeUnmount(() => {
  if (sidebarNavRef.value) {
    appStore.sidebarScrollTop = sidebarNavRef.value.scrollTop
  }
})
useModalScrollLock(mobileOpen)
watch(isDesktop, (desktop) => {
  if (desktop) closeMobile()
})
let previousFocus: HTMLElement | null = null
watch(mobileOpen, async (open) => {
  if (open) {
    previousFocus = document.activeElement as HTMLElement
    await nextTick()
    sidebarRef.value?.querySelector<HTMLButtonElement>('button')?.focus()
  } else previousFocus?.focus()
})
function handleDrawerKey(event: KeyboardEvent) {
  if (!mobileOpen.value) return
  if (event.key === 'Escape') closeMobile()
  if (event.key !== 'Tab') return
  const elements = [...(sidebarRef.value?.querySelectorAll<HTMLElement>('a[href], button:not(:disabled)') || [])]
    .filter(el => el.getClientRects().length > 0)
  const first = elements[0], last = elements[elements.length - 1]
  if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus() }
  else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus() }
}
onMounted(() => document.addEventListener('keydown', handleDrawerKey))
onBeforeUnmount(() => document.removeEventListener('keydown', handleDrawerKey))

</script>

<style scoped>
.sidebar-logo {
  flex: 0 0 2.25rem;
  min-width: 2.25rem;
}


.sidebar-brand {
  min-width: 0;
  flex: 1 1 auto;
  white-space: nowrap;
  transition:
    max-width 0.22s ease,
    opacity 0.14s ease,
    transform 0.14s ease;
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
  transition:
    opacity 0.16s ease,
    transform 0.16s ease;
}





.sidebar-label {
  display: block;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  transition:
    max-width 0.2s ease,
    opacity 0.12s ease,
    transform 0.12s ease;
  max-width: 12rem;
}

.sidebar-label-flex {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
}


/* Custom SVG icon in sidebar: constrain size without overriding uploaded SVG colors */
.sidebar-svg-icon {
  color: currentColor;
}

.sidebar-svg-icon :deep(svg) {
  display: block;
  width: 1.25rem;
  height: 1.25rem;
}
</style>
