<template>
  <main class="ag-consent mx-auto flex min-h-screen max-w-xl flex-col justify-center px-5 py-10" data-zone="connect">
    <section class="card space-y-5 p-6" aria-labelledby="desktop-title" :aria-busy="busy">
      <AgGlitchMark :size="64" />
      <h1 id="desktop-title" class="text-xl font-bold">{{ t('desktop.title') }}</h1>
      <p v-if="!request" role="alert">{{ t('desktop.invalid') }}</p>
      <template v-else>
        <p>{{ t('desktop.help') }}</p>
        <dl class="space-y-3">
          <div><dt class="text-xs">{{ t('desktop.pairing') }}</dt><dd class="text-2xl font-bold" data-testid="pairing">{{ request.state.slice(0, 6).toUpperCase() }}</dd></div>
          <div><dt class="text-xs">{{ t('desktop.account') }}</dt><dd class="break-all">{{ accountLabel }}</dd></div>
          <div><dt class="text-xs">{{ t('desktop.target') }}</dt><dd class="break-all">{{ request.redirect_uri }}</dd></div>
        </dl>
        <p v-if="failed" role="alert">{{ t(failed) }}</p>
        <p v-else-if="busy" role="status">{{ t('desktop.working') }}</p>
        <p v-else-if="!groups.length" role="status">{{ t('desktop.empty') }}</p>
        <div v-else>
          <label class="mb-2 block text-xs" for="desktop-group">{{ t(request.wallets ? 'desktop.firstWallet' : 'desktop.group') }}</label>
          <Select
            id="desktop-group" v-model="selected" :options="options" :aria-label="t(request.wallets ? 'desktop.firstWallet' : 'desktop.group')"
            aria-describedby="desktop-catalog" :error="catalog === 'empty' || catalog === 'failed'"
          />
          <div id="desktop-catalog" role="status" aria-live="polite" class="mt-2 text-sm">
            <template v-if="catalog === 'checking'">{{ t('desktop.checking') }}</template>
            <template v-else-if="catalog === 'after_grant'">{{ t('desktop.afterGrant') }}</template>
            <template v-else-if="catalog === 'available'">{{ t('desktop.available') }}</template>
            <template v-else>
              {{ t(catalog === 'empty' ? 'desktop.noModels' : 'desktop.checkFailed') }}
              <button type="button" class="ml-1 min-h-8 underline" @click="recheck++">{{ t('desktop.retry') }}</button>
            </template>
          </div>
          <fieldset v-if="request.wallets && groups.length > 1" :disabled="busy || !!failed" class="mt-4 min-w-0 space-y-1" data-testid="desktop-wallets">
            <legend class="mb-2 text-sm font-semibold">{{ t('desktop.otherWallets') }}</legend>
            <div class="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span role="status">{{ t('desktop.walletCount', { count: additional.length + 1 }) }}</span>
              <button type="button" class="min-h-8 underline" @click="included = additional.length ? [] : groups.map(g => g.id).filter(id => id !== selected).slice(0, 63)">
                {{ t(additional.length ? 'desktop.primaryOnly' : 'desktop.selectAll') }}
              </button>
            </div>
            <div class="max-h-44 overflow-y-auto">
              <label v-for="g in groups.filter(g => g.id !== selected)" :key="g.id" class="flex min-h-9 items-center gap-2 py-1 text-sm">
                <input v-model="included" type="checkbox" :value="g.id" :disabled="additional.length >= 63 && !included.includes(g.id)" />
                <span class="min-w-0 [overflow-wrap:anywhere]">{{ g.name }} · <span class="inline-block max-w-full">{{ t(g.subscription_type === 'subscription' ? 'desktop.plan' : 'desktop.wallet') }}</span></span>
              </label>
            </div>
            <p v-if="groups.length > 64" class="text-xs">{{ t('desktop.maxWallets') }}</p>
          </fieldset>
          <fieldset v-if="imageGroups.length" data-testid="desktop-images" class="mt-4 min-w-0 space-y-1" :disabled="busy || !!failed">
            <legend class="mb-1 text-sm font-semibold">{{ t('desktop.imageAccess') }}</legend>
            <p id="image-terms" class="text-xs">{{ t('desktop.imageTerms') }}</p>
            <div class="max-h-32 overflow-y-auto">
              <label v-for="g in imageGroups" :key="g.id" class="flex min-h-9 items-center gap-2 py-1 text-sm">
                <input v-model="images" type="checkbox" :value="g.id" aria-describedby="image-terms" />
                <span class="min-w-0 [overflow-wrap:anywhere]">{{ g.name }}</span>
              </label>
            </div>
          </fieldset>
        </div>
        <p class="text-sm">{{ t(request.wallets ? 'desktop.walletTerms' : 'desktop.terms') }}</p>
        <div class="flex flex-wrap justify-end gap-3">
          <button type="button" class="btn btn-secondary" :disabled="busy" @click="decide(false)">{{ t('desktop.cancel') }}</button>
          <button type="button" class="btn btn-primary" data-testid="allow-device" :disabled="busy || !!failed || !ready || !selected || !accountId" @click="decide(true)">{{ t(request.wallets && additional.length ? 'desktop.allowWallets' : 'desktop.allow', { count: additional.length + 1 }) }}</button>
        </div>
      </template>
    </section>
  </main>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'
