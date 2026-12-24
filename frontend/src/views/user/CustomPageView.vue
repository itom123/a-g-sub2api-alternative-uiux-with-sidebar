<template>
  <AppLayout>
    <div class="ag-set" :class="{ 'custom-page-layout': menuItem && !loading && !markdownError && (isMarkdownMode || isValidUrl) }">
      <PageLoading v-if="loading" />
      <p v-else-if="!menuItem" class="ag-room-state" role="status">{{ t('customPage.notFoundDesc') }}</p>
      <p v-else-if="markdownError" class="ag-room-state" role="alert">{{ t(markdownError) }}</p>

      <!-- A guide: its contents in the left quarter, the text on the axis, open space as wide as the contents at the right. -->
      <div v-else-if="isMarkdownMode" class="custom-guide" @keydown.esc="closeContents">
        <div v-if="tocItems.length" class="toc-room">
          <aside v-show="tocVisible" :id="tocId" class="toc-sidebar" :aria-label="t('customPage.tableOfContents')">
            <div class="toc-header">
              <span>{{ t('customPage.tableOfContents') }}</span>
              <button ref="tocClose" type="button" :aria-label="t('common.close')" class="toc-close-btn" @click="closeContents"><Icon name="x" size="md" /></button>
            </div>
            <nav class="toc-nav" :aria-label="t('customPage.tableOfContents')">
              <a
                v-for="item in tocItems"
                :key="item.id"
                :href="'#' + item.id"
                :aria-current="activeHeadingId === item.id ? 'location' : undefined"
                class="toc-item"
                :class="`toc-level-${item.level}`"
                @click.prevent="scrollToHeading(item.id)"
              >{{ item.text }}</a>
            </nav>
          </aside>
          <button v-if="!tocVisible" ref="tocToggle" type="button" :aria-controls="tocId" :aria-expanded="tocVisible" class="toc-toggle-btn" @click="openContents">
            {{ t('customPage.tableOfContents') }}<Icon name="chevronRight" size="sm" aria-hidden="true" />
          </button>
        </div>
        <div v-else class="toc-twin" aria-hidden="true"></div>
        <div ref="markdownContainer" class="markdown-page-content" v-html="renderedHtml" @scroll="onContentScroll"></div>
        <div class="toc-twin" aria-hidden="true"></div>
      </div>

      <p v-else-if="!isValidUrl" class="ag-room-state" role="status">{{ t('customPage.notConfiguredDesc') }}</p>

      <!-- Someone else's page fills the frame; the way out of it can be dragged off whatever it covers. -->
      <div v-else ref="embedShell" class="custom-embed-shell">
        <a
          v-if="!menuItem?.hide_open_button"
          ref="openButton"
          :href="embeddedUrl"
          target="_blank"
          rel="noopener noreferrer"
          class="btn btn-secondary custom-open-fab"
          :style="openButtonPosition ? { left: `${openButtonPosition.x}px`, top: `${openButtonPosition.y}px`, right: 'auto' } : undefined"
          @pointerdown="startButtonDrag"
          @pointermove="moveButtonDrag"
          @pointerup="endButtonDrag"
          @pointercancel="endButtonDrag"
          @lostpointercapture="endButtonDrag"
          @dragstart.prevent
          @click="handleOpenButtonClick"
        >
          <Icon name="externalLink" size="sm" />
          {{ t('customPage.openInNewTab') }}
        </a>
        <iframe :src="embeddedUrl" class="custom-embed-frame" allowfullscreen></iframe>
      </div>
    </div>
  </AppLayout>
</template>

<script setup lang="ts">
import PageLoading from '@/components/common/PageLoading.vue'
import { computed, nextTick, onMounted, onUnmounted, ref, useId, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useMediaQuery, useResizeObserver } from '@vueuse/core'
import { useI18n } from 'vue-i18n'
import { useAppStore } from '@/stores'
import { useAuthStore } from '@/stores/auth'
import { useAdminSettingsStore } from '@/stores/adminSettings'
import AppLayout from '@/components/layout/AppLayout.vue'
import Icon from '@/components/icons/Icon.vue'
import { buildApiUrl } from '@/api/client'
import { buildEmbeddedUrl, detectTheme } from '@/utils/embedded-url'
import { marked } from 'marked'
import DOMPurify from 'dompurify'

