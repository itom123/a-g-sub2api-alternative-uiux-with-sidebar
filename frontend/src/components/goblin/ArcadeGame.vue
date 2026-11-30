<template>
  <section class="arcade" aria-labelledby="arcade-title">
    <div class="arcade-mast">
      <h1 id="arcade-title">Pac-Man</h1>
      <div class="mast-actions">
          <div v-if="phase === 'ready' || phase === 'over'" class="entry-controls">
            <button class="btn btn-primary" :disabled="starting || saving" @click="start">
              {{ starting ? t('arcade.starting') : phase === 'over' ? t('arcade.again') : t('arcade.play') }}
            </button>
          </div>
          <div v-else class="entry-controls">
            <button class="btn btn-primary" @click="togglePause">{{ phase === 'active' ? t('arcade.pause') : t('arcade.resume') }}</button>
            <button v-if="phase === 'paused' && moves.length" class="btn btn-secondary" @click="finish">{{ t('arcade.bank') }}</button>
          </div>
      </div>
      <div class="score-strip">
        <div><span>{{ t('arcade.score') }}</span><strong>{{ String(game.points).padStart(5, '0') }}</strong></div>
        <div><span>{{ t('arcade.lives') }}</span><span class="lives" :aria-label="String(game.lives)">
          <i v-for="n in 3" :key="n" :class="{ lost: n > game.lives }" aria-hidden="true" />
        </span></div>
      </div>
    </div>
    <div class="arcade-layout">
      <div class="cabinet">
        <div ref="board" tabindex="0" class="playfield" role="region" :aria-label="t('arcade.board')" aria-describedby="arcade-controls"
          @keydown="key" @touchstart.passive="touchStart" @touchend="touchEnd">
          <canvas ref="canvas" :style="{ aspectRatio: boardWidth + ' / ' + boardHeight }" :aria-label="t('arcade.board')"></canvas>
          <span v-if="phase === 'paused' || phase === 'over'" class="board-message">
            {{ phase === 'paused' ? t('arcade.paused') : game.remaining ? t('arcade.over') : t('arcade.cleared') }}
          </span>
        </div>
        <div class="game-controls">
          <p id="arcade-controls">{{ t('arcade.controls') }}</p>
        </div>
        <div class="direction-pad" :aria-label="t('arcade.board')">
          <button v-for="d in directions" :key="d[0]" class="btn btn-secondary" :aria-label="t('arcade.' + d[0])"
            :disabled="phase !== 'active'" @click="steer(d[0])">{{ d[1] }}</button>
        </div>
        <p v-if="status" class="arcade-feedback" role="status">{{ t('arcade.' + status) }}
          <button v-if="saveFailed" class="quiet-link" @click="publish">{{ t('arcade.retry') }}</button>
        </p>
      </div>
      <aside class="arcade-side" aria-labelledby="ranks-title">
        <div class="rank-heading"><h2 id="ranks-title">{{ t('arcade.ranks') }}</h2>
          <button class="rank-refresh" :aria-label="t('arcade.refresh')" :title="t('arcade.refresh')" :disabled="loading || changingAlias" @click="load(page)">
            <Icon name="refresh" size="sm" />
          </button>
        </div>
        <p class="rank-intro">{{ t('arcade.best') }}</p>
        <label class="alias-picker">
          {{ t('arcade.aliasLabel') }}
          <select :value="selectedAlias" :disabled="!scores?.aliases?.length || changingAlias || loading" @change="changeAlias">
            <option value="">{{ t('arcade.anonymous') }}</option>
            <option v-for="alias in scores?.aliases" :key="alias" :value="alias">{{ alias }}</option>
          </select>
        </label>
        <p v-if="aliasError" role="status" class="arcade-feedback">{{ t('arcade.aliasFailed') }}</p>
        <table class="score-table">
          <thead><tr><th scope="col">#</th><th scope="col">{{ t('arcade.player') }}</th><th scope="col">{{ t('arcade.score') }}</th></tr></thead>
          <tbody>
            <tr v-for="row in scores?.entries" :key="row.rank" :class="{ current: row.rank === scores?.mine?.rank }">
              <td>{{ String(row.rank).padStart(2, '0') }}</td>
              <td>{{ scores?.aliases?.includes(row.name) ? row.name : t('arcade.anonymous') }}</td><td>{{ row.score.toLocaleString() }}</td>
            </tr>
            <tr v-if="!scores?.entries.length"><td colspan="3" class="rank-empty">
              {{ loading ? t('arcade.loading') : loadFailed ? t('arcade.unavailable') : t('arcade.empty') }}
            </td></tr>
          </tbody>
        </table>
        <p v-if="loadFailed && scores?.entries.length" role="status">{{ t('arcade.unavailable') }}</p>
        <p v-if="scores?.mine" class="personal">{{ t('arcade.personal', { rank: scores.mine.rank, score: scores.mine.score }) }}</p>
        <div v-if="scores && scores.total > 10" class="page-controls">
          <button :disabled="page <= 1 || loading" @click="load(page - 1)">{{ t('arcade.prev') }}</button>
          <span>{{ page }} / {{ Math.ceil(scores.total / 10) }}</span>
          <button :disabled="page * 10 >= scores.total || loading" @click="load(page + 1)">{{ t('arcade.next') }}</button>
        </div>
        <div class="field-guide">
          <h3>{{ t('arcade.guide') }}</h3>
          <p>{{ t('arcade.rules') }}</p>
          <ul><li v-for="item in legend" :key="item.key">
            <span class="legend-icon" :class="'legend-' + item.key" aria-hidden="true">{{ item.symbol }}</span>
            <span>{{ t('arcade.' + item.key) }}</span><b>+{{ item.points }}</b>
          </li></ul>
        </div>
      </aside>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, triggerRef } from 'vue'
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'
import { course, finished, newGame, step, type Direction } from '@/features/arcade/game'
import { boardHeight, boardWidth, drawBoard } from '@/features/arcade/board'
import { rankings, saveRun, setAlias, startRun, type Rankings } from '@/features/arcade/api'

