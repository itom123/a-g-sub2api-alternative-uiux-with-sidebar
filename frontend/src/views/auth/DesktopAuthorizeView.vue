<template>
  <!-- What is being allowed, in the order it is judged: the code that must match, who and where, which groups pay, what it
       means, then no or yes. The stage is the sign-in one (AuthLayout). -->
  <AuthLayout :title="t('desktop.title')" :log="false" tall>
    <div class="ag-auth-step" data-zone="connect" :aria-busy="busy">
      <div v-if="!request" class="ag-auth-body ag-auth-say"><p role="alert">{{ t('desktop.invalid') }}</p></div>
      <template v-else>
        <div class="ag-star consent-star">
          <span class="account-caption">{{ t('desktop.pairing') }}</span>
          <strong class="consent-code" data-testid="pairing">{{ request.state.slice(0, 6).toUpperCase() }}</strong>
          <p>{{ t('desktop.help') }}</p>
        </div>

        <dl class="ag-rooms consent-facts" data-stack>
          <div><dt>{{ t('desktop.account') }}</dt><dd><BreakingText :text="accountLabel || '—'" /></dd></div>
          <div><dt>{{ t('desktop.target') }}</dt><dd class="consent-exact"><AddressText :value="request.redirect_uri" /></dd></div>
        </dl>

        <p v-if="failed" role="alert" class="ag-auth-error">{{ t(failed) }}</p>
        <!-- The groups are on their way: a pale line where the first of them will stand. -->
        <div v-else-if="busy && !groups.length" class="ag-form ag-auth-body" role="status">
          <div>
            <p class="input-label">{{ t(request.wallets ? 'desktop.firstWallet' : 'desktop.group') }}</p>
            <div class="consent-soon"><i class="ag-waiting" /></div>
            <p class="consent-line">{{ t('desktop.working') }}</p>
          </div>
        </div>
        <p v-else-if="!groups.length" role="status" class="ag-auth-note">{{ t('desktop.empty') }}</p>
        <!-- While the answer is on its way the choices stay where they are, shut. -->
        <template v-else>
          <p v-if="busy" role="status" class="sr-only">{{ t('desktop.working') }}</p>
          <div class="ag-form ag-auth-body">
            <div>
              <label class="input-label" for="desktop-group">{{ t(request.wallets ? 'desktop.firstWallet' : 'desktop.group') }}</label>
              <Select
                id="desktop-group" v-model="selected" :options="options" :aria-label="t(request.wallets ? 'desktop.firstWallet' : 'desktop.group')"
                aria-describedby="desktop-catalog" :error="catalog === 'empty' || catalog === 'failed'" :disabled="busy"
              />
              <div id="desktop-catalog" role="status" aria-live="polite" class="consent-line" :data-tone="catalog === 'empty' || catalog === 'failed' ? 'warn' : undefined">
                <template v-if="catalog === 'checking'">{{ t('desktop.checking') }}</template>
                <template v-else-if="catalog === 'after_grant'">{{ t('desktop.afterGrant') }}</template>
                <template v-else-if="catalog === 'available'">{{ t('desktop.available') }}</template>
                <template v-else>
                  {{ t(catalog === 'empty' ? 'desktop.noModels' : 'desktop.checkFailed') }}
                  <button type="button" @click="recheck++">{{ t('desktop.retry') }}</button>
                </template>
              </div>
            </div>
          </div>

          <fieldset v-if="request.wallets && groups.length > 1" :disabled="busy || !!failed" class="ag-section consent-group" data-testid="desktop-wallets">
            <legend class="sr-only">{{ t('desktop.otherWallets') }}</legend>
            <TitleCard :title="t('desktop.otherWallets')" :level="2" plain>
              <template #left>
                <button type="button" class="btn btn-secondary" @click="included = additional.length ? [] : groups.map(g => g.id).filter(id => id !== selected).slice(0, 63)">
                  {{ t(additional.length ? 'desktop.primaryOnly' : 'desktop.selectAll') }}
                </button>
              </template>
              <template #right><span role="status" class="ag-title-word">{{ t('desktop.walletCount', { count: additional.length + 1 }) }}</span></template>
            </TitleCard>
            <div class="ag-rooms consent-choices" data-stack>
              <label v-for="g in groups.filter(g => g.id !== selected)" :key="g.id">
                <input v-model="included" type="checkbox" :value="g.id" :disabled="additional.length >= 63 && !included.includes(g.id)" />
                <span>{{ g.name }}</span>
                <span class="consent-kind">{{ t(g.subscription_type === 'subscription' ? 'desktop.plan' : 'desktop.wallet') }}</span>
              </label>
            </div>
            <p v-if="groups.length > 64" class="ag-auth-note">{{ t('desktop.maxWallets') }}</p>
          </fieldset>

          <fieldset v-if="imageGroups.length" data-testid="desktop-images" class="ag-section consent-group" :disabled="busy || !!failed">
            <legend class="sr-only">{{ t('desktop.imageAccess') }}</legend>
            <TitleCard :title="t('desktop.imageAccess')" :level="2" plain />
            <div class="ag-rooms consent-choices" data-stack>
              <label v-for="g in imageGroups" :key="g.id">
                <input v-model="images" type="checkbox" :value="g.id" aria-describedby="image-terms" />
                <span>{{ g.name }}</span>
              </label>
            </div>
            <ul id="image-terms" class="consent-terms"><li v-for="line in sentences(t('desktop.imageTerms'))" :key="line">{{ line }}</li></ul>
          </fieldset>
        </template>

        <ul class="consent-terms"><li v-for="line in sentences(t(request.wallets ? 'desktop.walletTerms' : 'desktop.terms'))" :key="line">{{ line }}</li></ul>

        <div class="ag-auth-keep">
          <div class="ag-floor" data-bleed>
            <button type="button" class="btn btn-secondary" :disabled="busy" @click="decide(false)">{{ t('desktop.cancel') }}</button>
            <button type="button" class="btn btn-primary" data-testid="allow-device" :disabled="busy || !!failed || !ready || !selected || !accountId" @click="decide(true)">{{ t(request.wallets && additional.length ? 'desktop.allowWallets' : 'desktop.allow', { count: additional.length + 1 }) }}</button>
          </div>
        </div>
      </template>
    </div>
  </AuthLayout>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'