interface TocItem {
  id: string
  text: string
  level: number
}

const { t, locale } = useI18n()
const route = useRoute()
const appStore = useAppStore()
const authStore = useAuthStore()
const adminSettingsStore = useAdminSettingsStore()

const loading = ref(false)
const pageTheme = ref<'light' | 'dark'>('light')
const renderedHtml = ref('')
const markdownError = ref('')
const markdownContainer = ref<HTMLElement | null>(null)
const tocItems = ref<TocItem[]>([])
// Below this width the contents are a band above the text and wait closed; from it on they have the left quarter.
const wide = useMediaQuery('(min-width: 1024px)')
const tocVisible = ref(wide.value)
const tocId = useId()
const tocToggle = ref<HTMLButtonElement | null>(null)
const tocClose = ref<HTMLButtonElement | null>(null)
watch(wide, roomy => { tocVisible.value = roomy })
const activeHeadingId = ref('')
let themeObserver: MutationObserver | null = null
let markdownRequestVersion = 0

const embedShell = ref<HTMLElement | null>(null)
const openButton = ref<HTMLAnchorElement | null>(null)
const openButtonPosition = ref<{ x: number; y: number } | null>(null)
let buttonDrag: { pointerId: number; startX: number; startY: number; x: number; y: number } | null = null
let suppressButtonClick = false

function setOpenButtonPosition(x: number, y: number) {
  const shell = embedShell.value
  const button = openButton.value
  if (!shell || !button) return
  openButtonPosition.value = {
    x: Math.max(0, Math.min(x, shell.clientWidth - button.offsetWidth)),
    y: Math.max(0, Math.min(y, shell.clientHeight - button.offsetHeight)),
  }
}

function startButtonDrag(event: PointerEvent) {
  if (event.button !== 0 || !event.isPrimary || !openButton.value) return
  const button = openButton.value
  suppressButtonClick = false
  buttonDrag = {
    pointerId: event.pointerId, startX: event.clientX, startY: event.clientY,
    x: button.offsetLeft, y: button.offsetTop,
  }
  // Capture keeps receiving moves when the pointer crosses the embedded iframe.
  button.setPointerCapture(event.pointerId)
}

function moveButtonDrag(event: PointerEvent) {
  if (!buttonDrag || event.pointerId !== buttonDrag.pointerId) return
  const dx = event.clientX - buttonDrag.startX
  const dy = event.clientY - buttonDrag.startY
  if (!suppressButtonClick && Math.hypot(dx, dy) < 4) return
  suppressButtonClick = true
  setOpenButtonPosition(buttonDrag.x + dx, buttonDrag.y + dy)
  event.preventDefault()
}

function endButtonDrag(event: PointerEvent) {
  if (!buttonDrag || event.pointerId !== buttonDrag.pointerId) return
  buttonDrag = null
  if (openButton.value?.hasPointerCapture(event.pointerId)) {
    openButton.value.releasePointerCapture(event.pointerId)
  }
}

function handleOpenButtonClick(event: MouseEvent) {
  if (suppressButtonClick && event.detail !== 0) event.preventDefault()
  suppressButtonClick = false
}

useResizeObserver([embedShell, openButton], () => {
  if (openButtonPosition.value) {
    setOpenButtonPosition(openButtonPosition.value.x, openButtonPosition.value.y)
  }
})

const menuItemId = computed(() => route.params.id as string)

const menuItem = computed(() => {
  const id = menuItemId.value
  const publicItems = appStore.cachedPublicSettings?.custom_menu_items ?? []
  const found = publicItems.find((item) => item.id === id) ?? null
  if (found) return found
  if (authStore.isAdmin) {
    return adminSettingsStore.customMenuItems.find((item) => item.id === id) ?? null
  }
  return null
})

const markdownSlug = computed(() => {
  const item = menuItem.value
  if (!item) return ''
  if (item.page_slug) return item.page_slug
  if (item.url?.startsWith('md:')) return item.url.slice(3)
  return ''
})