const { t } = useI18n()
const game = shallowRef(newGame())
const phase = ref<'ready' | 'active' | 'paused' | 'over'>('ready')
const canvas = ref<HTMLCanvasElement>()
const board = ref<HTMLElement>()
const scores = ref<Rankings>()
const page = ref(1)
const loading = ref(false), loadFailed = ref(false)
const starting = ref(false), saving = ref(false), saveFailed = ref(false)
const message = ref('')
const status = computed(() => saving.value ? 'saving' : message.value)
const changingAlias = ref(false)
const aliasError = ref(false)
const selectedAlias = computed(() => scores.value?.aliases?.includes(scores.value.my_name) ? scores.value.my_name : '')
const directions = [['L','←'], ['U','↑'], ['D','↓'], ['R','→']] as const
const legend = [{ key: 'dot', symbol: '•', points: 10 }, { key: 'power', symbol: '●', points: 50 }, { key: 'ghost', symbol: 'ᗣ', points: 200 }]
let wanted: Direction = 'L', moves = '', token = ''
let timer: ReturnType<typeof setInterval> | undefined
let resize: ResizeObserver | undefined
let disposed = false, request = 0
let touchX = 0, touchY = 0
function paint() {
  if (canvas.value) drawBoard(canvas.value, game.value, window.matchMedia('(prefers-reduced-motion: reduce)').matches)
}
async function load(target: number) {
  const serial = ++request
  loading.value = true
  try {
    const result = await rankings(target)
    if (serial !== request || disposed) return
    scores.value = result; page.value = target; loadFailed.value = false; aliasError.value = false
  } catch { if (serial === request) loadFailed.value = true }
  finally { if (serial === request) loading.value = false }
}
async function changeAlias(event: Event) {
  const select = event.target as HTMLSelectElement
  const alias = select.value
  const previous = scores.value
  if (!previous || changingAlias.value) return
  changingAlias.value = true
  aliasError.value = false
  try {
    const name = await setAlias(alias)
    if (disposed) return
    previous.my_name = name
    if (previous.mine) {
      previous.mine.name = name
      const row = previous.entries.find(entry => entry.rank === previous.mine?.rank)
      if (row) row.name = name
    }
    await load(page.value)
  } catch {
    select.value = selectedAlias.value
    aliasError.value = true
  } finally { changingAlias.value = false }
}
function halt() { clearInterval(timer); timer = undefined }
function run() {
  halt()
  phase.value = 'active'
  void nextTick(() => board.value?.focus({ preventScroll: true }))
  timer = setInterval(() => {
    moves += wanted
    const lives = game.value.lives
    step(game.value, wanted)
    if (lives !== game.value.lives) wanted = 'L'
    triggerRef(game); paint()
    if (finished(game.value)) finish()
  }, course.tickMs)
}
async function start() {
  if (starting.value || saving.value) return
  starting.value = true; message.value = ''
  try {
    token = await startRun()
    if (disposed) return
    saveFailed.value = false
    game.value = newGame(); moves = ''; wanted = 'L'
    if (document.hidden) phase.value = 'paused'
    else run()
    paint()
  } catch { message.value = 'startFailed' }
  finally { starting.value = false }
}
function pause() { if (phase.value === 'active') { halt(); phase.value = 'paused' } }
function togglePause() { if (phase.value === 'paused') run(); else pause() }
function finish() { halt(); phase.value = 'over'; void publish() }
async function publish() {
  if (saving.value) return
  saving.value = true; saveFailed.value = false
  try { await saveRun(token, moves); message.value = 'saved'; await load(1) }
  catch { message.value = 'saveFailed'; saveFailed.value = true }
  finally { saving.value = false }
}
function steer(d: Direction) { if (phase.value === 'active') wanted = d }
function key(e: KeyboardEvent) {
  if (phase.value !== 'active' && phase.value !== 'paused') return
  const keys: Record<string, Direction> = { ArrowUp:'U', w:'U', ArrowLeft:'L', a:'L', ArrowDown:'D', s:'D', ArrowRight:'R', d:'R' }
  if (keys[e.key]) { e.preventDefault(); steer(keys[e.key]) }
  if (e.code === 'Space' || e.key === 'Escape') { e.preventDefault(); if (!e.repeat) togglePause() }
}
function touchStart(e: TouchEvent) {
  touchX = e.changedTouches[0].clientX; touchY = e.changedTouches[0].clientY
}
function touchEnd(e: TouchEvent) {
  const dx = e.changedTouches[0].clientX - touchX, dy = e.changedTouches[0].clientY - touchY
  if (Math.max(Math.abs(dx), Math.abs(dy)) < 12) return
  steer(Math.abs(dx) > Math.abs(dy) ? dx > 0 ? 'R' : 'L' : dy > 0 ? 'D' : 'U')
}
function visibility() { if (document.hidden) pause() }
onMounted(() => {
  void load(1); paint()
  resize = new ResizeObserver(paint)
  if (canvas.value) resize.observe(canvas.value)
  document.addEventListener('visibilitychange', visibility)
  window.addEventListener('blur', pause)
})
onBeforeUnmount(() => {
  disposed = true; halt(); resize?.disconnect()
  document.removeEventListener('visibilitychange', visibility); window.removeEventListener('blur', pause)
})
</script>

