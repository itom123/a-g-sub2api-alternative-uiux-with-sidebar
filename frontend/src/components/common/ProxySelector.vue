<template>
  <div class="relative" ref="containerRef">
    <button
      ref="triggerRef"
      type="button"
      aria-haspopup="dialog"
      :aria-expanded="isOpen"
      :aria-controls="isOpen ? panelId : undefined"
      @click="toggle"
      :disabled="disabled"
      :class="[
        'select-trigger',
        isOpen && 'select-trigger-open',
        disabled && 'select-trigger-disabled'
      ]"
    >
      <span class="select-value">
        {{ selectedLabel }}
      </span>
      <span class="select-icon">
        <Icon
          name="chevronDown"
          size="md"
          :class="['transition-transform duration-200', isOpen && 'rotate-180']"
        />
      </span>
    </button>

    <FloatingMenu
      v-model:open="isOpen"
      :id="panelId"
      :anchor="containerRef"
      :width="Math.max(320, containerRef?.offsetWidth ?? 0)"
      :max-height="400"
      align="start"
      role="dialog"
      :label="t('admin.proxies.searchProxies')"
      class="select-dropdown"
    >
      <template #header>
        <div class="select-header">
          <div class="select-search">
            <Icon name="search" size="sm" class="text-gray-400" />
            <input
              v-model="searchQuery"
              :aria-label="t('admin.proxies.searchProxies')"
              type="text"
              :placeholder="t('admin.proxies.searchProxies')"
              class="select-search-input"
              @click.stop
            />
          </div>
          <button
            v-if="proxies.length > 0"
            type="button"
            @click.stop="handleBatchTest"
            :disabled="batchTesting"
            class="batch-test-btn"
            :title="t('admin.proxies.batchTest')"
          >
            <Icon v-if="batchTesting" name="loading" size="sm" class="animate-spin" aria-hidden="true" />
            <Icon v-else name="play" size="sm" />
          </button>
        </div>
      </template>
      <div class="select-options">
        <!-- No Proxy option -->
        <button
          type="button"
          :aria-current="modelValue === null ? 'true' : undefined"
          @click="selectOption(null)"
          :class="['select-option', modelValue === null && 'select-option-selected']"
        >
          <span class="select-option-label">{{ t('admin.accounts.noProxy') }}</span>
          <Icon v-if="modelValue === null" name="check" size="sm" class="text-primary-500" />
        </button>

        <!-- Proxy options -->
        <div
          v-for="proxy in filteredProxies"
          :key="proxy.id"
          :class="['select-option', modelValue === proxy.id && 'select-option-selected']"
        >
          <button
            type="button"
            class="proxy-choice min-w-0 flex-1 text-left"
            :aria-current="modelValue === proxy.id ? 'true' : undefined"
            @click="selectOption(proxy.id)"
          >
            <span class="flex flex-wrap items-center gap-2">
              <span class="truncate font-medium">{{ proxy.name }}</span>
              <!-- A test's result: its mark and its words (a signal is never colour alone). -->
              <span v-if="testResults[proxy.id]" class="proxy-result" :data-state="testResults[proxy.id].success ? 'ok' : 'bad'">
                <Icon :name="testResults[proxy.id].success ? 'check' : 'x'" size="xs" aria-hidden="true" />
                <template v-if="testResults[proxy.id].success">
                  <span v-if="testResults[proxy.id].country">{{ testResults[proxy.id].country }}</span>
                  <span v-if="testResults[proxy.id].latency_ms">{{ testResults[proxy.id].latency_ms }}ms</span>
                </template>
                <span v-else>{{ t('admin.proxies.testFailed') }}</span>
              </span>
            </span>
            <span class="block break-all text-xs text-gray-500 dark:text-gray-400">
              {{ proxy.protocol }}://{{ proxy.host }}:{{ proxy.port }}
            </span>
          </button>

          <!-- Account count: accounts currently bound to this proxy -->
          <span
            v-if="proxy.account_count !== undefined"
            class="account-count-badge"
            :title="t('admin.proxies.selectorAccountCountTitle')"
            data-test="proxy-account-count"
          >
            {{ t('admin.proxies.selectorAccountCount', proxy.account_count) }}
          </span>

          <!-- Individual test button -->
          <button
            type="button"
            @click.stop="handleTestProxy(proxy)"
            :disabled="testingProxyIds.has(proxy.id)"
            class="test-btn"
            :title="t('admin.proxies.testConnection')"
            :aria-label="`${t('admin.proxies.testConnection')} · ${proxy.name}`"
          >
            <Icon v-if="testingProxyIds.has(proxy.id)" name="loading" size="sm" class="animate-spin" aria-hidden="true" />
            <Icon v-else name="play" size="xs" />
          </button>

          <Icon
            v-if="modelValue === proxy.id"
            name="check"
            size="sm"
            class="flex-shrink-0 text-primary-500"
          />
        </div>

        <!-- Empty state -->
        <div v-if="filteredProxies.length === 0 && searchQuery" class="select-empty">
          {{ t('common.noOptionsFound') }}
        </div>
      </div>
    </FloatingMenu>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, computed, useId, watch } from 'vue'
import FloatingMenu from './FloatingMenu.vue'
import { useI18n } from 'vue-i18n'
import { adminAPI } from '@/api/admin'
import Icon from '@/components/icons/Icon.vue'
import type { Proxy } from '@/types'