const isMarkdownMode = computed(() => !!markdownSlug.value)

const embeddedUrl = computed(() => {
  if (!menuItem.value || isMarkdownMode.value) return ''
  return buildEmbeddedUrl(
    menuItem.value.url,
    authStore.user?.id,
    authStore.token,
    pageTheme.value,
    locale.value,
  )
})

const isValidUrl = computed(() => {
  if (isMarkdownMode.value) return false
  const url = embeddedUrl.value
  return url.startsWith('http://') || url.startsWith('https://')
})

function generateHeadingId(text: string, index: number): string {
  const base = text
    .toLowerCase()
    .replace(/[^\w一-鿿]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return base ? `${base}-${index}` : `heading-${index}`
}

function isRelativeMarkdownAsset(src: string): boolean {
  const trimmed = src.trim()
  if (!trimmed || /^[a-z][a-z0-9+.-]*:/i.test(trimmed) || trimmed.startsWith('//') || trimmed.startsWith('/')) {
    return false
  }
  const [pathPart] = trimmed.split(/([?#].*)/, 2)
  return pathPart
    .split('/')
    .filter((part) => part && part !== '.')
    .every((part) => part !== '..' && !part.includes('\\'))
}

function buildPageImageUrl(slug: string, src: string): string {
  const trimmed = src.trim()
  const [pathPart, suffix = ''] = trimmed.split(/([?#].*)/, 2)
  const encodedPath = pathPart
    .split('/')
    .filter((part) => part && part !== '.')
    .map((part) => encodeURIComponent(part))
    .join('/')
  return buildApiUrl(`/pages/${encodeURIComponent(slug)}/images/${encodedPath}${suffix}`)
}

async function fetchAndRenderMarkdown(slug: string, signal: AbortSignal) {
  const version = ++markdownRequestVersion
  loading.value = true
  renderedHtml.value = ''
  markdownError.value = ''
  tocItems.value = []
  activeHeadingId.value = ''
  try {
    const resp = await fetch(buildApiUrl(`/pages/${encodeURIComponent(slug)}`), {
      signal,
      headers: authStore.token ? { Authorization: `Bearer ${authStore.token}` } : {},
    })
    if (version !== markdownRequestVersion) return
    if (!resp.ok) {
      markdownError.value = resp.status === 404 ? 'common.pageNotFound' : 'customPage.loadFailed'
      return
    }
    let raw = await resp.text()
    if (version !== markdownRequestVersion) return

    raw = raw.replace(
      /!\[([^\]]*)\]\(([^)]+)\)/g,
      (match, alt, src) => isRelativeMarkdownAsset(src) ? `![${alt}](${buildPageImageUrl(slug, src)})` : match
    )

    const html = marked.parse(raw) as string
    renderedHtml.value = DOMPurify.sanitize(html, {
      ADD_TAGS: ['iframe'],
      ADD_ATTR: ['allowfullscreen', 'frameborder', 'src'],
    })
  } catch {
    if (version === markdownRequestVersion) {
      markdownError.value = 'customPage.loadFailed'
    }
  } finally {
    if (version === markdownRequestVersion) {
      loading.value = false
      await nextTick()
      if (version === markdownRequestVersion && markdownContainer.value) prepareContent(markdownContainer.value)
    }
  }
}

async function openContents() {
  tocVisible.value = true
  await nextTick()
  tocClose.value?.focus()
}

async function closeContents() {
  if (!tocVisible.value || !tocItems.value.length) return
  tocVisible.value = false
  await nextTick()
  tocToggle.value?.focus()
}

async function scrollToHeading(id: string) {
  if (!wide.value) tocVisible.value = false
  await nextTick()
  const container = markdownContainer.value
  if (!container) return
  const el = container.querySelector<HTMLElement>(`#${CSS.escape(id)}`)
  if (el) {
    el.focus({ preventScroll: true })
    const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    el.scrollIntoView({ behavior: reduceMotion ? 'instant' : 'smooth', block: 'start' })
    activeHeadingId.value = id
  }
}

let scrollRafId = 0
function onContentScroll() {
  if (scrollRafId) return
  scrollRafId = requestAnimationFrame(() => {
    scrollRafId = 0
    const container = markdownContainer.value
    if (!container || tocItems.value.length === 0) return

    const containerRect = container.getBoundingClientRect()
    let current = tocItems.value[0].id

    for (const item of tocItems.value) {
      const el = container.querySelector(`#${CSS.escape(item.id)}`) as HTMLElement | null
      if (el) {
        const elRect = el.getBoundingClientRect()
        if (elRect.top - containerRect.top <= 100) {
          current = item.id
        } else break
      }
    }
    activeHeadingId.value = current
  })
}

const copyTimers = new Map<HTMLButtonElement, number>()
function prepareContent(container: HTMLElement) {
  // Use the rendered text, including entities and inline formatting.
  const headings = container.querySelectorAll<HTMLElement>('h1,h2,h3,h4')
  tocItems.value = Array.from(headings).flatMap((heading, index) => {
    const text = heading.textContent?.trim()
    if (!text) return []
    // The header already says the page's name: a first heading that repeats it is not drawn again.
    if (index === 0 && heading === container.firstElementChild && text === menuItem.value?.label?.trim()) {
      heading.hidden = true
      return []
    }
    const id = generateHeadingId(text, index)
    heading.id = id
    heading.tabIndex = -1
    return [{ id, text, level: Number(heading.tagName[1]) }]
  })
  activeHeadingId.value = tocItems.value[0]?.id ?? ''
  // A picture in a line of words is a word; alone it is a block.
  container.querySelectorAll('img').forEach(img => { if (img.closest('p, li, td')?.textContent?.trim()) img.dataset.inline = '' })
  // A table wider than the column scrolls inside its own frame instead of breaking its words letter by letter.
  container.querySelectorAll('table').forEach((table) => {
    const box = document.createElement('div')
    box.className = 'markdown-table'
    table.replaceWith(box)
    box.append(table)
    if (box.scrollWidth > box.clientWidth) box.tabIndex = 0
  })
  container.querySelectorAll('pre').forEach((pre) => {
    const row = document.createElement('div')
    row.className = 'markdown-code-row'
    const btn = document.createElement('button')
    btn.type = 'button'
    btn.className = 'btn btn-secondary copy-btn'
    btn.setAttribute('aria-live', 'polite')
    btn.textContent = t('customPage.copyCode')
    btn.addEventListener('click', async () => {
      const code = pre.querySelector('code')?.textContent ?? pre.textContent ?? ''
      try {
        await navigator.clipboard.writeText(code)
        btn.textContent = t('customPage.copiedCode')
      } catch {
        btn.textContent = t('customPage.copyCodeFailed')
      }
      if (!btn.isConnected) return
      window.clearTimeout(copyTimers.get(btn))
      copyTimers.set(btn, window.setTimeout(() => {
        btn.textContent = t('customPage.copyCode')
        copyTimers.delete(btn)
      }, 2000))
    })
    pre.replaceWith(row)
    row.append(pre, btn)
  })
}

watch(() => locale.value, () => {
  markdownContainer.value?.querySelectorAll('.markdown-code-row > .copy-btn').forEach(btn => {
    btn.textContent = t('customPage.copyCode')
  })
})

watch(markdownSlug, (slug, _old, onCleanup) => {
  if (slug) {
    const controller = new AbortController()
    onCleanup(() => {
      controller.abort()
      if (scrollRafId) cancelAnimationFrame(scrollRafId)
      scrollRafId = 0
      copyTimers.forEach(timer => window.clearTimeout(timer))
      copyTimers.clear()
    })
    fetchAndRenderMarkdown(slug, controller.signal)
  } else {
    markdownRequestVersion++
    loading.value = false
    renderedHtml.value = ''
    tocItems.value = []
  }
}, { immediate: true })

onMounted(async () => {
  pageTheme.value = detectTheme()

  if (typeof document !== 'undefined') {
    themeObserver = new MutationObserver(() => {
      pageTheme.value = detectTheme()
    })
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class'],
    })
  }

  if (appStore.publicSettingsLoaded) return
  loading.value = true
  try {
    await appStore.fetchPublicSettings()
  } finally {
    loading.value = false
  }
})

onUnmounted(() => {
  markdownRequestVersion++
  if (themeObserver) {
    themeObserver.disconnect()
    themeObserver = null
  }
})
</script>

<style scoped>
/* The frame ends at the window; the guide and the embedded page scroll inside it. */
.custom-page-layout { height: calc(100dvh - var(--ag-header-height, 64px) - 2 * var(--ag-margin)); min-height: 320px; }
.custom-page-layout > :is(.custom-guide, .custom-embed-shell) { height: 100%; }
.custom-guide { display: grid; grid-template-columns: minmax(0, 1fr); gap: 1px; min-height: 0; background: var(--ag-wall) !important; }
.custom-guide > * { min-width: 0; min-height: 0; background: var(--ag-paper); }
@media (min-width: 1024px) { .custom-guide { --quarter: calc((100% - 3px) / 4); grid-template-columns: var(--quarter) minmax(0, 1fr) var(--quarter); } }
/* A side with nothing in it is no room: it lies on the wall that would close it. */
.toc-twin:first-child { margin-inline-end: -1px; }
.toc-twin:last-child { margin-inline-start: -1px; }

.toc-sidebar { display: flex; flex-direction: column; height: 100%; }
.toc-header { position: relative; display: flex; flex: none; align-items: center; justify-content: center; min-height: var(--ag-band); padding: 0 var(--ag-band); border-bottom: 1px solid var(--ag-wall) !important; font-weight: 600; }
.toc-close-btn { position: absolute; top: 0; right: 0; display: grid; place-items: center; width: var(--ag-band); height: var(--ag-band); }
.toc-nav { flex: 1; min-height: 0; overflow-y: auto; }
:root body .toc-item:not(#ag) { position: relative; display: flex; align-items: center; min-height: var(--ag-control); padding: var(--ag-space-03) var(--ag-space-06); font-size: var(--ag-type-body); line-height: var(--ag-lead-body); overflow-wrap: anywhere; }
/* 16px to the right for each level below the highest one listed. */
:root body .toc-level-3:not(#ag), :root body .toc-nav:has(> .toc-level-1) > .toc-level-2:not(#ag) { padding-inline-start: calc(var(--ag-space-06) + var(--ag-space-05)); }
:root body .toc-level-4:not(#ag), :root body .toc-nav:has(> .toc-level-1) > .toc-level-3:not(#ag) { padding-inline-start: calc(var(--ag-space-06) + 2 * var(--ag-space-05)); }
:root body .toc-nav:has(> .toc-level-1) > .toc-level-4:not(#ag) { padding-inline-start: calc(var(--ag-space-06) + 3 * var(--ag-space-05)); }
.toc-item[aria-current] { font-weight: 600; }
.toc-item[aria-current]::before { content: ''; position: absolute; inset: 0 auto 0 0; width: 4px; background: var(--ag-zone); }
:root body .toc-item:hover:not(#ag), :root body .toc-toggle-btn:hover:not(#ag), :root body .toc-close-btn:hover:not(#ag) { background: var(--ag-hover) !important; }
/* Closed, the contents are a band of the frame that opens them: no box of its own, one soft line under it. */
:root body .toc-toggle-btn:not(#ag) { position: relative; width: 100%; min-height: var(--ag-band); border: 0 !important; border-bottom: 1px solid var(--ag-wall) !important; font-weight: 600; text-align: center; }
.toc-toggle-btn > svg { position: absolute; top: 50%; right: var(--ag-space-05); transform: translateY(-50%); }
:root body .toc-item:focus-visible:not(#ag), :root body .toc-toggle-btn:focus-visible:not(#ag), :root body .toc-close-btn:focus-visible:not(#ag) { outline: var(--ag-focus) solid var(--ag-ink) !important; outline-offset: calc(var(--ag-focus) * -2); }
@media (max-width: 1023px) {
  .custom-guide:has(> .toc-room) { grid-template-rows: auto minmax(0, 1fr); }
  .toc-room { max-height: 45dvh; overflow-y: auto; }
  :root body .toc-toggle-btn:not(#ag) { border-bottom: 0 !important; }
  .toc-twin { display: none; }
}

.custom-embed-shell { position: relative; min-height: 0; overflow: hidden; }
.custom-open-fab { position: absolute; top: var(--ag-space-05); right: var(--ag-space-05); z-index: 10; width: max-content; max-width: 100%; touch-action: none; user-select: none; }
.custom-embed-frame { display: block; width: 100%; height: 100%; margin: 0; border: 0; background: transparent; }
</style>

<style>
/* The guide's own words, on the type ladder and the 4px module. Whatever the owner writes has to be readable in both themes:
   six levels of headings, lists in lists, tables of any width, code, pictures, raw HTML. */
.markdown-page-content { overflow: auto; padding: var(--ag-space-06); font-size: var(--ag-type-reading); line-height: var(--ag-lead-reading); overflow-wrap: anywhere; }
@media (max-width: 767px) { .markdown-page-content { padding: var(--ag-space-05); } }
/* A heading is never smaller than the words under it, on a phone neither. */
:root body .markdown-page-content :is(h1, h2, h3, h4, h5, h6):not([hidden]):not(#ag) { margin: var(--ag-space-07) 0 var(--ag-space-04); font-size: var(--ag-type-reading); font-weight: 600; line-height: var(--ag-lead-reading); }
:root body .markdown-page-content h1:not([hidden]):not(#ag) { font-size: var(--ag-type-heading); line-height: var(--ag-lead-heading); }
:root body .markdown-page-content h2:not([hidden]):not(#ag) { font-size: var(--ag-type-title); line-height: var(--ag-lead-title); }
:root body .markdown-page-content h3:not([hidden]):not(#ag) { font-size: var(--ag-type-subtitle); line-height: var(--ag-lead-subtitle); }
:root body .markdown-page-content :is(h5, h6):not([hidden]):not(#ag) { font-weight: 400; }
:root body .markdown-page-content :is(h1, h2, h3, h4, h5, h6):not([hidden]) + :is(h1, h2, h3, h4, h5, h6):not(#ag) { margin-top: var(--ag-space-04); }
:root body .markdown-page-content > :first-child:not(#ag), :root body .markdown-page-content > [hidden]:first-child + :not(#ag) { margin-top: 0; }
:root body .markdown-page-content :is(h1, h2, h3, h4):focus-visible:not(#ag) { outline-offset: 4px; }
.markdown-page-content :is(p, ul, ol, dl, details) { margin: 0 0 var(--ag-space-05); }
.markdown-page-content ul { padding-left: var(--ag-space-06); list-style: disc; }
/* A number, its stop and its space are three signs: the numbers stand on the edge of the text, from the tenth on with one more. */
.markdown-page-content ol { padding-left: 3ch; list-style: decimal; }
.markdown-page-content ol:has(> li:nth-child(10)) { padding-left: 4ch; }
.markdown-page-content li { margin-bottom: var(--ag-space-02); }
.markdown-page-content li > :is(p, ul, ol) { margin-bottom: var(--ag-space-02); }
/* A list of tasks has its boxes where the others have their marks. */
.markdown-page-content li:has(> input[type='checkbox'], > p > input[type='checkbox']) { list-style: none; }
/* They are read, not pressed: in full ink although nobody can tick them. */
:root body .markdown-page-content li input[type='checkbox']:not(#ag):not(#ag) { margin: 0 0 0 calc(var(--ag-space-06) * -1); vertical-align: -3px; opacity: 1 !important; cursor: default; }
.markdown-page-content dt { font-weight: 600; }
.markdown-page-content dd { margin: 0 0 var(--ag-space-02); padding-left: var(--ag-space-06); }
.markdown-page-content a { text-decoration: underline; text-underline-offset: 4px; }
:root body .markdown-page-content mark:not(#ag) { padding: 0 var(--ag-space-02); -webkit-box-decoration-break: clone; box-decoration-break: clone; background: var(--ag-ink) !important; color: var(--ag-paper) !important; }
.markdown-page-content kbd { padding: 0 var(--ag-space-02); border: 1px solid var(--ag-rule); font-size: var(--ag-type-caption); }
.markdown-page-content :is(sub, sup) { font-size: var(--ag-type-caption); line-height: 0; }
.markdown-page-content blockquote { margin: 0 0 var(--ag-space-05); padding-left: var(--ag-space-05); border-left: 1px solid var(--ag-wall) !important; }
.markdown-page-content blockquote > :last-child { margin-bottom: 0; }
.markdown-page-content summary { min-height: 24px; font-weight: 600; cursor: pointer; }
.markdown-page-content details > :nth-child(2) { margin-top: var(--ag-space-03); }
.markdown-page-content details > :last-child { margin-bottom: 0; }
/* A picture is drawn for white paper; a transparent one keeps it, so that black lines do not vanish in the dark. */
.markdown-page-content img { display: block; max-width: 100%; height: auto; margin: 0 0 var(--ag-space-05); }
.markdown-page-content img[data-inline] { display: inline-block; margin: 0; vertical-align: middle; }
.dark .markdown-page-content img { background: #fff; }
.markdown-page-content p > img:only-child:not([data-inline]) { margin-bottom: 0; }
/* The page's frame is the one ink box: what stands in it has soft lines. */
.markdown-page-content :is(iframe, video) { display: block; max-width: 100%; margin: 0 0 var(--ag-space-05); }
.markdown-table { margin: 0 0 var(--ag-space-05); overflow-x: auto; }
:root body .markdown-page-content :is(iframe, video, .markdown-table):not(#ag) { border: 1px solid var(--ag-wall) !important; }
.markdown-table:focus-visible { outline: 2px solid var(--ag-ink); outline-offset: 2px; }
:root body .markdown-page-content table:not(#ag) { width: 100%; margin: 0; border: 0; border-collapse: separate; border-spacing: 0; }
:root body .markdown-page-content :is(th, td):not(#ag) { min-width: 72px; padding: var(--ag-space-03) var(--ag-space-04); border: 0 !important; overflow-wrap: normal; }
:root body .markdown-page-content :is(th, td) :is(a, code, p):not(#ag) { overflow-wrap: normal; }
:root body .markdown-page-content :is(th, td):not([align]):not(#ag) { text-align: left; }
:root body .markdown-page-content tr + tr > :is(th, td):not(#ag), :root body .markdown-page-content thead + tbody > tr > :is(th, td):not(#ag) { border-top: 1px solid var(--ag-wall) !important; }
:root body .markdown-page-content tr > * + :is(th, td):not(#ag) { border-left: 1px solid var(--ag-wall) !important; }
.markdown-page-content th { font-weight: 600; white-space: nowrap; }
.markdown-page-content td { font-variant-numeric: tabular-nums; }
.markdown-page-content hr { margin: var(--ag-space-06) 0; border-top: 1px solid var(--ag-wall) !important; }
:root body .markdown-page-content :not(pre) > code:not(#ag) { font-size: inherit; font-weight: 600; background: transparent !important; }
.markdown-page-content pre { min-width: 0; padding: var(--ag-space-04) var(--ag-space-05); overflow-x: auto; line-height: var(--ag-lead-caption); }
/* Code wider than its room is a stop of the keyboard, which moves it. */
.markdown-page-content pre:focus-visible { outline: var(--ag-focus) solid var(--ag-ink); outline-offset: calc(var(--ag-focus) * -1); }
:root body .markdown-page-content pre > code:not(#ag) { font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); background: transparent !important; }

/* Code and the button that copies it are two rooms of one picture, a soft line between them. */
.markdown-code-row { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 1px; margin: 0 0 var(--ag-space-05); background: var(--ag-wall); }
:root body .markdown-code-row:not(#ag) { border: 1px solid var(--ag-wall) !important; }
.markdown-code-row > pre { background: var(--ag-paper); }
:root body .markdown-code-row > .copy-btn:not(#ag) { justify-content: center; min-width: 72px; height: 100%; min-height: var(--ag-band); border: 0 !important; background: var(--ag-paper) !important; font-size: var(--ag-type-caption); }
:root body .markdown-code-row > .copy-btn:hover:not(#ag) { background: var(--ag-hover) !important; }
</style>
