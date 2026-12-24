<template>
  <div v-if="siteKey" class="turnstile-wrapper relative">
    <div
      v-if="loading"
      role="status"
      class="turnstile-loading"
    >
      {{ t('auth.captchaLoading') }}
    </div>
    <div ref="containerRef" class="turnstile-container"></div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, onMounted, onUnmounted, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useColorMode } from '@vueuse/core'

interface TurnstileRenderOptions {
  sitekey: string
  callback: (token: string) => void
  'expired-callback'?: () => void
  'error-callback'?: () => void
  theme?: 'light' | 'dark' | 'auto'
  size?: 'normal' | 'compact' | 'flexible'
}

interface TurnstileAPI {
  render: (container: HTMLElement, options: TurnstileRenderOptions) => string
  reset: (widgetId?: string) => void
  remove: (widgetId?: string) => void
}

declare global {
  interface Window {
    turnstile?: TurnstileAPI
    onTurnstileLoad?: () => void
  }
}

const props = withDefaults(
  defineProps<{
    siteKey: string
    theme?: 'light' | 'dark' | 'auto'
    size?: 'normal' | 'compact' | 'flexible'
  }>(),
  {
    theme: 'auto',
    size: 'flexible'
  }
)

const emit = defineEmits<{
  (e: 'verify', token: string): void
  /** The proof is gone. `renewed`: the widget drew itself again (another theme), so nobody has to be told. */
  (e: 'expire', renewed?: boolean): void
  (e: 'error'): void
}>()

const { t } = useI18n()
const mode = useColorMode({ storageKey: 'theme', modes: { dark: 'dark', light: 'light' } })
const effectiveTheme = computed(() => props.theme === 'auto' ? (mode.value === 'dark' ? 'dark' : 'light') : props.theme)
const loading = ref(true)
const containerRef = ref<HTMLElement | null>(null)
const widgetId = ref<string | null>(null)
const scriptLoaded = ref(false)

const loadScript = (): Promise<void> => {
  return new Promise((resolve, reject) => {
    if (window.turnstile) {
      scriptLoaded.value = true
      resolve()
      return
    }

    // Check if script is already loading
    const existingScript = document.querySelector('script[src*="turnstile"]')
    if (existingScript) {
      window.onTurnstileLoad = () => {
        scriptLoaded.value = true
        resolve()
      }
      return
    }

    const script = document.createElement('script')
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?onload=onTurnstileLoad'
    script.async = true
    script.defer = true

    window.onTurnstileLoad = () => {
      scriptLoaded.value = true
      resolve()
    }

    script.onerror = () => {
      reject(new Error('Failed to load Turnstile script'))
    }

    document.head.appendChild(script)
  })
}

const renderWidget = () => {
  if (!window.turnstile || !containerRef.value || !props.siteKey) {
    return
  }

  // Remove existing widget if any
  if (widgetId.value) {
    try {
      window.turnstile.remove(widgetId.value)
    } catch {
      // Ignore errors when removing
    }
    widgetId.value = null
  }

  // Clear container
  containerRef.value.innerHTML = ''

  widgetId.value = window.turnstile.render(containerRef.value, {
    sitekey: props.siteKey,
    callback: (token: string) => {
      emit('verify', token)
    },
    'expired-callback': () => {
      emit('expire')
    },
    'error-callback': () => {
      emit('error')
    },
    theme: effectiveTheme.value,
    size: props.size
  })
}

const reset = () => {
  if (window.turnstile && widgetId.value) {
    window.turnstile.reset(widgetId.value)
  }
}

// Expose reset method to parent
defineExpose({ reset })

onMounted(async () => {
  if (!props.siteKey) {
    return
  }

  try {
    await loadScript()
    renderWidget()
  } catch (error) {
    console.error('Failed to initialize Turnstile:', error)
    emit('error')
  } finally {
    loading.value = false
  }
})

onUnmounted(() => {
  if (window.turnstile && widgetId.value) {
    try {
      window.turnstile.remove(widgetId.value)
    } catch {
      // Ignore errors when removing
    }
  }
})

// The vendor widget follows the portal theme without overriding its iframe styles.
watch(
  [() => props.siteKey, effectiveTheme],
  ([newKey]) => {
    if (newKey && scriptLoaded.value) {
      emit('expire', true)
      renderWidget()
    }
  }
)
</script>

<style scoped>
/* The vendor's box is 65px high and as wide as it is given room, from 300px: it stands in a band of its own, on the lines of
   the fields over it (AuthLayout.vue: 320px on the axis, a phone's whole room). */
.turnstile-wrapper { width: 100%; max-width: calc(320px + 2 * var(--ag-space-05)); margin-inline: auto; padding: var(--ag-space-05); }
@media (max-width: 479px) { .turnstile-wrapper { max-width: none; } }
@media (max-width: 359px) { .turnstile-wrapper { padding-inline: 0; } }
.turnstile-container { width: 100%; min-height: 65px; }
.turnstile-container :deep(iframe) { width: 100% !important; }
.turnstile-loading { position: absolute; inset: 0; display: grid; place-items: center; font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); }
</style>
