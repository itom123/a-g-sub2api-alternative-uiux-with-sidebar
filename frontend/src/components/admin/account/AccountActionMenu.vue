<template>
  <Teleport :to="floatingLayer()">
    <div v-if="show && anchorRect">
      <!-- Backdrop: click anywhere outside to close -->
      <div class="fixed inset-0 z-[9998]" @click="emit('close')"></div>
      <div
        ref="menuRef"
        class="action-menu-content ag-account-action-menu ag-floating-menu fixed w-64"
        :style="menuStyle"
        role="menu"
        :aria-label="account?.name"
        @click.capture="restoreFocus"
        @click.stop
        @keydown="onMenuKeydown"
      >
        <!-- Look, connect, change; what mends the account stands last, under its own line. -->
        <div v-if="account" class="ag-floating-menu-body">
          <template v-for="(item, index) in items" :key="item.event">
            <div v-if="item.mends && !items[index - 1]?.mends" class="my-1 border-t" role="separator"></div>
            <button type="button" role="menuitem" :title="item.title" :data-testid="`account-menu-${item.event}`" @click="pick(item.event)">
              <Icon :name="item.icon" size="sm" aria-hidden="true" />
              <span>{{ item.label }}</span>
            </button>
          </template>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { floatingLayer } from '@/utils/floatingLayer'
import { computed, ref, watch } from 'vue'
import { useResizeObserver } from '@vueuse/core'
import { readViewportBounds } from '@/utils/floatingPanel'
import { navigateMenu } from '@/utils/menuNavigation'
import { useI18n } from 'vue-i18n'
import { Icon } from '@/components/icons'
import type { IconName } from '@/components/icons/iconPaths'
import type { Account } from '@/types'
import { supportsAccountQuota } from '@/utils/accountQuota'

const props = defineProps<{ show: boolean; account: Account | null; anchorRect: DOMRect | null; anchor?: HTMLElement | null }>()
type MenuEvent = 'test' | 'stats' | 'schedule' | 'duplicate' | 'reauth' | 'refresh-token' | 'recover-state' | 'reset-quota' | 'set-privacy' | 'create-spark-shadow' | 'sync-group'
const emit = defineEmits(['close', 'test', 'stats', 'schedule', 'duplicate', 'reauth', 'refresh-token', 'recover-state', 'reset-quota', 'set-privacy', 'create-spark-shadow', 'sync-group'])
const { t } = useI18n()
const menuRef = ref<HTMLElement | null>(null)
const menuStyle = ref<Record<string, string>>({})

function updatePosition() {
  if (!menuRef.value || !props.anchorRect) return
  const { bounds, visible } = readViewportBounds(8)
  const { width, height } = menuRef.value.getBoundingClientRect()
  const anchor = props.anchor?.getBoundingClientRect() ?? props.anchorRect
  const maxTop = bounds.bottom - height
  const top = anchor.bottom + 4 <= maxTop ? anchor.bottom + 4 : anchor.top - height - 4
  const left = visible.right - visible.left < 768
    ? anchor.left + (anchor.width - width) / 2
    : anchor.right - width
  menuStyle.value = {
    top: Math.max(bounds.top, Math.min(top, maxTop)) + 'px',
    left: Math.max(bounds.left, Math.min(left, bounds.right - width)) + 'px',
    maxWidth: Math.max(0, bounds.right - bounds.left) + 'px',
    maxHeight: Math.max(0, bounds.bottom - bounds.top) + 'px'
  }
}

// Measure after rendering; menu items and translated labels can change its size.
watch([menuRef, () => props.anchorRect], updatePosition, { flush: 'post' })
useResizeObserver(menuRef, updatePosition)

const canDuplicate = computed(() => {
  if (!props.account || props.account.parent_account_id != null) return false
  return ['apikey', 'upstream', 'bedrock', 'service_account'].includes(props.account.type)
})
const isRateLimited = computed(() => {
  if (props.account?.rate_limit_reset_at && new Date(props.account.rate_limit_reset_at) > new Date()) {
    return true
  }
  const modelLimits = (props.account?.extra as Record<string, unknown> | undefined)?.model_rate_limits as
    | Record<string, { rate_limit_reset_at: string }>
    | undefined
  if (modelLimits) {
    const now = new Date()
    return Object.values(modelLimits).some(info => new Date(info.rate_limit_reset_at) > now)
  }
  return false
})
const isOverloaded = computed(() => props.account?.overload_until && new Date(props.account.overload_until) > new Date())
const isTempUnschedulable = computed(() => props.account?.temp_unschedulable_until && new Date(props.account.temp_unschedulable_until) > new Date())
const hasRecoverableState = computed(() => {
  return props.account?.status === 'error' || Boolean(isRateLimited.value) || Boolean(isOverloaded.value) || Boolean(isTempUnschedulable.value)
})
const isAntigravityOAuth = computed(() => props.account?.platform === 'antigravity' && props.account?.type === 'oauth')
const isOpenAIOAuth = computed(() => props.account?.platform === 'openai' && props.account?.type === 'oauth')
// 影子账号(链接型,持 parent_account_id)不持凭据、type 不可变,凭据/隐私类操作对其无效。
const isShadow = computed(() => props.account?.parent_account_id != null)
// A "parent" OpenAI OAuth account is one that is NOT itself a shadow (parent_account_id == null)
const isOpenAIOAuthParent = computed(() => isOpenAIOAuth.value && !isShadow.value)
const supportsPrivacy = computed(() => (isAntigravityOAuth.value || isOpenAIOAuth.value) && !isShadow.value)
const hasQuotaLimit = computed(() => {
  return supportsAccountQuota(props.account?.type) && (
    (props.account?.quota_limit ?? 0) > 0 ||
    (props.account?.quota_daily_limit ?? 0) > 0 ||
    (props.account?.quota_weekly_limit ?? 0) > 0
  )
})