import { desktopCallback, desktopCatalog, desktopRequest, type DesktopCatalog } from '@/api/desktop'
import { getAvailable } from '@/api/groups'
import AgGlitchMark from '@/components/brand/AgGlitchMark.vue'
import Select from '@/components/common/Select.vue'
import { platformUsesGateway } from '@/constants/platformCatalog'
import { useAuthStore } from '@/stores/auth'
import type { Group } from '@/types'

const { t } = useI18n()
const auth = useAuthStore()
const route = useRoute()
const request = computed(() => desktopRequest(route.query))
const accountLabel = computed(() => auth.user?.email?.trim() || auth.user?.username?.trim())
const accountId = computed(() => {
  const id = auth.user?.id
  return id && id > 0 && Number.isSafeInteger(id) && accountLabel.value ? id : null
})
const busy = ref(false)
const failed = ref<'desktop.failed' | 'desktop.accountChanged' | null>(null)
const selected = ref<number | null>(null)
const groups = ref<Group[]>([])
const included = ref<number[]>([])
const additional = computed(() => request.value?.wallets
  ? groups.value.filter(g => g.id !== selected.value && included.value.includes(g.id)).map(g => g.id)
  : [])
const images = ref<number[]>([])
const imageGroups = computed(() => request.value?.images
  ? groups.value.filter(g => g.allow_image_generation === true &&
    ['openai', 'composite', 'grok'].includes(g.platform) &&
    (g.id === selected.value || additional.value.includes(g.id)))
  : [])
watch(imageGroups, list => {
  images.value = images.value.filter(id => list.some(g => g.id === id))
}, { flush: 'sync' })
const catalog = ref<DesktopCatalog | 'checking' | 'failed'>('checking')
const recheck = ref(0)
const ready = computed(() => catalog.value === 'available' || catalog.value === 'after_grant')
const options = computed(() => groups.value.map(g => ({
  value: g.id,
  label: g.name + ' · ' + t(g.subscription_type === 'subscription' ? 'desktop.plan' : 'desktop.wallet')
})))
watch([request, accountId], async ([q, userId], _, onCleanup) => {
  const controller = new AbortController()
  onCleanup(() => controller.abort())
  groups.value = []
  included.value = []
  images.value = []
  selected.value = null
  busy.value = false
  failed.value = userId ? null : 'desktop.accountChanged'
  if (!q || !userId) return
  busy.value = true
  try {
    const list = await getAvailable({ signal: controller.signal })
    if (controller.signal.aborted) return
    groups.value = list.filter(g => g.status === 'active' &&
      (platformUsesGateway(g.platform, 'openai') || ['anthropic', 'composite'].includes(g.platform)))
    selected.value = groups.value[0]?.id ?? null
    if (q.wallets && groups.value.length <= 64) included.value = groups.value.map(g => g.id)
  } catch {
    if (!controller.signal.aborted) failed.value = 'desktop.failed'
  } finally {
    if (!controller.signal.aborted) busy.value = false
  }
}, { immediate: true })

// Inspect just the selected group. A slow response from a previous selection
// must never enable consent for the new one, even if cancellation races it.
watch([selected, accountId, request, recheck], async ([groupId, userId, q], _, onCleanup) => {
  catalog.value = 'checking'
  if (!q || !userId || !groupId || !groups.value.some(g => g.id === groupId)) return
  const controller = new AbortController()
  onCleanup(() => controller.abort())
  try {
    const status = await desktopCatalog(userId, groupId, controller.signal)
    if (!controller.signal.aborted) catalog.value = status
  } catch (error) {
    if (controller.signal.aborted) return
    if (error && typeof error === 'object' && 'reason' in error && error.reason === 'DESKTOP_ACCOUNT_CHANGED') {
      failed.value = 'desktop.accountChanged'
    } else {
      catalog.value = 'failed'
    }
  }
}, { flush: 'sync' })

async function decide(allow: boolean) {
  const q = request.value
  const userId = accountId.value
  const groupId = selected.value
  if (!q || busy.value) return
  const consent = userId && groupId && ready.value && !failed.value && groups.value.some(g => g.id === groupId)
    ? { userId, groupId, walletIds: additional.value, imageGroupIds: images.value } : undefined
  if (allow && !consent) return
  busy.value = true
  try {
    const href = await desktopCallback(q, allow ? consent : undefined)
    if (q === request.value && userId === accountId.value) window.location.replace(href)
  } catch (error) {
    if (q !== request.value || userId !== accountId.value) return
    busy.value = false
    failed.value = error && typeof error === 'object' && 'reason' in error && error.reason === 'DESKTOP_ACCOUNT_CHANGED'
      ? 'desktop.accountChanged' : 'desktop.failed'
  }
}
</script>
