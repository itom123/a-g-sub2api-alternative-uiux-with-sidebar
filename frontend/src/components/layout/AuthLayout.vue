<template>
  <!-- One sheet, one axis: the mark, its log, one frame and the foot. The frame is the same size at the same place for
       every step (sign in, code, agreement, external account, expired link, waiting), so only the words in it change. -->
  <div class="ag-auth" :class="{ 'ag-auth-tall': tall, 'ag-auth-doored': doored }" data-testid="auth-layout">
    <section class="ag-auth-terminal" :aria-label="siteName">
      <canvas ref="noiseCanvas" class="ag-auth-noise" aria-hidden="true" />
      <!-- The mark alone: it is the letters AG, so no wordmark repeats it here (owner, 6 December 2026). -->
      <!-- A page with no other way home (key lookup) makes it the mark. -->
      <RouterLink v-if="home" :to="home" class="ag-auth-home">
        <AgGlitchMark class="ag-auth-mark" size="100%" :label="siteName" />
      </RouterLink>
      <AgGlitchMark v-else class="ag-auth-mark" size="100%" :label="siteName" />
      <ol v-if="log" class="ag-auth-log" aria-hidden="true">
        <li v-for="(line, index) in lines" :key="index" :data-line="line.prompt + line.text">
          <span v-if="typedLines[index]"><span class="ag-auth-prompt">{{ line.prompt }}</span>{{ typedLines[index]?.text }}<span v-if="index === typedLines.length - 1" class="ag-auth-caret">_</span></span>
        </li>
      </ol>
      <p v-if="log" class="sr-only">{{ siteSubtitle }}</p>
    </section>

    <main class="ag-auth-main">
      <section ref="sheet" class="ag-sheet ag-auth-frame" :aria-labelledby="titleId">
        <!-- The theme's square at the right wall is answered at the left by a tool of the page's own, else by an empty one. -->
        <header class="ag-auth-head">
          <slot name="lead"><span /></slot>
          <!-- The one part that stays while the steps change, so it says each new step aloud. -->
          <h1 :id="titleId" :style="{ '--title': `${titleWidth}px` }" aria-live="polite">{{ title }}</h1>
          <ThemeToggle />
        </header>
        <slot />
      </section>
    </main>

    <footer class="ag-auth-foot">© {{ currentYear }} {{ siteName }} · {{ t('auth.terminal.rights') }}</footer>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, useId, watch } from 'vue'
import { useDocumentVisibility, usePreferredReducedMotion } from '@vueuse/core'
import { useI18n } from 'vue-i18n'
import ThemeToggle from '@/components/common/ThemeToggle.vue'
import AgGlitchMark from '@/components/brand/AgGlitchMark.vue'
import { useKeptKeyboard } from '@/components/auth/keptKeyboard'
import { GLITCH_SIGNS, useGlitchClock } from '@/components/brand/glitchClock'
import { useAppStore } from '@/stores'
import { DEFAULT_SITE_NAME } from '@/utils/branding'
import { isWeChatWebOAuthEnabled } from '@/api/auth'

const props = withDefaults(defineProps<{
  title: string
  /** The session log under the mark; a page that signs nobody in has none. */
  log?: boolean
  /** Where the mark leads. */
  home?: string
  /** A frame that is higher than a laptop's window: there the mark gives it the height. */
  tall?: boolean
}>(), { log: true, home: undefined })

const titleId = useId()
const sheet = ref<HTMLElement | null>(null)
useKeptKeyboard(sheet)
/** The squares stand beside a title that fits one line between them; a longer one takes their room (see the head's rule).
    The type is monospaced, so its length is known: 12px a letter, 20px a Chinese character. */
const titleWidth = computed(() => [...props.title].reduce((sum, char) => sum + (char > '\u2e80' ? 20 : 12), 0))
const appStore = useAppStore()
const { t } = useI18n()

const siteName = computed(() => appStore.siteName || DEFAULT_SITE_NAME)
/** The site offers ways in from outside: their row makes the frame of some steps higher, so every step leaves room for it. */
const doored = computed(() => {
  const site = appStore.cachedPublicSettings
  return Boolean(site && (site.linuxdo_oauth_enabled || site.dingtalk_oauth_enabled || site.oidc_oauth_enabled || site.github_oauth_enabled
    || site.google_oauth_enabled || site.passkey_enabled || isWeChatWebOAuthEnabled(site)))
})
const siteSubtitle = computed(() => appStore.cachedPublicSettings?.site_subtitle || 'Subscription to API Conversion Platform')
const currentYear = computed(() => new Date().getFullYear())
const host = computed(() => (typeof window !== 'undefined' ? window.location.host : ''))

