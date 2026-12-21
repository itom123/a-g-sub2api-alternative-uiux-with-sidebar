<script setup lang="ts">
import Icon from '@/components/icons/Icon.vue'
import { computed, onBeforeUnmount, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useClipboard } from '@/composables/useClipboard'
import type { CustomEndpoint } from '@/types'

const props = defineProps<{
  apiBaseUrl: string
  customEndpoints: CustomEndpoint[]
}>()

const { t } = useI18n()
const { copyToClipboard } = useClipboard()
const copiedEndpoint = ref<string | null>(null)
const expanded = ref(false)

let copiedResetTimer: number | undefined

const allEndpoints = computed(() => {
  const items: Array<{ name: string; endpoint: string; description: string; isDefault: boolean }> = []
  if (props.apiBaseUrl) {
    items.push({
      name: t('keys.endpoints.default'),
      endpoint: props.apiBaseUrl,
      description: '',
      isDefault: true,
    })
  }
  for (const ep of props.customEndpoints) {
    items.push({ ...ep, isDefault: false })
  }
  return items
})

async function copy(url: string) {
  const success = await copyToClipboard(url, t('keys.endpoints.copied'))
  if (!success) return

  copiedEndpoint.value = url
  if (copiedResetTimer !== undefined) {
    window.clearTimeout(copiedResetTimer)
  }
  copiedResetTimer = window.setTimeout(() => {
    if (copiedEndpoint.value === url) {
      copiedEndpoint.value = null
    }
  }, 1800)
}

function tooltipHint(endpoint: string): string {
  return copiedEndpoint.value === endpoint
    ? t('keys.endpoints.copiedHint')
    : t('keys.endpoints.clickToCopy')
}

/** The address as read on the page: the host and any path, without the scheme every route shares. */
function displayAddress(endpoint: string): string {
  return endpoint.replace(/^https?:\/\//i, '').replace(/\/$/, '')
}

function speedTestUrl(endpoint: string): string {
  return `https://www.tcptest.cn/http/${encodeURIComponent(endpoint)}`
}

onBeforeUnmount(() => {
  if (copiedResetTimer !== undefined) {
    window.clearTimeout(copiedResetTimer)
  }
})
</script>

<template>
  <!-- One section with one heading (owner, 7 December 2026: the default address used the section title as its name,
       added a badge and wrapped onto three lines beside shorter routes). Every route is a row of the same shape: name,
       address (host only, so it fits one line; Copy copies the full address), copy, speed test. On phones the other
       routes fold behind a count until asked for. -->
  <section v-if="allEndpoints.length > 0" class="ag-endpoints" :data-expanded="expanded ? 'true' : undefined" :aria-label="t('keys.endpoints.title')">
    <header class="ag-endpoints-head">
      <h2 class="ag-endpoints-title">{{ t('keys.endpoints.title') }}</h2>
      <button
        v-if="allEndpoints.length > 1"
        type="button"
        class="ag-endpoints-toggle"
        :aria-expanded="expanded"
        data-testid="endpoints-toggle"
        @click="expanded = !expanded"
      >
        {{ expanded ? t('keys.endpoints.fewer') : t('keys.endpoints.allRoutes', { count: allEndpoints.length }) }}
        <Icon :name="expanded ? 'chevronUp' : 'chevronDown'" size="compact" aria-hidden="true" />
      </button>
    </header>
    <ul class="ag-endpoint-list">
      <li
        v-for="(item, index) in allEndpoints"
        :key="index"
        class="ag-endpoint"
        :data-default="item.isDefault ? 'true' : undefined"
        :data-extra="index > 0 ? 'true' : undefined"
      >
        <span class="ag-endpoint-name">{{ item.name }}</span>
        <div class="group/endpoint ag-endpoint-address relative">
          <!-- Hidden (not just faded) until the endpoint is hovered or focused: a faded tooltip still lay over the next
               endpoint on phones and was read by screen readers. -->
          <div
            role="tooltip"
            class="pointer-events-none invisible absolute bottom-full left-0 z-20 mb-2 w-max max-w-[min(24rem,calc(100vw-2rem))] translate-y-1 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-left opacity-0 shadow-[0_14px_36px_-20px_rgba(15,23,42,0.35)] ring-1 ring-slate-200/80 transition-all duration-150 group-hover/endpoint:visible group-hover/endpoint:translate-y-0 group-hover/endpoint:opacity-100 group-focus-within/endpoint:visible group-focus-within/endpoint:translate-y-0 group-focus-within/endpoint:opacity-100 dark:border-slate-700 dark:bg-slate-900 dark:ring-slate-700/70"
          >
            <p v-if="item.description" class="max-w-[24rem] break-words text-xs leading-5 text-slate-600 dark:text-slate-200">
              {{ item.description }}
            </p>
            <p class="break-all text-[11px] leading-4 text-slate-500 dark:text-slate-300" :class="item.description ? 'mt-1.5' : ''">{{ item.endpoint }}</p>
            <p class="mt-1 flex items-center gap-1.5 text-[11px] leading-4 text-primary-600 dark:text-primary-300">
              <span class="h-1.5 w-1.5 rounded-full bg-primary-500 dark:bg-primary-300"></span>
              {{ tooltipHint(item.endpoint) }}
            </p>
          </div>
          <code
            class="ag-endpoint-url"
            role="button"
            tabindex="0"
            :aria-label="`${item.name} · ${item.endpoint}`"
            @click="copy(item.endpoint)"
            @keydown.enter.prevent="copy(item.endpoint)"
            @keydown.space.prevent="copy(item.endpoint)"
          >{{ displayAddress(item.endpoint) }}</code>
        </div>
        <button
          type="button"
          class="ag-endpoint-action"
          :data-copied="copiedEndpoint === item.endpoint ? 'true' : undefined"
          :aria-label="tooltipHint(item.endpoint)"
          @click="copy(item.endpoint)"
        >
          <Icon name="check" size="xs" v-if="copiedEndpoint === item.endpoint" :stroke-width="2.2" />
          <Icon name="copy" size="xs" v-else :stroke-width="2" />
        </button>
        <a
          :href="speedTestUrl(item.endpoint)"
          target="_blank"
          rel="noopener noreferrer"
          class="ag-endpoint-action"
          :title="t('keys.endpoints.speedTest')"
          :aria-label="`${t('keys.endpoints.speedTest')} · ${item.name}`"
        >
          <Icon name="bolt" size="xs" :stroke-width="2" />
        </a>
      </li>
    </ul>
  </section>
</template>
