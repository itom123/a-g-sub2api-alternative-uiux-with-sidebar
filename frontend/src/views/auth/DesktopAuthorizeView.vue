<template>
  <main class="mx-auto flex min-h-screen max-w-xl flex-col justify-center px-5 py-10" data-zone="connect">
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
          <label class="mb-2 block text-xs" for="desktop-group">{{ t('desktop.group') }}</label>
          <Select id="desktop-group" v-model="selected" :options="options" />
        </div>
        <p class="text-sm">{{ t('desktop.terms') }}</p>
        <div class="flex flex-wrap justify-end gap-3">
          <button type="button" class="btn btn-secondary" :disabled="busy" @click="decide(false)">{{ t('desktop.cancel') }}</button>
          <button type="button" class="btn btn-primary" data-testid="allow-device" :disabled="busy || !!failed || !selected || !accountId" @click="decide(true)">{{ t('desktop.allow') }}</button>
        </div>
      </template>
    </section>
  </main>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'
import { desktopCallback, desktopRequest } from '@/api/desktop'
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
const options = computed(() => groups.value.map(g => ({
  value: g.id,
  label: g.name + ' · ' + t(g.subscription_type === 'subscription' ? 'desktop.plan' : 'desktop.wallet')
})))
watch([request, accountId], async ([q, userId], _, onCleanup) => {
  const controller = new AbortController()
  onCleanup(() => controller.abort())
  groups.value = []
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
  } catch {
    if (!controller.signal.aborted) failed.value = 'desktop.failed'
  } finally {
    if (!controller.signal.aborted) busy.value = false
  }
}, { immediate: true })

async function decide(allow: boolean) {
  const q = request.value
  const userId = accountId.value
  const groupId = selected.value
  if (!q || busy.value) return
  const consent = userId && groupId && !failed.value && groups.value.some(g => g.id === groupId)
    ? { userId, groupId } : undefined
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