// The session log types itself once, line by line; reduced motion shows it whole.
const lines = computed(() => [
  { prompt: '$ ', text: `${t('auth.terminal.connect')} ${host.value}` },
  { prompt: '> ', text: siteSubtitle.value },
  { prompt: '> ', text: t('auth.terminal.awaiting') },
])
const typed = ref(Number.POSITIVE_INFINITY)
const typedLines = computed(() => {
  let left = typed.value
  const out: Array<{ prompt: string; text: string }> = []
  for (const line of lines.value) {
    if (left <= 0) break
    out.push({ prompt: line.prompt, text: line.text.slice(0, Math.max(0, left)) })
    left -= line.text.length
  }
  return out
})
const reducedMotion = usePreferredReducedMotion()
const visibility = useDocumentVisibility()
let typer: ReturnType<typeof setInterval> | undefined
function finishTyping() {
  if (typer) clearInterval(typer)
  typer = undefined
  typed.value = Number.POSITIVE_INFINITY
}
onMounted(() => {
  appStore.fetchPublicSettings()
  if (reducedMotion.value === 'reduce' || visibility.value === 'hidden') return
  typed.value = 0
  const total = computed(() => lines.value.reduce((sum, line) => sum + line.text.length, 0))
  typer = setInterval(() => {
    typed.value += 2
    if (typed.value >= total.value) finishTyping()
  }, 28)
})
watch([reducedMotion, visibility], () => {
  if (reducedMotion.value === 'reduce' || visibility.value === 'hidden') finishTyping()
})
onBeforeUnmount(finishTyping)

// A field of faint ASCII signs behind the terminal, drawn on a canvas (it is texture, not text); on the mark's glitch
// frames two of its rows re-scramble.
const frame = useGlitchClock()
const noiseCanvas = ref<HTMLCanvasElement | null>(null)
const NOISE = `${GLITCH_SIGNS}.:+=·`
const LINE = 19
// This texture is decorative. Keep a single backing store under 4 MiB (RGBA).
const MAX_NOISE_PIXELS = 1024 * 1024
let changedRows: number[] = []
let lastWidth = 0
let lastHeight = 0
function row(seed: number, length: number): string {
  let out = ''
  for (let i = 0; i < length; i++) {
    const n = Math.abs(Math.sin(seed * 91.17 + i * 12.9898) * 43758.5453)
    const pick = n - Math.floor(n)
    out += pick < 0.55 ? ' ' : NOISE[Math.floor(pick * 97) % NOISE.length]
  }
  return out
}
function drawNoise(reset = false) {
  const canvas = noiseCanvas.value
  if (!canvas) return
  const context = canvas.getContext('2d')
  const width = canvas.clientWidth
  const height = canvas.clientHeight
  if (!context || !width || !height) return
  const ratio = Math.min(1, Math.sqrt(MAX_NOISE_PIXELS / (width * height)))
  const pixelWidth = Math.max(1, Math.floor(width * ratio))
  const pixelHeight = Math.max(1, Math.floor(height * ratio))
  const resized = canvas.width !== pixelWidth || canvas.height !== pixelHeight
  if (resized) {
    canvas.width = pixelWidth
    canvas.height = pixelHeight
  }

  // Half a row and its reflection, set out from the page's axis: the texture is as symmetrical as the page on it.
  const columns = Math.ceil(width / 14) + 1
  const rows = Math.ceil(height / LINE) + 1
  const tick = frame.value.phase === 'rest' ? 0 : frame.value.tick
  const next = tick ? [tick % rows, (tick * 7) % rows] : []
  const paint = (index: number) => {
    const top = index * LINE - 4
    context.clearRect(0, top, width, LINE)
    const seed = next.includes(index) ? index + tick * 1000 : index
    const half = row(seed, columns)
    context.fillText([...half].reverse().join('') + half, width / 2, top)
  }
  if (resized || reset || width !== lastWidth || height !== lastHeight) {
    lastWidth = width
    lastHeight = height
    context.setTransform(pixelWidth / width, 0, 0, pixelHeight / height, 0, 0)
    const style = getComputedStyle(canvas)
    context.font = `12px ${style.getPropertyValue('--ag-font-mono') || 'monospace'}`
    context.fillStyle = style.getPropertyValue('--ag-ink').trim() || 'currentColor'
    context.globalAlpha = 0.095
    context.textBaseline = 'top'
    context.textAlign = 'center'
    for (let i = 0; i < rows; i++) paint(i)
  } else {
    // Restore the previous two rows and draw the next two.
    for (const index of new Set([...changedRows, ...next])) paint(index)
  }
  changedRows = next
}

let theme: MutationObserver | undefined
let resize: ResizeObserver | undefined
onMounted(() => {
  drawNoise(true)
  // Theme changes do not resize the canvas. Repaint its ink in place.
  const root = document.documentElement
  let dark = root.classList.contains('dark')
  theme = new MutationObserver(() => {
    const next = root.classList.contains('dark')
    if (next === dark) return
    dark = next
    drawNoise(true)
  })
  theme.observe(root, { attributes: true, attributeFilter: ['class'] })
  if (typeof ResizeObserver !== 'undefined' && noiseCanvas.value) {
    resize = new ResizeObserver(() => drawNoise())
    resize.observe(noiseCanvas.value)
  }
  if (document.fonts?.status === 'loading') void document.fonts.ready.then(() => drawNoise(true))
})
onBeforeUnmount(() => {
  theme?.disconnect()
  resize?.disconnect()
})
watch(() => frame.value.tick, () => drawNoise())
</script>

<style scoped>
/* The page: mark, log, frame and foot on one axis. The top margin depends on the window alone, never on the step, so the
   mark and the frame stand still while the steps change. The scrollbar's lane has a twin at the left wall: the page's axis
   is the window's axis, with and without a scrollbar. */