import { desktopCallback, desktopCatalog, desktopRequest, type DesktopCatalog } from '@/api/desktop'
import { getAvailable } from '@/api/groups'
import { AuthLayout } from '@/components/layout'
import BreakingText from '@/components/common/BreakingText.vue'
import Select from '@/components/common/Select.vue'
import TitleCard from '@/components/common/TitleCard.vue'
import AddressText from '@/components/keys/AddressText.vue'
import { platformUsesGateway } from '@/constants/platformCatalog'
import { useAuthStore } from '@/stores/auth'
import type { Group } from '@/types'

const { t } = useI18n()
// Terms are read one sentence to a line.
const sentences = (text: string) => text.replace(/(。)|(\.)\s+/g, '$1$2\n').split('\n').filter(Boolean)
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

<style scoped>
/* 24px between the star's own line and its words. */
.consent-star { row-gap: var(--ag-space-03); padding-block: var(--ag-space-07); }
:root body .consent-star > p:not(#ag) { margin: 0; font-size: var(--ag-type-reading); line-height: var(--ag-lead-reading); text-wrap: balance; }
:root body .consent-code:not(#ag) { font-size: var(--ag-type-display); font-weight: 600; line-height: var(--ag-lead-display); letter-spacing: .08em; margin-inline-end: -.08em; overflow-wrap: anywhere; }
/* Side by side the names stand on one line, also when the address under one of them takes two. */
.consent-facts { margin: 0; }
.consent-facts > div { display: grid; align-content: start; justify-items: center; gap: var(--ag-space-02); padding: var(--ag-space-05); text-align: center; }
:root body .consent-facts dt:not(#ag) { font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); color: color-mix(in srgb, currentColor var(--ag-ink-2-share), transparent) !important; }
/* A return address is judged letter by letter: no ligature joins two of its signs. */
:root body .consent-facts dd:not(#ag) { max-width: 100%; margin: 0; font-size: var(--ag-type-body); font-weight: 600; line-height: var(--ag-lead-body); font-variant-ligatures: none; overflow-wrap: anywhere; }
:root body .consent-facts dd.consent-exact:not(#ag) { font-size: var(--ag-type-caption); font-weight: 400; line-height: var(--ag-lead-caption); }
/* Its small letters stand on the line of the larger ones beside it. */
@media (min-width: 768px) { :root body .consent-facts dt + dd.consent-exact:not(#ag) { margin-block: var(--ag-space-01); } }
.consent-soon { display: grid; align-content: center; height: var(--ag-control); border: 1px solid var(--ag-wall) !important; }
.consent-line { min-height: var(--ag-lead-caption); margin: var(--ag-gap-help) 0 0; font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); text-align: center; text-wrap: balance; }
:root body .consent-line[data-tone='warn']:not(#ag) { color: var(--ag-warn-ink) !important; }
.consent-line[data-tone='warn']::before { content: '▲ '; }
.consent-line > button { font-weight: 600; text-decoration: underline; text-underline-offset: 4px; }
/* What is chosen from: one room a group, its name at the left wall and how it is paid at the right. */
:root body .consent-group:not(#ag) { grid-template-rows: none; min-width: 0; margin: 0; padding: 0; border: 0; background: var(--ag-wall); }
/* A long name takes a second line; its room grows with it and the list scrolls. The list begins with a line, like every
   section's own rooms. */
.consent-choices { grid-auto-rows: max-content; max-height: calc(var(--ag-band) * 6 + 5px); overflow-y: auto; border-top: 1px solid var(--ag-wall) !important; }
.consent-choices > label { font-size: var(--ag-type-body); line-height: var(--ag-lead-body); display: flex; align-items: center; gap: var(--ag-gap-icon); min-height: var(--ag-band); padding: var(--ag-space-02) var(--ag-pad-room); cursor: pointer; }
.consent-choices > label:last-child:nth-child(odd) { grid-column: 1 / -1; }
.consent-choices > label > span { min-width: 0; overflow-wrap: anywhere; }
:root body .consent-kind:not(#ag) { flex: none; margin-inline-start: auto; font-size: var(--ag-type-caption); color: color-mix(in srgb, currentColor var(--ag-ink-2-share), transparent) !important; }
/* The terms: each sentence on a line of its own, 8px from the next, on the axis like the rest of the sheet. */
.consent-terms { display: grid; gap: var(--ag-space-03); margin: 0; padding: var(--ag-pad-room); background: var(--ag-paper); list-style: none; }
.consent-choices + .consent-terms { padding-block: var(--ag-space-05); border-top: 1px solid var(--ag-wall) !important; }
.consent-terms > li { font-size: var(--ag-type-reading); line-height: var(--ag-lead-reading); text-align: center; text-wrap: balance; }
/* Chinese lines break after a mark, never inside a word. */
:root:lang(zh) body .consent-star > p:not(#ag), :root:lang(zh) body .consent-line:not(#ag), :root:lang(zh) body .consent-terms > li:not(#ag) { word-break: keep-all; overflow-wrap: anywhere; }
</style>
