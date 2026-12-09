<template>
  <!-- The customer's town in 3D, drawn by the town viewer (public/town-viewer/viewer.js, loaded only here) in
       AG's colours. Watch only: dragging, zooming and turning move the camera, and a tap picks a building or home
       to read (the page shows it; nothing changes). The camera controls are AG's own, inside the stage (the viewer
       adds nothing to the page outside it). -->
  <div class="ag-town-stage" data-testid="town-viewer" :data-state="state">
    <div ref="mount" class="ag-town-canvas" role="img" :aria-label="label" />
    <p v-if="state === 'loading'" class="ag-town-overlay" role="status">{{ t('town.page.drawing') }}</p>
    <div v-else-if="state === 'failed'" class="ag-town-overlay" role="alert" data-testid="town-viewer-failed">
      <p>{{ t('town.page.viewerFailed') }}</p>
      <button type="button" class="btn btn-secondary" @click="remount">{{ t('town.page.retry') }}</button>
    </div>
    <div v-if="state === 'ready'" class="ag-town-camera" role="toolbar" :aria-label="t('town.camera.label')" data-testid="town-camera">
      <!-- The town moves on its own (walkers, carts, smoke), so it can be stopped (WCAG 2.2.2). -->
      <button type="button" :aria-label="moving ? t('town.camera.pause') : t('town.camera.play')" :title="moving ? t('town.camera.pause') : t('town.camera.play')" data-testid="town-motion" @click="toggleMotion">
        <Icon :name="moving ? 'pause' : 'play'" size="sm" aria-hidden="true" />
      </button>
      <button type="button" class="ag-town-camera-split" :disabled="!canZoomOut" :aria-label="t('town.camera.zoomOut')" :title="t('town.camera.zoomOut')" data-testid="town-zoom-out" @click="viewer?.zoomOut()">
        <Icon name="minus" size="sm" aria-hidden="true" />
      </button>
      <output class="ag-town-zoom" :aria-label="t('town.camera.zoom')" data-testid="town-zoom">{{ zoomText }}</output>
      <button type="button" :disabled="!canZoomIn" :aria-label="t('town.camera.zoomIn')" :title="t('town.camera.zoomIn')" data-testid="town-zoom-in" @click="viewer?.zoomIn()">
        <Icon name="plus" size="sm" aria-hidden="true" />
      </button>
      <button type="button" class="ag-town-camera-split" :aria-label="t('town.camera.turnLeft')" :title="t('town.camera.turnLeft')" data-testid="town-turn-left" @click="viewer?.turn(-1)">
        <Icon name="turnLeft" size="sm" aria-hidden="true" />
      </button>
      <button type="button" :aria-label="t('town.camera.turnRight')" :title="t('town.camera.turnRight')" data-testid="town-turn-right" @click="viewer?.turn(1)">
        <Icon name="turnRight" size="sm" aria-hidden="true" />
      </button>
      <button type="button" :aria-label="t('town.camera.overview')" :title="t('town.camera.overview')" data-testid="town-overview" @click="viewer?.overview()">
        <Icon name="expand" size="sm" aria-hidden="true" />
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'
import type { TownJourney, TownOrderEdit, TownWeatherDay } from '@/api/town'
import { loadViewer, townLook, zoomFactorText, type TownCamera, type TownInspection, type TownTool, type TownViewer, type TownViewerJourney } from './town'

const props = defineProps<{
  /** The town's save file (JSON text). A newer one replaces the town in place, keeping the camera. */
  save: string
  locale: 'zh' | 'en'
  label: string
  /** Today's weather, drawn over the town: rain, snow, frost, haze. */
  weather?: TownWeatherDay | null
  /** The town's shipments by water and air, played by the craft at its quay and airfield. */
  journeys?: TownJourney[] | null
}>()
/** The page's shipments as the stage plays them. */
const staged = (): TownViewerJourney[] => (props.journeys ?? []).flatMap((j) => {
  const departsAt = Date.parse(j.departsAt), arrivesAt = Date.parse(j.arrivesAt)
  if (!Number.isFinite(departsAt) || !Number.isFinite(arrivesAt) || !Number.isFinite(j.bearing)) return []
  const movesAt = j.movesAt ? Date.parse(j.movesAt) : NaN, movedAt = j.movedAt ? Date.parse(j.movedAt) : NaN
  return [{ id: j.id, mode: j.mode === 'air' ? 'air' : 'water', out: j.out, departsAt, arrivesAt, bearing: j.bearing, ...(j.vessel ? { craft: j.vessel } : {}),
    ...(Number.isFinite(movesAt) && Number.isFinite(movedAt) ? { movesAt, movedAt } : {}) }]
})
const emit = defineEmits<{ ready: []; error: [error: Error]; inspect: [inspection: TownInspection | null]; edit: [edit: TownOrderEdit] }>()
const { t } = useI18n()
const mount = ref<HTMLElement | null>(null)
const state = ref<'loading' | 'ready' | 'failed'>('loading')
const camera = ref<TownCamera | null>(null)
/** Whether the town's life plays. Starts paused for a visitor who asked for less motion; a remount keeps the choice. */
const moving = ref(!(typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches))
let viewer: TownViewer | null = null
let generation = 0

