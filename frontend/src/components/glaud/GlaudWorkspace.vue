<template>
  <div class="ag-page glaud-page" :lang="locale">
    <header class="glaud-heading">
      <h1>{{ t('glaud.title') }}</h1>
      <p>{{ t('glaud.intro') }}</p>
    </header>
    <div v-if="!state && !error" role="status">{{ t('glaud.loading') }}</div>
    <p v-if="error" role="alert">{{ error }}</p>
    <button v-if="!state && error" class="btn btn-secondary" @click="refresh">{{ t('glaud.retry') }}</button>
    <p v-if="state && !state.enabled">{{ t('glaud.unavailable') }}</p>
    <template v-else-if="state?.access === 'approved'">
      <GlaudRecordings :preferences="state.preferences" @denied="clearAccess" />
      <GlaudPreferences :value="state.preferences" @saved="savePreferences" @denied="clearAccess" />
    </template>
    <section v-else-if="state?.enabled" class="glaud-block glaud-narrow">
      <h2>{{ t('glaud.requestTitle') }}</h2>
      <p v-if="state.access !== 'none'" role="status">{{ t('glaud.' + state.access) }}</p>
      <form v-if="['none', 'expired', 'revoked', 'rejected'].includes(state.access)" class="glaud-form" @submit.prevent="submit">
        <p>{{ t('glaud.invited') }}</p>
        <label>{{ t('glaud.reason') }}<textarea v-model="reason" maxlength="500" rows="3" /></label>
        <button class="btn btn-primary" :disabled="busy">{{ t('glaud.sendRequest') }}</button>
      </form>
      <button v-else class="btn btn-secondary" :disabled="busy" @click="refresh">{{ t('glaud.refresh') }}</button>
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
import './glaud.css'

const { locale: portalLocale } = useI18n({useScope: 'global'})
const { t, locale } = useI18n({useScope: 'local', inheritLocale: false, messages: { en: {glaud: en}, zh: {glaud: zh} }})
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