<style scoped>
.arcade { padding: 28px 0 32px; }
.arcade-mast { display:flex; align-items:flex-end; justify-content:space-between; gap:16px; margin-bottom:22px; }
.arcade-mast h1 { margin:0; font-size:clamp(50px,6.5vw,94px); font-weight:650; letter-spacing:-.065em; line-height:.98; }
.mast-actions { margin-right:auto; align-self:flex-end; padding-bottom:3px; }
.score-strip { display:flex; gap:clamp(18px,3vw,44px); align-items:flex-end; }
.score-strip > div { display:grid; gap:3px; }
.score-strip > div > span:first-child { font-size:14px; }
.score-strip strong { font-size:clamp(22px,2.5vw,38px); font-weight:550; letter-spacing:.04em; line-height:1; }
.lives { display:flex; align-items:center; gap:4px; min-height:clamp(22px,2.5vw,38px); }
.lives i { display:block; width:17px; height:17px; background:var(--ag-ink); clip-path:polygon(100% 14%,51% 50%,100% 86%,76% 96%,50% 100%,23% 93%,6% 72%,0 50%,6% 26%,23% 7%,49% 0,76% 4%); }
.lives .lost { opacity:.18; }
.arcade-layout { display:grid; grid-template-columns:minmax(0,1.85fr) minmax(250px,.85fr); gap:clamp(28px,4vw,64px); align-items:start; }
.playfield { position:relative; background:#000; border:1px solid var(--ag-rule); padding:clamp(5px,1vw,14px); touch-action:pan-y; }
.playfield:focus { touch-action:none; }
.playfield canvas { width:100%; display:block; }
.board-message { position:absolute; top:48%; left:50%; transform:translate(-50%,-50%); padding:8px 24px; text-align:center; background:var(--ag-paper); border:1px solid; font-weight:700; font-size:clamp(18px,3vw,32px); white-space:nowrap; }
.game-controls { border-bottom:1px solid; display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:10px 18px; padding:12px 0; }
.entry-controls,.page-controls { display:flex; align-items:center; gap:8px; }
.game-controls p,.rank-intro,.field-guide p,.arcade-feedback,.personal { font-size:14px; line-height:1.5; }
.alias-picker { display:flex; flex-wrap:wrap; align-items:center; gap:8px 12px; margin:0 0 14px; font-size:14px; }
.alias-picker select { border:1px solid; background:var(--ag-paper); padding:6px 9px; min-height:40px; max-width:100%; font:inherit; }
.entry-controls .btn { min-height:40px; }
.arcade-side h2 { margin:0; font-size:clamp(26px,2.7vw,42px); font-weight:600; letter-spacing:-.045em; line-height:1.15; }
.rank-heading { display:flex; align-items:center; justify-content:space-between; gap:8px; border-top:3px solid; padding-top:15px; }
.rank-refresh { width:40px; height:40px; display:grid; place-items:center; }
.rank-intro { margin:5px 0 18px; }
.score-table { width:100%; border-collapse:collapse; font-size:16px; }
.score-table :is(th,td) { text-align:left; padding:8px 4px; border-bottom:1px solid; }
.score-table th { font-size:13px; font-weight:500; }
.score-table th:first-child,.score-table td:first-child { padding-left:0; }
.score-table th:last-child,.score-table td:last-child { text-align:right; padding-right:0; }
.score-table .current td,.personal { font-weight:650; }
.score-table .rank-empty { text-align:left!important; padding:18px 0; font-size:14px; }
.page-controls { justify-content:space-between; margin-top:12px; font-size:14px; }
.quiet-link,.page-controls button { text-decoration:underline; text-underline-offset:3px; }
.arcade-feedback,.personal { margin:10px 0 0; }
.field-guide { margin-top:clamp(28px,4vw,54px); }
.field-guide h3 { font-size:22px; font-weight:600; letter-spacing:-.025em; margin:0 0 6px; }
.field-guide ul { list-style:none; padding:0; margin:14px 0 0; }
.field-guide li { display:flex; gap:10px; align-items:center; font-size:14px; padding:3px 0; }
.field-guide b { margin-left:auto; font-weight:550; }
.legend-icon { width:20px; text-align:center; font-size:19px; line-height:1; }
.direction-pad { display:none; }
@media (pointer:coarse), (max-width:740px) {
  .direction-pad { display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:5px; margin-top:8px; }
  .direction-pad button { min-height:44px; font-size:22px; }
}
@media (max-width:740px) {
  .arcade { padding-top:22px; }
  .arcade-mast { display:grid; grid-template-columns:1fr auto; gap:12px; margin-bottom:12px; }
  .mast-actions { grid-row:2; grid-column:1/-1; padding:0; }
  .score-strip { grid-column:2; grid-row:1; }
  .arcade-layout { grid-template-columns:1fr; gap:30px; }
  .arcade-side { min-width:0; }
  .game-controls { gap:8px; }
  .score-strip { gap:12px; }
  .lives i { width:12px; height:12px; }
  .score-strip > div > span:first-child { font-size:12px; }
  .rank-heading { padding-top:12px; }
}
@media (max-width:380px) { .arcade-mast h1 { font-size:43px; } }
</style>