/** A step's worth of room, so a zoom that the viewer clamped exactly at its limit reads as at the limit. */
const EDGE = 0.001
const zoomText = computed(() => (camera.value ? `${zoomFactorText(camera.value.zoom)}×` : '—'))
const canZoomIn = computed(() => Boolean(camera.value && camera.value.zoom < camera.value.maxZoom - EDGE))
const canZoomOut = computed(() => Boolean(camera.value && camera.value.zoom > camera.value.minZoom + EDGE))

/** Read through a call: onReady can fire while mountTown is still resolving. */
const drawn = () => state.value === 'ready'

const fail = (error: unknown) => {
  state.value = 'failed'
  emit('error', error instanceof Error ? error : new Error(String(error)))
}

async function start() {
  const run = ++generation
  state.value = 'loading'
  camera.value = null
  try {
    const module = await loadViewer()
    if (run !== generation || !mount.value) return
    const next = await module.mountTown(mount.value, {
      save: props.save,
      locale: props.locale,
      speed: moving.value ? 1 : 0,
      weather: props.weather ?? null,
      journeys: staged(),
      ...townLook(),
      onReady: () => {
        if (run !== generation) return
        state.value = 'ready'
        if (viewer) camera.value = viewer.camera()
        emit('ready')
      },
      onError: fail,
      onCamera: (now) => {
        if (run === generation) camera.value = { ...now }
      },
      onInspect: (reading) => {
        if (run === generation) emit('inspect', reading)
      },
      // 施工: what the gestures make with a tool in hand goes to the page as an order.
      onEdit: (edit) => {
        if (run === generation) emit('edit', edit)
      },
    })
    if (run !== generation) next.destroy()
    else {
      viewer = next
      // The first frame may have come before mountTown resolved.
      if (drawn()) camera.value = next.camera()
    }
  } catch (error) {
    if (run === generation) fail(error)
  }
}

function stop() {
  ++generation
  viewer?.destroy()
  viewer = null
  // A new mount starts with nothing picked.
  emit('inspect', null)
}

function remount() {
  stop()
  void start()
}

function toggleMotion() {
  moving.value = !moving.value
  viewer?.setSpeed(moving.value ? 1 : 0)
}

// A new day's weather (or a change in it) reaches the stage without a remount.
watch(() => (props.weather ? `${props.weather.day}:${props.weather.sky}:${props.weather.spell}:${props.weather.typhoon}` : ''), () => {
  viewer?.setWeather?.(props.weather ?? null)
})

// New shipments reach the stage without a remount.
watch(() => (props.journeys ?? []).map((j) => `${j.id}:${j.departsAt}:${j.arrivesAt}:${j.movesAt ?? ''}:${j.movedAt ?? ''}:${j.vessel ?? ''}`).join(','), () => {
  viewer?.setJourneys?.(staged())
})

/** Plays a shipment's departure or arrival on the stage now (the page's "watch" control). */
const replay = (id: string, part: 'departure' | 'arrival') => viewer?.replayJourney?.(id, part) ?? false

watch(() => props.save, (save) => {
  if (!viewer || !save) return
  try {
    viewer.setSave(save)
  } catch (error) {
    fail(error)
  }
})

// The look is read at mount (AG's paper on a light page, the viewer's dusk on a dark one), so a theme switch
// draws the town again: destroy, then a new mount. The camera starts over; pause stays as chosen.
let theme: MutationObserver | null = null
let dark = false

onMounted(() => {
  dark = document.documentElement.classList.contains('dark')
  theme = new MutationObserver(() => {
    const now = document.documentElement.classList.contains('dark')
    if (now === dark) return
    dark = now
    remount()
  })
  theme.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })
  void start()
})
onBeforeUnmount(() => {
  theme?.disconnect()
  stop()
})

defineExpose({
  overview: () => viewer?.overview(),
  picture: (width: number, height: number, type?: 'image/jpeg' | 'image/png', quality?: number, frame?: 'camera' | 'overview') =>
    viewer ? viewer.picture(width, height, type, quality, frame) : Promise.reject(new Error('The town is not drawn yet')),
  ready: () => state.value === 'ready',
  /** The whole town's figures now; null before the town is drawn (or from an older viewer). */
  ledger: () => (state.value === 'ready' ? viewer?.ledger?.() ?? null : null),
  policy: () => (state.value === 'ready' ? viewer?.policy?.() ?? null : null),
  select: (id: number | null) => viewer?.select?.(id),
  /** Plays a shipment's departure or arrival now; false when the town has no craft for it. */
  replay,
  /** 施工: a tool in hand (null: back to looking). */
  setTool: (tool: TownTool | null) => viewer?.setTool?.(tool),
  /** Orders sent and not yet answered, drawn as ghosts where they will stand. */
  setPending: (orders: ReadonlyArray<TownOrderEdit>) => viewer?.setPending?.(orders),
  /** The kinds a player may build, and the town's trade line now. */
  palette: () => (state.value === 'ready' ? viewer?.palette?.() ?? [] : []),
  trade: () => (state.value === 'ready' ? viewer?.trade?.() ?? null : null),
})
</script>
