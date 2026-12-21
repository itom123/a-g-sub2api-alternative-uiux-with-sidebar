import { computed, ref, watch } from 'vue'
import { defineStore } from 'pinia'
import { useAuthStore } from './auth'
import { useAppStore } from './app'
import { getModelPlaza, type ModelPlazaResponse } from '@/api/modelPlaza'
import { getAvailable, type UserAvailableChannel } from '@/api/channels'
import { getAvailable as getBindableGroups, getUserGroupRates } from '@/api/groups'
import { groupDisplayName } from '@/utils/groupDisplayName'
import type { Group } from '@/types'
import { loadCurrencyRate } from '@/utils/currency'

/** Permission-scoped price discovery. Monitoring is intentionally not part of this store. */
export const usePricingCatalogStore = defineStore('pricing-catalog', () => {
  const auth = useAuthStore()
  const app = useAppStore()
  const catalog = ref<ModelPlazaResponse | null>(null)
  const configuredChannels = ref<UserAvailableChannel[]>([])
  const bindableGroups = ref<Group[]>([])
  const channels = computed<UserAvailableChannel[]>(() => {
    const allowed = new Set(bindableGroups.value.map(group => group.id))
    const catalogGroups = new Map((catalog.value?.groups || []).map(group => [group.id, group]))
    const represented = new Set<number>()
    const declared = configuredChannels.value.flatMap(channel => {
      const platforms = channel.platforms.flatMap(section => {
        const groups = section.groups.filter(group => allowed.has(group.id))
        if (!groups.length) return []
        groups.forEach(group => represented.add(group.id))
        const scoped = groups.flatMap(group => catalogGroups.get(group.id)?.models || [])
        const scopedModels = new Set(scoped.map(model => `${model.platform}:${model.name}`))
        return [{ ...section, groups, supported_models: section.supported_models.filter(model => scopedModels.has(`${model.platform || section.platform}:${model.name}`)) }]
      })
      return platforms.length ? [{ ...channel, platforms }] : []
    })
    const inherited = bindableGroups.value.flatMap(allowedGroup => {
      const group = catalogGroups.get(allowedGroup.id)
      if (represented.has(allowedGroup.id) || !group) return []
      return [{
        name: groupDisplayName(group.name, group.platform),
        description: group.description,
        platforms: [{
          platform: group.platform,
          groups: [{ id: group.id, name: group.name, platform: group.platform, subscription_type: group.subscription_type, rate_multiplier: group.rate_multiplier, is_exclusive: group.is_exclusive, peak_rate_enabled: group.peak_rate_enabled, peak_start: group.peak_start, peak_end: group.peak_end, peak_rate_multiplier: group.peak_rate_multiplier }],
          supported_models: group.models.filter(model => model.name !== '__other__').map(model => ({ name: model.name, platform: model.platform, pricing: model.pricing, pricing_hidden: model.pricing_hidden }))
        }]
      }]
    })
    return [...declared, ...inherited]
  })
  const rates = ref<Record<number, number>>({})
  const loading = ref(false)
  const catalogError = ref(false)
  const channelsError = ref(false)
  const catalogUpdatedAt = ref('')
  const channelsUpdatedAt = ref('')
  const updatedAt = computed(() => catalogUpdatedAt.value || channelsUpdatedAt.value)
  let clients = 0
  let generation = 0
  let request: AbortController | null = null
  let timer: ReturnType<typeof setTimeout> | null = null

  function reset() {
    generation++
    request?.abort()
    request = null
    loading.value = false
    catalog.value = null
    configuredChannels.value = []
    bindableGroups.value = []
    rates.value = {}
    catalogUpdatedAt.value = channelsUpdatedAt.value = ''
    catalogError.value = channelsError.value = false
  }
  function schedule() {
    if (timer) clearTimeout(timer)
    timer = null
    if (clients && !document.hidden) timer = setTimeout(() => void refresh(), 60_000)
  }
  async function refresh(force = false) {
    if (loading.value && !force) return
    request?.abort()
    const controller = new AbortController()
    request = controller
    const id = ++generation
    const signal = controller.signal
    loading.value = true
    const tasks: Promise<unknown>[] = [loadCurrencyRate()]
    const add = <T>(promise: Promise<T>, commit: (data: T) => void, fail: () => void) => {
      tasks.push(promise.then(data => { if (id === generation) commit(data) }).catch(error => {
        if (id !== generation || signal.aborted) return
        if ([401, 403].includes(error?.response?.status ?? error?.status)) {
          reset()
          catalogError.value = channelsError.value = true
          return
        }
        fail()
      }))
    }
    const settings = app.cachedPublicSettings
    if (settings?.model_plaza_enabled && (auth.isAuthenticated || !settings.model_plaza_require_auth)) {
      add(getModelPlaza({ signal }), data => {
        catalog.value = data
        catalogError.value = false
        catalogUpdatedAt.value = new Date().toISOString()
      }, () => { catalogError.value = true })
    } else catalog.value = null
    if (auth.isAuthenticated && settings?.available_channels_enabled) {
      add(Promise.all([getAvailable({ signal }), getUserGroupRates({ signal }), getBindableGroups({ signal })]), ([list, overrides, available]) => {
        configuredChannels.value = list
        bindableGroups.value = available
        rates.value = overrides
        channelsError.value = false
        channelsUpdatedAt.value = new Date().toISOString()
      }, () => { channelsError.value = true })
    } else { configuredChannels.value = []; bindableGroups.value = []; rates.value = {} }
    await Promise.allSettled(tasks)
    if (id === generation) { loading.value = false; schedule() }
  }
  function visibility() {
    if (document.hidden) {
      if (timer) clearTimeout(timer)
      timer = null
      generation++
      request?.abort()
      loading.value = false
    } else void refresh(true)
  }
  function retain() {
    if (++clients === 1) {
      document.addEventListener('visibilitychange', visibility)
      void refresh(true)
    }
  }
  function release() {
    if (clients > 0 && --clients === 0) {
      document.removeEventListener('visibilitychange', visibility)
      if (timer) clearTimeout(timer)
      timer = null
      generation++
      request?.abort()
      loading.value = false
    }
  }
  watch(() => auth.token, () => { reset(); if (clients) void refresh(true) }, { flush: 'sync' })
  watch(() => [app.cachedPublicSettings?.model_plaza_enabled, app.cachedPublicSettings?.model_plaza_require_auth, app.cachedPublicSettings?.available_channels_enabled], () => {
    if (clients) void refresh(true)
  })
  return { catalog, channels, rates, loading, catalogError, channelsError, catalogUpdatedAt, channelsUpdatedAt, updatedAt, refresh, retain, release, reset }
})
