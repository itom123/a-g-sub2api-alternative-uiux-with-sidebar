<template>
  <AppLayout>
    <div class="ag-page glaud-page">
      <header class="glaud-heading"><h1>{{ t('glaud.adminTitle') }}</h1></header>
      <p v-if="error" role="alert">{{ error }}</p>
      <RouterLink v-if="needsAuthenticator" to="/profile" class="btn btn-secondary">{{ t('glaud.openProfile') }}</RouterLink>
      <section v-else-if="locked" class="glaud-block glaud-narrow">
        <h2>{{ t('glaud.verification') }}</h2>
        <p>{{ t('glaud.verifyHint') }}</p>
        <form class="glaud-form" @submit.prevent="verify">
          <label>{{ t('glaud.password') }}<input v-model="password" type="password" autocomplete="current-password" required /></label>
          <label>{{ t('glaud.code') }}
            <input v-model="code" type="text" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" required />
          </label>
          <button class="btn btn-primary" :disabled="busy">{{ t('glaud.verify') }}</button>
        </form>
      </section>
      <template v-else-if="overview">
        <p v-if="!overview.enabled" role="status">{{ t('glaud.unavailable') }}</p>
        <section v-else class="glaud-block">
          <h2>{{ t('glaud.capacity') }}</h2>
          <p>{{ t('glaud.seats', {approved: overview.approved, reserved: overview.reserved, capacity: overview.capacity}) }}</p>
          <form class="glaud-actions" @submit.prevent="updateCapacity">
            <label>{{ t('glaud.capacity') }}
              <input v-model.number="capacity" type="number" :min="Math.max(1, used)" max="50" step="1" required />
            </label>
            <button class="btn btn-secondary" :disabled="busy || capacity === overview.capacity">{{ t('glaud.saveCapacity') }}</button>
          </form>
        </section>
        <section v-if="overview.enabled" class="glaud-block">
          <div class="glaud-line">
            <h2>{{ t('glaud.requests') }}</h2>
            <button class="btn btn-secondary" :disabled="busy" @click="refresh">{{ t('glaud.refresh') }}</button>
          </div>
          <label>{{ t('glaud.filter') }}
            <select v-model="filter" :aria-label="t('glaud.filter')">
              <option value="current">{{ t('glaud.currentEntries') }}</option>
              <option v-for="f in filters" :key="f" :value="f">{{ t('glaud.states.' + f) }}</option>
            </select>
          </label>
          <p v-if="used >= overview.capacity">{{ t('glaud.atCapacity') }}</p>
          <p v-if="entries.length === 0">{{ t('glaud.emptyEntries') }}</p>
          <ul v-else class="glaud-rows">
            <li v-for="entry in entries" :key="entry.user_id" class="glaud-member">
              <div>
                <strong>{{ entry.email }}</strong>
                <p>{{ t('glaud.states.' + entry.access) }}<template v-if="entry.requested_at"> · <time :datetime="entry.requested_at">{{ new Date(entry.requested_at).toLocaleString(locale) }}</time></template></p>
                <p v-if="entry.reason">{{ entry.reason }}</p>
                <p v-if="entry.delivery !== 'none'">{{ t('glaud.delivery.' + entry.delivery) }}</p>
              </div>
              <div class="glaud-actions">
                <template v-if="entry.access === 'pending'">
                  <button class="btn btn-primary" :disabled="busy || used >= overview.capacity" @click="decide(entry, 'approve')">{{ t('glaud.approve') }}</button>
                  <button class="btn btn-secondary" :disabled="busy" @click="decide(entry, 'reject')">{{ t('glaud.reject') }}</button>
                </template>
                <template v-if="entry.access === 'approved'">
                  <button v-if="['failed', 'pending'].includes(entry.delivery)" class="btn btn-secondary" :disabled="busy" @click="decide(entry, 'retry-email')">
                    {{ t(entry.delivery === 'pending' ? 'glaud.sendEmail' : 'glaud.retryEmail') }}
                  </button>
                  <button class="btn btn-secondary" :disabled="busy" @click="confirmID = entry.user_id">{{ t('glaud.revoke') }}</button>
                </template>
              </div>
              <div v-if="confirmID === entry.user_id" class="glaud-confirm">
                <p>{{ t('glaud.confirmRevoke', {email: entry.email}) }}</p>
                <div class="glaud-actions">
                  <button class="btn btn-danger" :disabled="busy" @click="decide(entry, 'revoke')">{{ t('glaud.confirm') }}</button>
                  <button class="btn btn-secondary" :disabled="busy" @click="confirmID = null">{{ t('glaud.cancel') }}</button>
                </div>
              </div>
            </li>
          </ul>
        </section>
        <GlaudHealth v-if="overview.enabled" @denied="failed" />
      </template>
      <button v-else-if="error" class="btn btn-secondary" :disabled="busy" @click="refresh">{{ t('glaud.retry') }}</button>
      <p v-else role="status">{{ t('glaud.loading') }}</p>
      <p v-if="notice" role="status">{{ notice }}</p>
    </div>
  </AppLayout>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { glaudAPI, httpFailure, type AdminAction, type AdminEntry, type AdminOverview } from '@/api/glaud'
