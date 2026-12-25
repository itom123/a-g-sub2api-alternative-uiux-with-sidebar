<template>
  <Teleport :to="floatingLayer()">
    <div v-if="paletteOpen" class="ag-palette-scrim" data-testid="command-palette" @mousedown.self="close">
      <div
        ref="panelRef"
        class="ag-palette"
        role="dialog"
        aria-modal="true"
        :aria-label="t('nav.palette.title')"
        @keydown="onPanelKeydown"
      >
        <div class="ag-palette-search">
          <Icon name="search" aria-hidden="true" />
          <input
            ref="inputRef"
            v-model="query"
            class="ag-palette-input"
            type="text"
            role="combobox"
            aria-autocomplete="list"
            :aria-expanded="results.length > 0"
            aria-controls="ag-palette-list"
            :aria-activedescendant="activeId"
            :placeholder="t('nav.palette.placeholder')"
            :aria-label="t('nav.palette.placeholder')"
            autocomplete="off"
            spellcheck="false"
          />
          <kbd class="ag-kbd">Esc</kbd>
          <button type="button" class="ag-palette-close" tabindex="-1" :aria-label="t('common.close')" @click="close">
            <Icon name="x" aria-hidden="true" />
          </button>
        </div>
        <div id="ag-palette-list" class="ag-palette-list" role="listbox" :aria-label="t('nav.palette.title')">
          <template v-for="group in grouped" :key="group.key">
            <div class="ag-palette-group" :data-zone="group.zone" role="presentation">
              <span class="ag-zone-mark" aria-hidden="true"></span>{{ group.label }}
            </div>
            <div
              v-for="entry in group.entries"
              :id="optionId(entry.index)"
              :key="entry.index"
              class="ag-palette-item"
              :data-zone="group.zone"
              role="option"
              :aria-selected="entry.index === activeIndex"
              @mousemove="activeIndex = entry.index"
              @click="go(entry.index)"
            >
              <component :is="entry.icon" v-if="entry.icon" aria-hidden="true" />
              <span>{{ entry.label }}</span>
            </div>
          </template>
          <p v-if="!results.length" class="ag-palette-empty">{{ t('nav.palette.empty') }}</p>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { floatingLayer } from '@/utils/floatingLayer'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'
import { useModalScrollLock } from '@/composables/useModalScrollLock'
import { SECTIONS, type ZoneId } from '@/navigation/zones'
import { closePalette, openPalette, paletteEntries, paletteOpen, type PaletteEntry } from '@/navigation/palette'

const { t } = useI18n()
const router = useRouter()
const query = ref('')
const activeIndex = ref(0)
const inputRef = ref<HTMLInputElement | null>(null)
const panelRef = ref<HTMLElement | null>(null)
let returnFocus: HTMLElement | null = null

function sectionLabel(entry: PaletteEntry): string {
  const key = SECTIONS[entry.section]?.labelKey
  if (key) return t(key)
  return entry.view === 'admin' ? t('nav.console.admin') : t('nav.palette.home')
}

function viewLabel(entry: PaletteEntry): string {
  if (entry.view === 'admin') return t('nav.console.admin')
  if (entry.view === 'account') return t('nav.console.account')
  return ''
}

const normalized = (value: string) => value.toLocaleLowerCase().replace(/\s+/g, '')

// Unique destinations; admins see console pages first, then their own account.
const results = computed(() => {
  const needle = normalized(query.value)
  const seen = new Set<string>()
  const list: Array<PaletteEntry & { index: number; group: string }> = []
  for (const entry of paletteEntries.value) {
    const id = `${entry.view}:${entry.path}`
    if (seen.has(id)) continue
    seen.add(id)
    const section = sectionLabel(entry)
    const haystack = normalized(`${entry.label} ${section} ${viewLabel(entry)} ${entry.path}`)
    if (needle && !haystack.includes(needle)) continue
    list.push({ ...entry, index: list.length, group: `${viewLabel(entry)}${viewLabel(entry) ? ' · ' : ''}${section}` })
  }
  return list
})

const grouped = computed(() => {
  const groups: Array<{ key: string; label: string; zone: ZoneId; entries: typeof results.value }> = []
  for (const entry of results.value) {
    const last = groups[groups.length - 1]
    if (last && last.key === `${entry.view}:${entry.section}`) last.entries.push(entry)
    else groups.push({ key: `${entry.view}:${entry.section}`, label: entry.group, zone: SECTIONS[entry.section]?.zone ?? 'core', entries: [entry] })
  }
  return groups
})

const optionId = (index: number) => `ag-palette-option-${index}`
const activeId = computed(() => (results.value.length ? optionId(activeIndex.value) : undefined))

watch(query, () => { activeIndex.value = 0 })
watch(results, (list) => { if (activeIndex.value >= list.length) activeIndex.value = Math.max(0, list.length - 1) })

watch(paletteOpen, async (open) => {
  if (open) {
    returnFocus = document.activeElement as HTMLElement | null
    query.value = ''
    activeIndex.value = 0
    await nextTick()
    inputRef.value?.focus()
  } else {
    returnFocus?.focus?.()
    returnFocus = null
  }
})

function close() {
  closePalette()
}

async function go(index: number) {
  const entry = results.value[index]
  if (!entry) return
  closePalette()
  await router.push(entry.query ? { path: entry.path, query: entry.query } : entry.path)
}

function scrollActiveIntoView() {
  void nextTick(() => {
    const option = document.getElementById(optionId(activeIndex.value))
    if (option && typeof option.scrollIntoView === 'function') option.scrollIntoView({ block: 'nearest' })
  })
}

function onPanelKeydown(event: KeyboardEvent) {
  if (event.defaultPrevented || event.isComposing || event.keyCode === 229) return
  const count = results.value.length
  if (event.key === 'Escape') {
    event.preventDefault()
    close()
  } else if (event.key === 'ArrowDown' && count) {
    event.preventDefault()
    activeIndex.value = (activeIndex.value + 1) % count
    scrollActiveIntoView()
  } else if (event.key === 'ArrowUp' && count) {
    event.preventDefault()
    activeIndex.value = (activeIndex.value - 1 + count) % count
    scrollActiveIntoView()
  } else if (event.key === 'Home' && count && event.ctrlKey) {
    event.preventDefault()
    activeIndex.value = 0
    scrollActiveIntoView()
  } else if (event.key === 'End' && count && event.ctrlKey) {
    event.preventDefault()
    activeIndex.value = count - 1
    scrollActiveIntoView()
  } else if (event.key === 'Enter') {
    event.preventDefault()
    void go(activeIndex.value)
  } else if (event.key === 'Tab') {
    // Focus stays on the search field; the list is driven by the arrow keys.
    event.preventDefault()
    inputRef.value?.focus()
  }
}

// Ctrl/⌘ K opens the palette from anywhere, unless another dialog already owns the keyboard.
function onGlobalKeydown(event: KeyboardEvent) {
  if (event.defaultPrevented || event.isComposing || event.keyCode === 229) return
  if (event.key.toLowerCase() !== 'k' || !(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return
  if (!paletteOpen.value && document.querySelector('[aria-modal="true"]')) return
  event.preventDefault()
  if (paletteOpen.value) closePalette()
  else openPalette()
}

onMounted(() => document.addEventListener('keydown', onGlobalKeydown))
onBeforeUnmount(() => {
  document.removeEventListener('keydown', onGlobalKeydown)
  closePalette()
})
useModalScrollLock(paletteOpen)
</script>