:global(html:has(.ag-auth)) { scrollbar-gutter: stable both-edges; }
:root body .ag-auth:not(#ag) { display: grid; grid-template-columns: minmax(0, 1fr); grid-template-rows: auto auto 1fr; justify-items: center; padding: var(--ag-margin) var(--ag-margin) 0; padding-top: max(var(--ag-margin), round(down, (100dvh - var(--ag-auth-span)) / 2, var(--ag-space-02))); }
.ag-auth { --ag-auth-span: 804px; }
/* Without that row and without a captcha the frame has one height in every step: the space over the mark and the space between the
   frame and the foot are twins. */
.ag-auth:not(.ag-auth-doored, .ag-auth-checked) { --ag-auth-span: 700px; }
.ag-auth:not(:has(.ag-auth-log)) { --ag-auth-span: 716px; }
.ag-auth.ag-auth-tall { --ag-auth-span: 1200px; }
:root body .ag-auth-terminal:not(#ag) { position: static; display: grid; grid-template-columns: minmax(0, 1fr); justify-content: stretch; justify-items: center; gap: var(--ag-gap-group); width: 100%; margin: 0; padding: 0 0 var(--ag-space-07); overflow: visible; }
/* The texture hangs at both sides of the window like a curtain, leaves the axis clear and stays while a long page moves. */
:root body .ag-auth-noise:not(#ag) { position: fixed; mask-image: linear-gradient(to right, black, transparent calc(50% - 320px), transparent calc(50% + 320px), black); }
:root body .ag-auth-mark:not(#ag) { position: relative; width: 240px; height: 136px; margin: 0; }
/* The log is one block on the axis, never wider than the frame under it: its lines share one left edge and keep their
   final width while the words type in. The caret hangs outside it. */
:root body .ag-auth-log:not(#ag) { position: relative; gap: 0; max-width: 640px; font-size: var(--ag-type-body); line-height: var(--ag-lead-body); }
.ag-auth-home { display: block; }
.ag-auth-log > li::before, .ag-auth-log > li > span { padding-inline-start: 2ch; text-indent: -2ch; white-space: pre-wrap; }
.ag-auth-caret { position: absolute; text-indent: 0; }
:root body .ag-auth-main:not(#ag) { position: relative; display: block; width: 100%; max-width: 640px; padding: 0 0 var(--ag-margin); }
:root body .ag-auth-foot:not(#ag) { position: relative; align-self: end; padding: var(--ag-space-04) 0; font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); text-align: center; color: var(--ag-term-faint) !important; }

/* The frame: head 48, room 328, floor 48. A step with less to say leaves the room emptier, not the frame smaller. A page
   whose longest step needs more says so once for all of its steps (--ag-auth-height), so the frame and its floor stand still
   while they change. The stage is the part of a step down to its floor: what stands under it (the ways in from outside, the
   reason why the last try stopped) adds itself to the frame, so the main button is at the same place with and without it. */
:root body .ag-auth-frame:not(#ag) { --height: var(--ag-auth-height, 428px); grid-template-rows: auto minmax(0, 1fr); min-height: var(--height); }
.ag-auth-frame :deep(.ag-auth-stage) { min-height: calc(var(--height) - var(--ag-band) - 3px); }
.ag-auth-frame :deep(.ag-auth-stage:has(+ .ag-auth-keep)) { min-height: calc(var(--height) - 2 * var(--ag-band) - 4px); }
.ag-auth-head { display: grid; grid-template-columns: var(--ag-band) minmax(0, 1fr) var(--ag-band); min-height: var(--ag-band); container-type: inline-size; }
/* The two squares are there when the title and both of them fit one line between the head's own squares: --fits is over
   nothing then, and they take their 8px and their distance; else they and it are nothing, and the title has the room. */
:root body .ag-auth-head > h1:not(#ag) { --aside: var(--ag-space-05); --fits: calc((100cqi - 2 * (var(--ag-band) + var(--ag-space-03) + var(--aside)) - var(--title) + 1px) * 999); display: flex; align-items: center; justify-content: center; margin: 0; padding-block: var(--ag-space-02); font-size: var(--ag-type-title); font-weight: 600; line-height: var(--ag-lead-title); text-align: center; text-wrap: balance; }
.ag-auth-head > h1::before, .ag-auth-head > h1::after { content: ''; flex: none; width: clamp(0px, var(--fits), var(--ag-space-03)); height: 8px; background: var(--ag-zone); }
.ag-auth-head > h1::before { margin-inline-end: clamp(0px, var(--fits), var(--aside)); }
.ag-auth-head > h1::after { margin-inline-start: clamp(0px, var(--fits), var(--aside)); }
:root body .ag-auth-head > .ag-theme-toggle:not(#ag), :root body .ag-auth-head :deep(> .ag-locale-toggle:not(#ag)) { width: 100%; min-width: 0; height: 100%; border: 0 !important; }
/* The head's squares are twins and rooms: the same surface under the pointer, the ring inside. */
:root body .ag-auth-head > .ag-theme-toggle:hover:not(#ag), :root body .ag-auth-head :deep(> .ag-locale-toggle:hover:not(#ag):not(#ag)) { background: var(--ag-hover) !important; }
:root body .ag-auth-head > .ag-theme-toggle:focus-visible:not(#ag), :root body .ag-auth-head :deep(> .ag-locale-toggle:focus-visible:not(#ag):not(#ag)) { outline: var(--ag-focus) solid var(--ag-ink) !important; outline-offset: calc(var(--ag-focus) * -2); }

/* A step is a stack of bands in the frame's own lines; its room takes what the frame has left. */
.ag-auth-frame :deep(.ag-auth-step) { display: flex; flex-direction: column; gap: 1px; min-width: 0; background: var(--ag-wall); }
.ag-auth-frame :deep(.ag-auth-step > *) { flex: none; min-width: 0; margin: 0; }
.ag-auth-frame :deep(.ag-auth-step > :is(.ag-auth-step, .ag-auth-body)) { flex: 1 0 auto; }
.ag-auth-frame :deep(.ag-auth-step > :not(.ag-floor, .ag-rooms, .ag-auth-doors, .ag-auth-step, .ag-auth-keep)) { background: var(--ag-paper); }
:root body .ag-auth-frame :deep(.ag-floor:not(#ag)) { grid-auto-flow: column; grid-template-columns: none; border: 0 !important; }
:root body .ag-auth-frame :deep(.ag-floor > .btn:not(#ag)) { height: auto; min-height: var(--ag-band) !important; padding: var(--ag-space-02) var(--ag-space-03) !important; line-height: var(--ag-lead-body); text-align: center; white-space: normal; text-wrap: balance; }
.ag-auth-frame :deep(.ag-auth-body) { align-content: center; }
/* The fields are one column, half the frame wide, on the axis, with the same space over the first as under the last; their
   names and what is typed stand on the axis too (owner, 24 December 2026: Email and Password sat "in awkward left corner"). */
:root body .ag-auth-frame :deep(.ag-form.ag-auth-body:not(#ag)) { grid-template-columns: minmax(0, 320px); justify-content: center; padding: var(--ag-space-07) var(--ag-pad-room); }
:root body .ag-auth-frame :deep(.ag-form.ag-auth-body .input-label:not(#ag)) { justify-content: center; text-align: center; }
:root body .ag-auth-frame :deep(.ag-form.ag-auth-body input.input:not(#ag):not(#ag)) { padding-inline: var(--ag-space-08); text-align: center; }
:root body .ag-auth-frame :deep(.ag-form.ag-auth-body .select-trigger:not(#ag):not(#ag):not(#ag)) { position: relative; justify-content: center; padding-inline: var(--ag-space-08); }
.ag-auth-frame :deep(.ag-form.ag-auth-body .select-value) { text-align: center; }
.ag-auth-frame :deep(.ag-form.ag-auth-body .select-icon) { position: absolute; inset-inline-end: var(--ag-space-04); top: 50%; transform: translateY(-50%); }
/* What is wrong with a field, and what helps to fill it, stand under it on the same axis. */
:root body .ag-auth-frame :deep(.ag-form.ag-auth-body :is(.input-error-text, .input-hint):not(#ag)) { text-align: center; text-wrap: balance; }
/* A rule for what is typed stands beside the field's name like "optional" does, both together on the axis: it is read before
   the typing starts, covers nothing and moves nothing (owner, 6 December 2026: "blocking texts"). */
.ag-auth-frame :deep(.ag-auth-body :has(> .ag-auth-aside)) { display: grid; grid-template-columns: minmax(0, 1fr) auto auto minmax(0, 1fr); align-items: baseline; }
.ag-auth-frame :deep(:has(> .ag-auth-aside) > *) { grid-column: 1 / -1; }
.ag-auth-frame :deep(:has(> .ag-auth-aside) > .input-label) { grid-column: 2; }
:root body .ag-auth-frame :deep(.ag-auth-aside:not(#ag)) { grid-area: 1 / 3; margin: 0 0 0 var(--ag-space-03); font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-2-share), transparent) !important; }
/* One line on the axis under the fields: the way out of a forgotten password, the address a code went to. */
:root body .ag-auth-frame :deep(.ag-auth-line:not(#ag)) { grid-column: 1 / -1; justify-self: center; margin: 0; overflow-wrap: anywhere; font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); text-align: center; text-wrap: balance; }
/* A link's target is higher than its word; the space round it is counted from the word, like every other line's. */
:root body .ag-auth-frame :deep(a.ag-auth-line:not(#ag)) { margin-block: calc(var(--ag-space-02) * -1); padding: var(--ag-space-02) var(--ag-space-05); text-decoration: underline; text-underline-offset: 4px; }
/* An address keeps to a line of its own before it breaks. */
.ag-auth-frame :deep(.ag-auth-line > strong) { display: inline-block; max-width: 100%; }
/* A room with one thing to say. */
.ag-auth-frame :deep(.ag-auth-say) { display: grid; justify-items: center; gap: var(--ag-gap-group); padding: var(--ag-space-06); text-align: center; text-wrap: balance; }
:root body .ag-auth .ag-auth-frame :deep(.ag-auth-say > p:not(#ag)) { margin: 0; border: 0 !important; font-size: var(--ag-type-body); line-height: var(--ag-lead-body); white-space: pre-line; }
:root body .ag-auth .ag-auth-frame :deep(.ag-auth-say > p[role='alert']:not(#ag):not(#ag-error))::before { content: '[x]'; display: block; margin: 0 0 var(--ag-space-03); font: inherit; font-weight: 600; letter-spacing: 0; }
/* Two ways in that are not one form (an account there is, a code for a new one): twins, each on the axis of its button. */
@media (min-width: 768px) { :root body .ag-auth-frame :deep(.ag-form.ag-auth-body.ag-auth-two:not(#ag)) { grid-template-columns: repeat(2, minmax(0, 1fr)); column-gap: calc(2 * var(--ag-pad-room)); } }
/* A field alone keeps the middle half; the frame's quarter lines are its edges. */
.ag-auth-frame :deep(.ag-auth-solo) { grid-column: 1 / -1; justify-self: center; width: min(100%, 320px); }

/* Ways in from outside: equal rooms, the mark over its name. */
.ag-auth-frame :deep(.ag-auth-doors) { display: grid; grid-template-columns: repeat(var(--doors), minmax(0, 1fr)); gap: 1px !important; background: var(--ag-wall); }
:root body .ag-auth-frame :deep(.ag-auth-door:not(#ag)) { display: flex; flex-direction: column; align-items: center; justify-content: flex-start; gap: var(--ag-space-03); width: 100%; height: var(--ag-space-12); min-height: 0; padding: var(--ag-space-06) var(--ag-space-02) 0 !important; border: 0 !important; font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); overflow-wrap: anywhere; white-space: normal; }
:root body .ag-auth-frame :deep(.ag-auth-door > :is(svg, .ag-auth-letter):not(#ag)) { flex: none; width: var(--ag-size-xs); height: var(--ag-size-xs); margin: 0; }
/* The site may name a provider at any length: two lines stand here, the whole name in its title. */
:root body .ag-auth-frame :deep(.ag-auth-door-name:not(#ag)) { display: -webkit-box; overflow: hidden; -webkit-box-orient: vertical; -webkit-line-clamp: 2; }
/* A provider without a mark of its own is its first letter in a tile; a shut door is drawn in outline. */
.ag-auth-frame :deep(.ag-auth-letter) { display: grid; place-items: center; background: var(--ag-ink); font-size: var(--ag-type-body); font-weight: 600; line-height: var(--ag-lead-body); }
.ag-auth-frame :deep(.ag-auth-letter)::before { content: attr(data-letter); color: var(--ag-paper) !important; }
:root body .ag-auth-frame :deep(.ag-auth-door:disabled:not(#ag):not(#ag):not(#ag)) { border: 0 !important; opacity: 1 !important; }
:root body .ag-auth-frame :deep(.ag-auth-door:focus-visible:not(#ag)) { outline-offset: calc(var(--ag-focus) * -2); }
.ag-auth-frame :deep(.ag-auth-door:disabled > .ag-auth-letter) { outline: 1px solid; outline-offset: -1px; background: transparent; }
.ag-auth-frame :deep(.ag-auth-door:disabled > .ag-auth-letter)::before { color: inherit !important; }
:root body .ag-auth-frame :deep(.ag-auth-door-note:not(#ag)) { order: 1; grid-column: 1 / -1; background: var(--ag-paper); }

/* Terms: the sentence that asks, the documents as rooms, consent as one line on the axis. */
.ag-auth-frame :deep(.ag-auth-documents[data-last-wide] > a:last-child) { grid-column: 1 / -1; }
.ag-auth-frame :deep(.ag-auth-documents > a) { display: grid; place-items: center; min-height: var(--ag-band); padding: var(--ag-space-02) var(--ag-space-05); font-size: var(--ag-type-body); font-weight: 600; line-height: var(--ag-lead-body); text-align: center; text-wrap: balance; text-decoration: underline; text-underline-offset: 4px; }
/* A room that can be pressed answers with its surface; its ring is every room's (ag-composition.css). */
:root body .ag-auth-frame :deep(:is(.ag-auth-documents > a, .ag-auth-choice > button:not(:disabled)):hover:not(#ag)) { background: var(--ag-hover); }
:root body .ag-auth-frame :deep(:is(.ag-auth-documents > a, .ag-auth-choice > button:not(:disabled)):active:not(#ag)) { background: var(--ag-active); }
:root body .ag-auth-frame :deep(.ag-auth-consent a:not(#ag)) { font-weight: 600; text-decoration: underline; text-underline-offset: 4px; }
/* A name inside a sentence has letters beside it: its ring lies close. */
:root body .ag-auth-frame :deep(.ag-auth-consent a:focus-visible:not(#ag)) { outline-offset: 0; }
.ag-auth-frame :deep(.ag-auth-document) { display: inline-block; }
:root body .ag-auth-frame :deep(.ag-auth-reason:not(#ag)) { display: grid; place-items: center; margin: 0; padding: var(--ag-space-03) var(--ag-space-05); background: var(--ag-paper); font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); text-align: center; text-wrap: balance; }

/* A code and the button that sends it are one set. */
.ag-auth-frame :deep(.ag-auth-pair) { display: grid; gap: var(--ag-gap-set); }
:root body .ag-auth-frame :deep(.ag-auth-twin:not(#ag)) { justify-content: center; width: 100%; height: var(--ag-control); padding: 0 var(--ag-space-03) !important; opacity: 1 !important; }
:root body .ag-auth-frame :deep(.ag-auth-code:not(#ag)) { padding: 0 0 0 var(--ag-space-03) !important; font-weight: 600; letter-spacing: var(--ag-space-03); text-align: center; }
/* A label and its aside (optional, a bonus) stand together on the axis. */
:root body .ag-auth-frame :deep(.ag-auth-label:not(#ag)) { display: flex; gap: var(--ag-space-03); }
:root body .ag-auth-frame :deep(.ag-auth-label > span:not(#ag)) { font-size: var(--ag-type-caption); font-weight: 400; color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-2-share), transparent) !important; }
/* The aside of a field that is off is off with its name. */
:root body .ag-auth-frame :deep(.input-label:has(+ :disabled, + .relative > :disabled) > span:not(#ag):not(#ag)), :root body .ag-auth-frame :deep(.input-label:has(+ :disabled, + .relative > :disabled) ~ .ag-auth-aside:not(#ag):not(#ag)) { color: inherit !important; opacity: 1; }
.ag-auth-frame :deep(.ag-auth-answer) { position: absolute; inset: 0 0 0 auto; display: grid; place-items: center; width: var(--ag-control); pointer-events: none; }
:root body .ag-auth-frame :deep(.ag-auth-answer[data-state='valid']:not(#ag)) { color: var(--ag-good-ink) !important; }
:root body .ag-auth-frame :deep(.ag-auth-answer[data-state='invalid']:not(#ag)) { color: var(--ag-crit-ink) !important; }

/* A value to carry away: its mark stands in the field like the eye in a password, and what does not fit ends in "…". */
.ag-auth-frame :deep(input[readonly]) { text-overflow: ellipsis; }
:root body .ag-auth-frame :deep(.ag-auth-copy:not(#ag)) { position: absolute; inset: 0 0 0 auto; display: grid; place-items: center; width: var(--ag-control); padding: 0; border-bottom: var(--ag-line) solid transparent !important; background-clip: padding-box; }
:root body .ag-auth-frame :deep(.ag-auth-copy:enabled:hover:not(#ag)) { background-color: var(--ag-hover); }
:root body .ag-auth-frame :deep(.ag-auth-copy:focus-visible:not(#ag)) { outline-offset: calc(var(--ag-focus) * -2); }
:root body .ag-auth-frame :deep(.ag-auth-address:not(#ag)) { font-size: var(--ag-type-body); font-weight: 600; line-height: var(--ag-lead-body); overflow-wrap: anywhere; }

/* Two ways on: two doors as high as the room. */
.ag-auth-frame :deep(.ag-auth-step > .ag-rooms.ag-auth-body) { align-content: stretch; }
:root body .ag-auth-frame :deep(.ag-auth-choice > button:not(#ag)) { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: var(--ag-space-04); min-height: var(--ag-space-13); padding: var(--ag-space-05); font-size: var(--ag-type-body); font-weight: 600; line-height: var(--ag-lead-body); text-align: center; }
:root body .ag-auth-frame :deep(.ag-auth-choice > button > svg:not(#ag)) { flex: none; width: var(--ag-size-xs); height: var(--ag-size-xs); }

/* What the provider knows of the visitor: a name and a picture, taken or left. Beside a form it is one band; alone it is
   the room, and the name and the picture stand over their ticks. */
.ag-auth-frame :deep(.ag-auth-profile > label) { display: flex; align-items: center; justify-content: center; gap: var(--ag-space-04); min-height: calc(var(--ag-band) - 1px); padding: var(--ag-space-02) var(--ag-space-05) var(--ag-space-02); font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); cursor: pointer; }
.ag-auth-frame :deep(.ag-auth-profile > label > span) { display: flex; flex: none; align-items: center; gap: var(--ag-space-03); }
.ag-auth-frame :deep(.ag-auth-profile > label > strong) { min-width: 0; font-size: var(--ag-type-body); line-height: var(--ag-lead-body); overflow-wrap: anywhere; }
.ag-auth-frame :deep(.ag-auth-profile:not(.ag-auth-body) > label > strong) { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ag-auth-frame :deep(.ag-auth-profile > label > img) { flex: none; width: 32px; height: 32px; object-fit: cover; }
.ag-auth-frame :deep(.ag-auth-profile input) { flex: none; margin: 0; }
.ag-auth-frame :deep(.ag-auth-profile.ag-auth-body > label) { flex-direction: column-reverse; gap: var(--ag-space-05); }
.ag-auth-frame :deep(.ag-auth-profile.ag-auth-body > label > strong) { min-height: var(--ag-space-10); align-content: center; font-size: var(--ag-type-title); line-height: var(--ag-lead-title); text-align: center; }
.ag-auth-frame :deep(.ag-auth-profile.ag-auth-body > label > img) { width: var(--ag-space-10); height: var(--ag-space-10); }

/* Notes, why it stopped, what is agreed to: bands of the frame, on the axis. One line of words makes a band of 48: the air
   over it is the air under it. */
:root body .ag-auth .ag-auth-frame :deep(:is(.ag-auth-note, .ag-auth-error, .ag-auth-door-note, .ag-auth-consent, .ag-private-ack):not(#ag)) { display: block; margin: 0; padding: var(--ag-space-05); overflow-wrap: anywhere; font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); text-align: center; text-wrap: balance; }
:root body .ag-auth .ag-auth-frame :deep([role='alert']:not(#ag)) { border: 0 !important; }
:root body .ag-auth .ag-auth-frame :deep([role='alert']:not(#ag))::before { content: none; }
:root body .ag-auth .ag-auth-frame :deep(.ag-auth-error:not(#ag)) { color: var(--ag-crit-ink) !important; }
:root body .ag-auth .ag-auth-frame :deep(.ag-auth-error:not(#ag):not(#ag-error))::before { content: '[x]'; margin: 0 var(--ag-space-03) 0 0; font: inherit; font-weight: 600; letter-spacing: 0; }
:root body .ag-auth-frame :deep(.ag-private-notice:not(#ag)) { display: grid; justify-items: center; gap: 0; margin: 0 !important; padding: var(--ag-space-05) !important; border: 0 !important; text-align: center; text-wrap: balance; }
:root body .ag-auth-frame :deep(.ag-private-notice-title:not(#ag)) { display: flex; align-items: center; gap: var(--ag-space-04); margin-bottom: var(--ag-space-02); font-size: var(--ag-type-body); line-height: var(--ag-lead-body); letter-spacing: 0; }
/* A line of the notice ends with a sentence; two short ones share a line. */
@media (min-width: 768px) { .ag-auth-frame :deep(.ag-private-notice .ag-sentence) { display: inline-block; } }
@media (max-width: 767px) { .ag-auth-frame :deep(.ag-private-notice .ag-sentence) { display: inline; } }
.ag-auth-frame :deep(.ag-private-notice-title)::before, .ag-auth-frame :deep(.ag-private-notice-title)::after { content: ''; flex: none; width: 8px; height: 8px; background: var(--ag-warn); clip-path: polygon(50% 0, 100% 100%, 0 100%); }
/* An open window is no warning: its title has the ink squares of a core page. */
.ag-auth-frame :deep(.ag-private-notice[data-open] .ag-private-notice-title)::before, .ag-auth-frame :deep(.ag-private-notice[data-open] .ag-private-notice-title)::after { background: var(--ag-ink); clip-path: none; }
/* A consent is one centred sentence that begins with its box; the box is as high as its line. */
:root body .ag-auth-frame :deep(:is(.ag-private-ack, .ag-auth-consent) > input:not(#ag):not(#ag)) { width: 16px; height: 16px; margin: 0 var(--ag-space-03) 0 0; vertical-align: top; }

/* Chinese lines break after a mark, never inside a word. */
:root:lang(zh) body .ag-auth .ag-auth-frame :deep(:is(.ag-floor > .btn, .ag-auth-say > p, .ag-auth-line, .ag-auth-note, .ag-auth-error, .ag-auth-door-note, .ag-auth-reason, .ag-private-notice > p, .ag-private-ack, .ag-auth-consent, .input-hint, .input-error-text):not(#ag)) { word-break: keep-all; overflow-wrap: anywhere; }

/* A long sheet keeps its floor in the window while the rest moves under it, like a dialog keeps its foot; why the last press
   did nothing stands under the buttons and stays with them. The line over the floor goes with it. */
.ag-auth-frame :deep(.ag-auth-keep) { position: sticky; bottom: 0; z-index: 1; display: grid; gap: 1px; background: var(--ag-wall); }
.ag-auth-frame :deep(.ag-auth-keep)::before { content: ''; position: absolute; inset: -1px 0 auto; height: 1px; background: var(--ag-wall); }
.ag-auth-frame :deep(.ag-auth-keep > .ag-auth-error) { background: var(--ag-paper); }
/* What the keyboard reaches comes to rest over it, not behind it. */
.ag-auth-frame :deep(.ag-auth-step:has(> .ag-auth-keep) :is(input, button, a)) { scroll-margin-block-end: var(--ag-space-10); }

/* A captcha the visitor sees is a band of its own; one that opens by itself takes no room until it does. */
.ag-auth-frame :deep(.ag-auth-captcha) { display: grid; justify-items: center; }
.ag-auth-frame :deep(.ag-auth-captcha:not(:has(*))) { display: none; }
.ag-auth-frame :deep(.ag-auth-captcha:has(> [data-testid^='tencent'])) { padding: var(--ag-space-05); }
.ag-auth-frame :deep(.ag-auth-captcha:has(> .fixed)) { position: absolute; }
/* A site that asks for one gives the frame the band's 98px more, in every step: the room keeps its air, and nothing moves
   between the sign-in, the code and the terms. A lower window, or one with doors under the floor, takes them of the air. */
.ag-auth-checked { --ag-auth-height: 470px; }
@media (min-width: 768px) and (min-height: 874px) { .ag-auth-checked:not(:has(.ag-auth-doors)) { --ag-auth-height: 526px; } }

@media (max-width: 767px) {
  :root body .ag-auth-terminal:not(#ag) { gap: var(--ag-space-04); padding-bottom: var(--ag-space-06); }
  :root body .ag-auth-mark:not(#ag) { width: 160px; height: 92px; }
  .ag-auth-checked { --ag-auth-height: 478px; }
  :root body .ag-auth-head > h1:not(#ag) { --aside: var(--ag-space-04); }
  :root body .ag-auth-frame :deep(.ag-form.ag-auth-body:not(#ag)) { padding-block: var(--ag-space-06); }
  .ag-auth-frame :deep(.ag-auth-solo) { width: 100%; }
  :root body .ag-auth-log:not(#ag) { font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); }
  :root body .ag-auth-noise:not(#ag) { position: absolute; height: 208px; mask-image: linear-gradient(to right, black, transparent 32%, transparent 68%, black); }
  /* What is read before signing speaks at the reading size on a phone, and a link alone is a finger's target. */
  :root body .ag-auth-frame :deep(.ag-private-notice:not(#ag)) { gap: var(--ag-space-03); }
  :root body .ag-auth .ag-auth-frame :deep(:is(.ag-auth-say > p, .ag-private-notice-title, .ag-private-notice p, .ag-private-ack, .ag-auth-consent, .ag-auth-note, .ag-auth-door-note, .ag-auth-line, .ag-auth-reason, .ag-auth-error):not(#ag)) { font-size: var(--ag-type-reading); line-height: var(--ag-lead-reading); }
  :root body .ag-auth .ag-auth-frame :deep(:is(.ag-auth-note, .ag-auth-error, .ag-auth-door-note, .ag-auth-consent, .ag-private-ack):not(#ag)) { padding-block: var(--ag-space-04); }
  :root body .ag-auth-frame :deep(a.ag-auth-line:not(#ag)) { margin-block: calc(var(--ag-space-03) * -1); padding-block: var(--ag-space-03); }
  :root body .ag-auth-frame :deep(:is(.ag-private-ack, .ag-auth-consent) > input:not(#ag):not(#ag)) { margin-top: var(--ag-space-02); }
  /* Half a phone is too narrow for a sentence: it stands over the button it speaks of. Three buttons keep the shared order. */
  :root body .ag-auth-frame :deep(.ag-floor:has(> .ag-auth-reason):not(#ag)) { grid-auto-flow: row; }
  :root body .ag-auth-frame :deep(.ag-auth-reason:not(#ag)) { min-height: var(--ag-band); }
  :root body .ag-auth-frame :deep(.ag-floor:has(> :nth-child(3)):not(#ag)) { grid-auto-flow: row; grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .ag-auth-frame :deep(.ag-auth-stage:has(+ .ag-auth-keep > .ag-floor > :nth-child(3))) { min-height: calc(var(--height) - 3 * var(--ag-band) - 5px); }
  /* In a band half a phone wide the ticked name and the ticked picture speak for themselves. */
  .ag-auth-frame :deep(.ag-auth-profile:not(.ag-auth-body) > label > span > span) { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
  .ag-auth-frame :deep(.ag-auth-doors[data-doors='6']), .ag-auth-frame :deep(.ag-auth-doors[data-doors='7']) { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .ag-auth-frame :deep(.ag-auth-doors[data-doors='7'] > :first-child) { grid-column: 1 / -1; }
  /* Five in a row would cut their names: two halves over three thirds. */
  .ag-auth-frame :deep(.ag-auth-doors[data-doors='5']) { grid-template-columns: repeat(6, minmax(0, 1fr)); }
  .ag-auth-frame :deep(.ag-auth-doors[data-doors='5'] > .ag-auth-door) { grid-column: span 2; }
  .ag-auth-frame :deep(.ag-auth-doors[data-doors='5'] > .ag-auth-door:nth-of-type(-n + 2)) { grid-column: span 3; }
}
/* A lower window gives its height to the frame, so the sheet is seen whole: first of the mark and the foot, then the log. The
   window alone decides (and whether the site asks for a captcha), never the step: all steps stand at one place. */
@media (min-width: 768px) and (max-height: 825px) { :root body .ag-auth-mark:not(#ag) { width: 160px; height: 92px; } :root body .ag-auth-main:not(#ag) { padding-bottom: var(--ag-space-05); } }
@media (min-width: 768px) and (max-height: 757px) { :root body .ag-auth-main:not(#ag) { padding-bottom: 0; } :root body .ag-auth-checked .ag-auth-log:not(#ag) { display: none; } }
@media (min-width: 768px) and (max-height: 699px) { :root body .ag-auth-log:not(#ag) { display: none; } }
@media (max-width: 767px) and (max-height: 700px) { :root body .ag-auth-mark:not(#ag) { width: 120px; height: 68px; } :root body .ag-auth-terminal:not(#ag) { gap: var(--ag-space-03); } :root body .ag-auth-main:not(#ag) { padding-bottom: 0; } }
/* A tall frame gets the height on a laptop too: its floor is in the window. */
@media (min-width: 768px) and (max-height: 1100px) { :root body .ag-auth-tall .ag-auth-mark:not(#ag) { width: 160px; height: 92px; } :root body .ag-auth-tall .ag-auth-terminal:not(#ag) { padding-bottom: var(--ag-space-06); } :root body .ag-auth-tall .ag-auth-main:not(#ag) { padding-bottom: var(--ag-space-05); } }
/* On a phone the fields fill the room between its 16px. */
@media (max-width: 479px) { :root body .ag-auth-frame :deep(.ag-form.ag-auth-body:not(#ag)) { grid-template-columns: minmax(0, 1fr); } .ag-auth-frame :deep(.otp-digits.ag-auth-solo) { max-width: none; } }
@media (max-height: 620px) { :root body .ag-auth-log:not(#ag) { display: none; } }
</style>
