<template>
  <!-- Members get the workspace. Everyone else gets one star of one size: where their request stands and what to do now. -->
  <div class="ag-set glaud-page" :lang="locale">
    <GlaudRecordings v-if="state?.enabled && state.access === 'approved'" :preferences="state.preferences" @denied="clearAccess">
      <GlaudPreferences :value="state.preferences" @saved="savePreferences" @denied="clearAccess" />
    </GlaudRecordings>
    <section v-else class="ag-star glaud-access">
      <!-- The answer on its way: pale lines where its title and its sentence will stand. -->
      <div v-if="!state && !error" class="glaud-waiting" role="status">
        <span class="sr-only">{{ t('glaud.loading') }}</span>
        <span class="ag-waiting" aria-hidden="true" style="--ag-wait: 32%"></span>
        <span class="ag-waiting" aria-hidden="true" style="--ag-wait: 64%"></span>
      </div>
      <template v-else-if="!state">
        <p role="alert">{{ error }}</p>
        <button type="button" class="btn btn-primary" data-span="quarter" @click="refresh">{{ t('glaud.retry') }}</button>
      </template>
      <p v-else-if="!state.enabled" role="status">{{ t('glaud.unavailable') }}</p>
      <template v-else>
        <h2>{{ t('glaud.requestTitle') }}</h2>
        <p v-if="state.access !== 'none'" role="status">{{ t('glaud.' + state.access) }}</p>
        <template v-if="canApply.includes(state.access)">
          <p class="glaud-invited">{{ t('glaud.invited') }}</p>
          <form data-span="half" @submit.prevent="submit">
            <div>
              <label for="glaud-reason" class="input-label">{{ t('glaud.reason') }}</label>
              <textarea id="glaud-reason" v-model="reason" class="input" maxlength="500" rows="3" />
              <p v-if="error" class="input-error-text" role="alert">{{ error }}</p>
            </div>
            <button class="btn btn-primary" :disabled="busy">{{ t('glaud.sendRequest') }}</button>
          </form>
        </template>
        <template v-else>
          <p v-if="error" role="alert">{{ error }}</p>
          <RefreshButton size="md" :disabled="busy" :label="t('glaud.refresh')" @refresh="refresh" />
        </template>
      </template>
    </section>
  </div>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { glaudAPI, httpFailure, type GlaudState, type Preferences } from '@/api/glaud'
import en from '@/i18n/locales/en/glaud'
import zh from '@/i18n/locales/zh/glaud'
import GlaudRecordings from './GlaudRecordings.vue'
import GlaudPreferences from './GlaudPreferences.vue'
import RefreshButton from '@/components/common/RefreshButton.vue'
import './glaud.css'

const { locale: portalLocale } = useI18n({useScope: 'global'})
const { t, locale } = useI18n({useScope: 'local', inheritLocale: false, messages: { en: {glaud: en}, zh: {glaud: zh} }})
const canApply = ['none', 'expired', 'revoked', 'rejected']
const state = ref<GlaudState>()
const reason = ref('')
const busy = ref(false)
const error = ref('')
const scope = new AbortController()
let generation = 0
let timer: ReturnType<typeof setInterval>
watch([() => state.value?.preferences?.language, portalLocale], ([preferred, portal]) => {
  locale.value = preferred === 'en' || preferred === 'zh' ? preferred : portal === 'en' ? 'en' : 'zh'
}, { immediate: true })

async function refresh() {
  if (busy.value || scope.signal.aborted) return
  const current = ++generation
  try {
    const next = await glaudAPI.state(scope.signal)
    if (current === generation) { state.value = next; error.value = '' }
  } catch {
    if (!scope.signal.aborted && current === generation) {
      state.value = undefined
      error.value = t('glaud.loadError')
    }
  }
}
function clearAccess() {
  state.value = undefined
  void refresh()
}
async function submit() {
  if (busy.value) return
  generation++
  busy.value = true
  error.value = ''
  try { state.value = await glaudAPI.request(reason.value.trim()); reason.value = '' }
  catch (e) { error.value = httpFailure(e).message || t('glaud.actionError') }
  finally { busy.value = false }
}
function savePreferences(preferences: Preferences) {
  generation++
  if (state.value) state.value.preferences = preferences
}
onMounted(() => {
  void refresh()
  timer = setInterval(() => { if (!document.hidden) void refresh() }, 30000)
  window.addEventListener('focus', refresh)
})
onBeforeUnmount(() => {
  generation++
  scope.abort()
  clearInterval(timer)
  window.removeEventListener('focus', refresh)
})
</script>