// A provider key takes its name and notes from the group its upstream reports.
const canSyncGroup = computed(() => props.account?.type === 'apikey' || (props.account?.platform === 'antigravity' && props.account?.type === 'upstream'))
// 影子账号不持凭据:重授权/刷新 token 对其无效(后端拒绝),故隐藏(外审 G4)。
const holdsLogin = computed(() => (props.account?.type === 'oauth' || props.account?.type === 'setup-token') && !isShadow.value)

const items = computed(() => {
  const list: Array<false | { event: MenuEvent; icon: IconName; label: string; title?: string; mends?: boolean }> = [
    { event: 'test', icon: 'play', label: t('admin.accounts.testConnection') },
    { event: 'stats', icon: 'chartBar', label: t('admin.accounts.viewStats') },
    { event: 'schedule', icon: 'clock', label: t('admin.scheduledTests.schedule') },
    canDuplicate.value && { event: 'duplicate', icon: 'copy', label: t('admin.accounts.duplicateAccount') },
    canSyncGroup.value && { event: 'sync-group', icon: 'sync', label: t('admin.accounts.upstreamBilling.menuSync'), title: t('admin.accounts.upstreamBilling.saveGroup') },
    holdsLogin.value && { event: 'reauth', icon: 'link', label: t('admin.accounts.reAuthorize') },
    holdsLogin.value && { event: 'refresh-token', icon: 'refresh', label: t('admin.accounts.refreshToken'), title: t('admin.accounts.refreshTokenHint') },
    isOpenAIOAuthParent.value && { event: 'create-spark-shadow', icon: 'sparkles', label: t('admin.accounts.createSparkShadow') },
    supportsPrivacy.value && { event: 'set-privacy', icon: 'shield', label: t('admin.accounts.setPrivacy') },
    hasRecoverableState.value && { event: 'recover-state', icon: 'sync', label: t('admin.accounts.recoverState'), mends: true },
    hasQuotaLimit.value && { event: 'reset-quota', icon: 'refresh', label: t('admin.accounts.resetQuota'), mends: true },
  ]
  return list.filter((item): item is Exclude<typeof item, false> => Boolean(item))
})
function pick(event: MenuEvent) {
  emit(event, props.account)
  emit('close')
}

function restoreFocus() {
  props.anchor?.focus({ preventScroll: true })
}

function close(restore: boolean) {
  if (restore) restoreFocus()
  emit('close')
}

function onMenuKeydown(event: KeyboardEvent) {
  if (menuRef.value) navigateMenu(event, menuRef.value, close)
}

function handleKeydown(event: KeyboardEvent) {
  if (event.key !== 'Escape' || event.isComposing || event.defaultPrevented) return
  event.preventDefault()
  event.stopPropagation()
  close(true)
}

function handleScroll(event: Event) {
  if (event.target instanceof Node && menuRef.value?.contains(event.target)) return
  close(false)
}

watch(menuRef, menu => {
  if (menu && props.anchor?.matches(':focus-visible')) {
    menu.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus({ preventScroll: true })
  }
}, { flush: 'post' })

watch(() => props.show, (visible, _, cleanup) => {
  if (!visible) return
  window.addEventListener('keydown', handleKeydown, true)
  window.addEventListener('resize', updatePosition)
  window.addEventListener('scroll', handleScroll, true)
  window.visualViewport?.addEventListener('resize', updatePosition)
  cleanup(() => {
    window.removeEventListener('keydown', handleKeydown, true)
    window.removeEventListener('resize', updatePosition)
    window.removeEventListener('scroll', handleScroll, true)
    window.visualViewport?.removeEventListener('resize', updatePosition)
  })
}, { immediate: true })
</script>

<style scoped>
:root body .ag-account-action-menu:not(#ag) { overflow: hidden; }
.ag-account-action-menu button { overflow-wrap: anywhere; }
</style>