import AppLayout from '@/components/layout/AppLayout.vue'
import GlaudHealth from '@/components/glaud/GlaudHealth.vue'
import { useAuthStore } from '@/stores/auth'
import '@/components/glaud/glaud.css'

const { t, locale } = useI18n()
const auth = useAuthStore()
const overview = ref<AdminOverview>()
const locked = ref(false)
const needsAuthenticator = ref(false)
const busy = ref(false)
const password = ref('')
const code = ref('')
const capacity = ref(3)
const filters = ['pending', 'approved', 'rejected', 'revoked'] as const
const filter = ref<string>('current')
const entries = computed(() => (overview.value?.entries || []).filter(e => filter.value === 'current'
  ? e.access === 'pending' || e.access === 'approved'
  : filter.value === e.access))
const used = computed(() => (overview.value?.approved || 0) + (overview.value?.reserved || 0))
const error = ref('')
const notice = ref('')
const confirmID = ref<number | null>(null)
let version = 0
let timer: ReturnType<typeof setInterval>
let expiry: ReturnType<typeof setTimeout>
function lock() {
  clearTimeout(expiry)
  version++
  locked.value = true
  needsAuthenticator.value = false
  overview.value = undefined
  password.value = ''
  code.value = ''
  notice.value = ''
  confirmID.value = null
}
function failed(e: unknown) {
  const failure = httpFailure(e)
  if ([failure.reason, failure.code].includes('GLAUD_ADMIN_REQUIRED')) {
    lock()
    needsAuthenticator.value = true
    error.value = t('glaud.authenticatorRequired')
  } else if ([failure.reason, failure.code].includes('GLAUD_VERIFICATION_REQUIRED')) {
    lock()
    error.value = ''
  } else {
    if (failure.status === 401 || failure.status === 403) lock()
    error.value = failure.message || t('glaud.actionError')
  }
}
async function load(current: number) {
  const snapshot = await glaudAPI.overview()
  if (current !== version) return
  if (overview.value?.capacity !== snapshot.capacity) capacity.value = snapshot.capacity
  overview.value = snapshot
  locked.value = false
}
async function run(action?: () => Promise<void>) {
  if (busy.value) return
  const current = ++version
  busy.value = true
  error.value = ''
  notice.value = ''
  try {
    if (action) await action()
    if (current !== version) return
    await load(current)
    if (action && current === version) notice.value = t('glaud.saved')
  } catch (e) {
    if (current === version) {
      if (!action) overview.value = undefined
      failed(e)
      if (action && httpFailure(e).status === 409 && !locked.value) {
        try { await load(current) } catch (refreshError) { overview.value = undefined; failed(refreshError) }
      }
    }
  } finally { busy.value = false }
}
function refresh() { void run() }
function verify() {
  const secret = password.value
  const otp = code.value
  password.value = ''
  code.value = ''
  void run(async () => {
    const { expires_in } = await glaudAPI.verify(secret, otp)
    clearTimeout(expiry)
    expiry = setTimeout(lock, expires_in * 1000)
  })
}
function updateCapacity() { void run(() => glaudAPI.capacity(capacity.value)) }
function decide(entry: AdminEntry, action: AdminAction) {
  confirmID.value = null
  void run(() => glaudAPI.decide(entry.user_id, action, entry.revision))
}
function focused() { if (!locked.value && !document.hidden) refresh() }
watch(() => auth.user?.id, () => { lock(); if (auth.isAdmin) refresh() })
onMounted(() => {
  refresh()
  timer = setInterval(focused, 30000)
  window.addEventListener('focus', focused)
})
onBeforeUnmount(() => { lock(); clearInterval(timer); window.removeEventListener('focus', focused) })
</script>