const { t } = useI18n()

interface ProxyTestResult {
  success: boolean
  message: string
  latency_ms?: number
  ip_address?: string
  city?: string
  region?: string
  country?: string
}

interface Props {
  modelValue: number | null
  proxies: Proxy[]
  disabled?: boolean
}

const props = withDefaults(defineProps<Props>(), {
  disabled: false
})

const emit = defineEmits<{
  'update:modelValue': [value: number | null]
}>()

const isOpen = ref(false)
const searchQuery = ref('')
const containerRef = ref<HTMLElement | null>(null)
const triggerRef = ref<HTMLButtonElement | null>(null)
const panelId = `proxy-${useId()}`
watch(isOpen, (open) => { if (!open) searchQuery.value = '' })

// Test state
const testResults = reactive<Record<number, ProxyTestResult>>({})
const testingProxyIds = reactive(new Set<number>())
const batchTesting = ref(false)

const selectedProxy = computed(() => {
  if (props.modelValue === null) return null
  return props.proxies.find((p) => p.id === props.modelValue) || null
})

const selectedLabel = computed(() => {
  if (!selectedProxy.value) {
    return t('admin.accounts.noProxy')
  }
  const proxy = selectedProxy.value
  return `${proxy.name} (${proxy.protocol}://${proxy.host}:${proxy.port})`
})

const filteredProxies = computed(() => {
  const query = searchQuery.value.trim().toLowerCase()
  if (!query) {
    return props.proxies
  }
  return props.proxies.filter((proxy) => {
    const name = proxy.name.toLowerCase()
    const host = proxy.host.toLowerCase()
    return name.includes(query) || host.includes(query)
  })
})

const toggle = () => {
  if (props.disabled) return
  isOpen.value = !isOpen.value
}

watch(() => props.disabled, (disabled) => {
  if (disabled) {
    isOpen.value = false
    searchQuery.value = ''
  }
})

const selectOption = (value: number | null) => {
  emit('update:modelValue', value)
  isOpen.value = false
  triggerRef.value?.focus({ preventScroll: true })
  searchQuery.value = ''
}

const handleTestProxy = async (proxy: Proxy) => {
  if (testingProxyIds.has(proxy.id)) return

  testingProxyIds.add(proxy.id)
  try {
    const result = await adminAPI.proxies.testProxy(proxy.id)
    testResults[proxy.id] = result
  } catch (error: any) {
    testResults[proxy.id] = {
      success: false,
      message: error.response?.data?.detail || 'Test failed'
    }
  } finally {
    testingProxyIds.delete(proxy.id)
  }
}

const handleBatchTest = async () => {
  if (batchTesting.value || props.proxies.length === 0) return

  batchTesting.value = true

  // Test all proxies in parallel
  const testPromises = props.proxies.map(handleTestProxy)

  await Promise.all(testPromises)
  batchTesting.value = false
}

</script>

<style scoped>
.select-trigger {
  @apply flex w-full items-center justify-between gap-2;
  @apply rounded-xl px-4 py-2.5 text-sm;
  @apply bg-white dark:bg-dark-800;
  @apply border border-gray-200 dark:border-dark-600;
  @apply text-gray-900 dark:text-gray-100;
  @apply transition-all duration-200;
  @apply focus:border-primary-500 focus:outline-none focus:ring-2 focus:ring-primary-500/30;
  @apply hover:border-gray-300 dark:hover:border-dark-500;
  @apply cursor-pointer;
}

.select-trigger-open {
  @apply border-primary-500 ring-2 ring-primary-500/30;
}

.select-trigger-disabled {
  @apply cursor-not-allowed bg-gray-100 opacity-60 dark:bg-dark-900;
}

.select-value {
  @apply flex-1 truncate text-left;
}

.select-icon {
  @apply flex-shrink-0 text-gray-400 dark:text-dark-400;
}

/* The list is ag-overlays.css §2 and §10; here only what this selector adds: its search row and its two test marks. */
.select-dropdown { min-width: 0; }
.select-header { @apply flex items-center; }
.select-search { @apply flex min-w-0 flex-1 items-center; }
.select-search-input { @apply min-w-0 flex-1 bg-transparent text-sm focus:outline-none; }
.select-option { @apply relative flex w-full min-w-0 cursor-pointer items-center justify-between text-sm; }
.select-option-label { @apply truncate; }
.proxy-result { display: inline-flex; flex: none; align-items: center; gap: var(--ag-space-02); font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); }
.account-count-badge { @apply inline-flex flex-shrink-0 items-center whitespace-nowrap text-xs tabular-nums; }
.test-btn, .batch-test-btn { display: grid; flex: none; place-items: center; width: var(--ag-space-08); height: var(--ag-space-08); }
.test-btn:disabled, .batch-test-btn:disabled { cursor: progress; }
/* The selection target spans the row. The independent test button sits above it. */
.proxy-choice::after { content: ''; position: absolute; inset: 0; }
.test-btn { position: relative; z-index: 1; }
.test-btn:hover:not(:disabled), .batch-test-btn:hover:not(:disabled) { background: var(--ag-hover); }
.test-btn:focus-visible, .batch-test-btn:focus-visible { outline: var(--ag-focus) solid var(--ag-ink); outline-offset: -2px; }
</style>
