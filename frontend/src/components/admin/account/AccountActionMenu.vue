<template>
  <Teleport to="body">
    <div v-if="show && anchorRect">
      <!-- Backdrop: click anywhere outside to close -->
      <div class="fixed inset-0 z-[9998]" @click="emit('close')"></div>
      <div
        ref="menuRef"
        class="action-menu-content ag-account-action-menu fixed z-[9999] w-64 overflow-y-auto overscroll-contain border border-gray-200 bg-white dark:border-dark-700 dark:bg-dark-800"
        :style="menuStyle"
        role="menu"
        :aria-label="account?.name"
        @click.capture="restoreFocus"
        @click.stop
        @keydown="onMenuKeydown"
      >
        <div class="py-1">
          <template v-if="account">
            <button type="button" role="menuitem" @click="$emit('test', account); $emit('close')" class="flex w-full items-center gap-2 px-4 py-2 text-sm hover:bg-gray-100 dark:hover:bg-dark-700">
              <Icon name="play" size="sm" class="text-green-500" />
              {{ t('admin.accounts.testConnection') }}
            </button>
            <button type="button" role="menuitem" @click="$emit('stats', account); $emit('close')" class="flex w-full items-center gap-2 px-4 py-2 text-sm hover:bg-gray-100 dark:hover:bg-dark-700">
              <Icon name="chartBar" size="sm" class="text-indigo-500" />
              {{ t('admin.accounts.viewStats') }}
            </button>
            <button type="button" role="menuitem" @click="$emit('schedule', account); $emit('close')" class="flex w-full items-center gap-2 px-4 py-2 text-sm hover:bg-gray-100 dark:hover:bg-dark-700">
              <Icon name="clock" size="sm" class="text-orange-500" />
              {{ t('admin.scheduledTests.schedule') }}
            </button>
            <button type="button" role="menuitem" v-if="canDuplicate" @click="$emit('duplicate', account); $emit('close')" class="flex w-full items-center gap-2 px-4 py-2 text-sm hover:bg-gray-100 dark:hover:bg-dark-700">
              <Icon name="copy" size="sm" class="text-sky-500" />
              {{ t('admin.accounts.duplicateAccount') }}
            </button>
            <!-- 影子账号不持凭据:重授权/刷新 token 对其无效(后端拒绝),故隐藏(外审 G4)。 -->
            <template v-if="(account.type === 'oauth' || account.type === 'setup-token') && !isShadow">
              <button type="button" role="menuitem" @click="$emit('reauth', account); $emit('close')" class="flex w-full items-center gap-2 px-4 py-2 text-sm text-blue-600 hover:bg-gray-100 dark:hover:bg-dark-700">
                <Icon name="link" size="sm" />
                {{ t('admin.accounts.reAuthorize') }}
              </button>
              <button type="button" role="menuitem" @click="$emit('refresh-token', account); $emit('close')" :title="t('admin.accounts.refreshTokenHint')" class="flex w-full items-center gap-2 px-4 py-2 text-sm text-purple-600 hover:bg-gray-100 dark:hover:bg-dark-700">
                <Icon name="refresh" size="sm" />
                {{ t('admin.accounts.refreshToken') }}
              </button>
            </template>
            <button type="button" role="menuitem" v-if="isOpenAIOAuthParent" @click="$emit('create-spark-shadow', account); $emit('close')" class="flex w-full items-center gap-2 px-4 py-2 text-sm text-amber-600 hover:bg-gray-100 dark:hover:bg-dark-700">
              <Icon name="sparkles" size="sm" />
              {{ t('admin.accounts.createSparkShadow') }}
            </button>
            <button type="button" role="menuitem" v-if="supportsPrivacy" @click="$emit('set-privacy', account); $emit('close')" class="flex w-full items-center gap-2 px-4 py-2 text-sm text-emerald-600 hover:bg-gray-100 dark:hover:bg-dark-700">
              <Icon name="shield" size="sm" />
              {{ t('admin.accounts.setPrivacy') }}
            </button>
            <div v-if="hasRecoverableState" class="my-1 border-t border-gray-100 dark:border-dark-700"></div>
            <button type="button" role="menuitem" v-if="hasRecoverableState" @click="$emit('recover-state', account); $emit('close')" class="flex w-full items-center gap-2 px-4 py-2 text-sm text-emerald-600 hover:bg-gray-100 dark:hover:bg-dark-700">
              <Icon name="sync" size="sm" />
              {{ t('admin.accounts.recoverState') }}
            </button>
            <button type="button" role="menuitem" v-if="hasQuotaLimit" @click="$emit('reset-quota', account); $emit('close')" class="flex w-full items-center gap-2 px-4 py-2 text-sm text-teal-600 hover:bg-gray-100 dark:hover:bg-dark-700">
              <Icon name="refresh" size="sm" />
              {{ t('admin.accounts.resetQuota') }}
            </button>
          </template>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useResizeObserver } from '@vueuse/core'
import { readViewportBounds } from '@/utils/floatingPanel'
import { navigateMenu } from '@/utils/menuNavigation'
import { useI18n } from 'vue-i18n'
import { Icon } from '@/components/icons'
import type { Account } from '@/types'
import { supportsAccountQuota } from '@/utils/accountQuota'

const props = defineProps<{ show: boolean; account: Account | null; anchorRect: DOMRect | null; anchor?: HTMLElement | null }>()
const emit = defineEmits(['close', 'test', 'stats', 'schedule', 'duplicate', 'reauth', 'refresh-token', 'recover-state', 'reset-quota', 'set-privacy', 'create-spark-shadow'])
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
.ag-account-action-menu button {
  text-align: left;
  overflow-wrap: anywhere;
}

.ag-account-action-menu button > svg {
  flex-shrink: 0;
}
</style>
