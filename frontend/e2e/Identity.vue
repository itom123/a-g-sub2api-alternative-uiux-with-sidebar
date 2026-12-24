<!-- The AG_> visual identity, sheet by sheet (1280 x 720 each). Values are read from the page itself (getComputedStyle),
     so a changed token changes the sheet. Printed by tools/identity.mjs; words: docs/fork/AG-VISUAL-IDENTITY.md. -->
<template>
  <main class="id-book">
    <article v-for="(sheet, index) in sheets" :key="sheet.key" class="id-sheet" :class="{ dark: sheet.dark }" :data-zone="sheet.zone" :data-sheet="sheet.key">
      <header class="id-head">
        <span><AgGlitchMark class="id-head-mark" /></span>
        <h2>{{ sheet.title }}</h2>
        <span>{{ String(index + 1).padStart(2, '0') }}</span>
      </header>

      <section v-if="sheet.key === 'cover'" class="id-cover">
        <svg :viewBox="`0 0 ${AG_MARK_WIDTH} ${AG_MARK_HEIGHT}`" class="id-cover-mark" aria-label="AG"><path :d="AG_MARK_A" /><path :d="AG_MARK_G" /></svg>
        <p class="id-cover-word">AG<i>_</i>&gt;</p>
        <p class="id-cover-line">Ink on paper. One axis. Space says what belongs together.</p>
      </section>

      <section v-else-if="sheet.key === 'idea'" class="id-three">
        <div v-for="idea in ideas" :key="idea.name"><h3>{{ idea.name }}</h3><p>{{ idea.text }}</p></div>
      </section>

      <section v-else-if="sheet.key === 'mark'" class="id-body">
        <div class="ag-frame"><div class="ag-rooms" style="--ag-rooms: 3">
          <div class="id-plate"><svg :viewBox="markBox" class="id-mark"><path :d="AG_MARK_A" /><path :d="AG_MARK_G" /></svg></div>
          <div class="id-plate id-invert"><svg :viewBox="markBox" class="id-mark"><path :d="AG_MARK_A" /><path :d="AG_MARK_G" /></svg></div>
          <div class="id-plate"><p class="id-wordmark">AG<i>_</i>&gt;</p></div>
        </div></div>
        <div class="id-notes">
          <p><strong>The mark</strong> The A and the g of AG STUDIO, from the owner's master file. Never redrawn, never in a tile.</p>
          <p><strong>On ink</strong> Paper on ink, or ink on paper. No third colour, no shadow, no outline.</p>
          <p><strong>The wordmark</strong> A prompt that waits. The cursor takes the colour of the zone you are in; on public pages it is ink.</p>
        </div>
      </section>

      <section v-else-if="sheet.key === 'colour'" class="id-body">
        <div class="ag-frame"><div class="ag-rooms" style="--ag-rooms: 4">
          <div v-for="swatch in inks" :key="swatch.token" class="id-swatch"><i :style="{ background: `var(${swatch.token})` }" /><strong>{{ swatch.name }}</strong><code>{{ hex(swatch.token) }}</code><p>{{ swatch.use }}</p></div>
        </div></div>
        <div class="ag-frame"><div class="ag-rooms" style="--ag-rooms: 4">
          <div v-for="swatch in zones" :key="swatch.token" class="id-swatch"><i :style="{ background: `var(${swatch.token})` }" /><strong>{{ swatch.name }}</strong><code>{{ hex(swatch.token) }}</code><p>{{ swatch.use }}</p></div>
        </div></div>
      </section>

      <section v-else-if="sheet.key === 'signals'" class="id-body">
        <div class="ag-frame"><div class="ag-rooms" style="--ag-rooms: 3">
          <div v-for="signal in signals" :key="signal.token" class="id-swatch"><i :style="{ background: `var(${signal.token})` }" /><span class="badge" :class="signal.badge">{{ signal.word }}</span><code>{{ hex(signal.token) }}</code><p>{{ signal.use }}</p></div>
        </div></div>
        <div class="id-notes">
          <p><strong>Ink acts</strong> Everything that can be read or pressed is ink.</p>
          <p><strong>Zone inks guide</strong> A square, a bar, a line in a chart. Never a word, never a button.</p>
          <p><strong>Signals alert</strong> Always a mark and a word, only where somebody must act.</p>
        </div>
      </section>

      <section v-else-if="sheet.key === 'type'" class="id-body">
        <table class="id-type"><tbody>
          <tr v-for="role in roles" :key="role.key"><th>{{ role.key }}</th><td><code>{{ size(role.key) }}</code></td><td>{{ role.weight }}</td><td :style="{ fontSize: `var(--ag-type-${role.key})`, lineHeight: `var(--ag-lead-${role.key})`, fontWeight: role.weight }">{{ role.sample }}</td><td>{{ role.use }}</td></tr>
        </tbody></table>
      </section>

      <section v-else-if="sheet.key === 'space'" class="id-body">
        <table class="id-type id-space"><tbody>
          <tr v-for="step in steps" :key="step.token"><th>{{ step.token.replace('--ag-', '') }}</th><td><code>{{ px(step.token) }}</code></td><td><i :style="{ width: `var(${step.token})` }" /></td><td>{{ step.use }}</td></tr>
        </tbody></table>
      </section>

      <section v-else-if="sheet.key === 'relations'" class="id-body id-relations" :data-zone="'observe'">
        <div class="id-page">
          <div class="ag-title-card"><div class="ag-title-side" /><h2>Usage</h2><div class="ag-title-side" /></div>
          <b data-gap="group">16</b>
          <div class="ag-frame"><dl class="ag-rooms ag-figures" style="--ag-rooms: 4"><div v-for="figure in figures" :key="figure[0]"><dt>{{ figure[0] }}</dt><dd>{{ figure[1] }}</dd></div></dl></div>
          <b data-gap="section">32</b>
          <div class="ag-frame"><div class="ag-rooms"><div class="id-room" /><div class="id-room" /></div></div>
          <b data-gap="part">48</b>
          <div class="ag-title-card"><div class="ag-title-side" /><h2>Records</h2><div class="ag-title-side" /></div>
        </div>
        <div class="id-notes id-notes-tall">
          <p v-for="relation in relations" :key="relation[0]"><strong>{{ relation[0] }}</strong> {{ relation[1] }}</p>
        </div>
      </section>

      <section v-else-if="sheet.key === 'composition'" class="id-body">
        <div class="id-plans">
          <figure v-for="plan in plans" :key="plan.name"><div class="id-plan"><i v-for="(row, r) in plan.rows" :key="r" :data-kind="row[0]"><b v-for="n in Number(row[1])" :key="n" /></i></div><figcaption><strong>{{ plan.name }}</strong> {{ plan.text }}</figcaption></figure>
        </div>
      </section>

      <section v-else-if="sheet.key === 'controls'" class="id-body id-controls">
        <div class="ag-frame"><div class="ag-rooms" style="--ag-rooms: 3">
          <div class="id-cell"><button class="btn btn-primary">Create key</button><button class="btn btn-secondary">Cancel</button><button class="btn btn-danger">Delete key</button><button class="btn btn-secondary" disabled>Save</button></div>
          <div class="id-cell"><Input id="id-a" model-value="Studio key" label="Name" /><Input id="id-b" model-value="0" label="Limit" error="Enter an amount above 0." /></div>
          <div class="id-cell"><Select model-value="a" :options="[{ value: 'a', label: 'All groups' }]" aria-label="Group" /><div class="id-line"><Toggle :model-value="true" compact aria-label="On" /><Toggle :model-value="false" compact aria-label="Off" /><input type="checkbox" checked aria-label="Chosen"><input type="checkbox" aria-label="Not chosen"></div><div class="ag-segmented"><button aria-pressed="true">Day</button><button aria-pressed="false">Week</button><button aria-pressed="false">Month</button></div></div>
        </div></div>
        <div class="ag-frame"><div class="ag-rooms" style="--ag-rooms: 4"><div v-for="state in states" :key="state[0]" class="id-swatch id-state"><strong>{{ state[0] }}</strong><p>{{ state[1] }}</p></div></div></div>
      </section>

      <section v-else-if="sheet.key === 'icons'" class="id-body">
        <div class="ag-frame"><div class="ag-rooms id-icons" style="--ag-rooms: 8"><div v-for="name in icons" :key="name"><Icon :name="name" size="lg" /><code>{{ name }}</code></div></div></div>
        <div class="id-notes"><p><strong>One frame</strong> 24 units, square caps, mitred joins, a stroke of 1.5.</p><p><strong>Two sizes</strong> 16px beside words of 14px, 20px beside words of 16px and in the header.</p><p><strong>Only when it works</strong> An icon acts, or tells a state. A title has no ornament.</p></div>
      </section>

      <section v-else-if="sheet.key === 'data'" class="id-body" data-zone="observe">
        <div class="ag-frame"><div class="ag-rooms">
          <div class="id-chart"><h3>Spending</h3><svg viewBox="0 0 640 280"><path v-for="y in [40, 100, 160]" :key="y" :d="`M0 ${y}H640`" class="id-grid" /><path d="M0 220H640" class="id-axis" /><path v-for="(line, i) in lines" :key="i" :d="line.d" fill="none" stroke-width="2" :stroke="`var(--ag-series-${i + 1})`" :stroke-dasharray="line.dash" /></svg></div>
          <div class="id-chart"><h3>Where it went</h3><ul class="id-bars"><li v-for="(bar, i) in bars" :key="bar[0]"><span>{{ bar[0] }}</span><strong>{{ bar[1] }}%</strong><i><b :style="{ width: `${bar[1]}%`, background: `var(--ag-series-${i + 1})` }" /></i></li></ul></div>
        </div></div>
        <div class="id-notes"><p><strong>Fixed order</strong> Purple, orange, teal, coral. A fifth series is ink.</p><p><strong>Two channels</strong> Every colour also has a dash or a pattern, and its value in words.</p><p><strong>One time, one line</strong> Charts of one time stand one above the other.</p></div>
      </section>

      <section v-else-if="sheet.key === 'words'" class="id-three">
        <div v-for="word in words" :key="word.name"><h3>{{ word.name }}</h3><p v-for="line in word.lines" :key="line">{{ line }}</p></div>
      </section>

      <section v-else-if="sheet.key === 'motion'" class="id-body">
        <table class="id-type id-space"><tbody><tr v-for="time in times" :key="time.token"><th>{{ time.token.replace('--ag-', '') }}</th><td><code>{{ raw(time.token) }}</code></td><td><i :style="{ width: `calc(${parseInt(raw(time.token))} * 0.6px)` }" /></td><td>{{ time.use }}</td></tr></tbody></table>
        <div class="id-notes"><p><strong>The glitch</strong> The mark slips, blinks and turns into signs for half a second, every four to seven seconds. Only the mark does this.</p><p><strong>Nothing else moves</strong> A control changes its surface. It never grows, lifts or fades.</p><p><strong>Rest</strong> Who asks for less motion gets none.</p></div>
      </section>

      <section v-else-if="sheet.key === 'globe'" class="id-globe">
        <NetworkGlobe />
        <p>Twelve thousand dots, one a degree. Six cities. Signs that read the land from pole to pole. It turns, and it glitches with the mark.</p>
      </section>

      <section v-else-if="sheet.src" class="id-shot"><img :src="sheet.src" alt=""></section>

      <section v-else-if="sheet.key === 'sources'" class="id-body">
        <table class="id-type id-sources"><thead><tr><th>Part</th><td>Carbon</td><td>Atlassian</td><td>AG_&gt;</td></tr></thead><tbody><tr v-for="row in sources" :key="row[0]"><th>{{ row[0] }}</th><td v-for="cell in row.slice(1)" :key="cell">{{ cell }}</td></tr></tbody></table>
      </section>
    </article>
  </main>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import AgGlitchMark from '@/components/brand/AgGlitchMark.vue'
import { AG_MARK_A, AG_MARK_G, AG_MARK_HEIGHT, AG_MARK_WIDTH } from '@/components/brand/agMark'
import NetworkGlobe from '@/components/home/NetworkGlobe.vue'
import Icon from '@/components/icons/Icon.vue'
import Input from '@/components/common/Input.vue'
import Select from '@/components/common/Select.vue'
import Toggle from '@/components/common/Toggle.vue'
import tokens from '@/styles/ag-tokens.css?raw'

const markBox = `0 0 ${AG_MARK_WIDTH} ${AG_MARK_HEIGHT}`
// The values are read again when the theme changes: each book prints the codes of the colours it shows.
const read = ref(0)
onMounted(() => {
  read.value++
  new MutationObserver(() => { read.value++ }).observe(document.documentElement, { attributeFilter: ['class'] })
})
/** As written in the token file: a computed time is 0 for a reader who asks for less motion. */
const raw = (token: string) => tokens.match(new RegExp(`${token}:\\s*([^;]+);`))?.[1] ?? ''
function resolved(token: string, property: 'width' | 'color') {
  void read.value
  const probe = document.createElement('i')
  probe.style.cssText = `position:absolute;${property}:var(${token}) !important`
  document.body.append(probe)
  const value = getComputedStyle(probe)[property]
  probe.remove()
  return value
}
const px = (token: string) => resolved(token, 'width')
const size = (role: string) => `${parseFloat(raw(`--ag-type-${role}`))}/${parseFloat(raw(`--ag-lead-${role}`))}`
function hex(token: string) {
  const color = resolved(token, 'color')
  const parts = (color.match(/\d*\.?\d+/g) ?? []).slice(0, 3).map(Number)
  return `#${parts.map((part) => Math.round(color.startsWith('color(') ? part * 255 : part).toString(16).padStart(2, '0')).join('')}`
}

const shot = (name: string) => `/e2e/identity-shots/${name}.png`
const sheets = [
  { key: 'cover', title: 'Visual identity', zone: 'core' },
  { key: 'idea', title: 'The idea', zone: 'core' },
  { key: 'mark', title: 'Mark and wordmark', zone: 'connect' },
  { key: 'colour', title: 'Colour', zone: 'core' },
  { key: 'signals', title: 'Signals', zone: 'core' },
  { key: 'type', title: 'Type', zone: 'core' },
  { key: 'space', title: 'Space', zone: 'core' },
  { key: 'relations', title: 'One relationship, one space', zone: 'core' },
  { key: 'composition', title: 'Composition', zone: 'core' },
  { key: 'controls', title: 'Controls and states', zone: 'core' },
  { key: 'icons', title: 'Icons', zone: 'core' },
  { key: 'data', title: 'Data', zone: 'observe' },
  { key: 'motion', title: 'Motion', zone: 'core' },
  { key: 'globe', title: 'The earth', zone: 'connect' },
  { key: 'words', title: 'Words', zone: 'core' },
  { key: 'shot-account', title: 'Usage and balance', zone: 'observe', src: shot('account') },
  { key: 'shot-list', title: 'A list', zone: 'connect', src: shot('list') },
  { key: 'shot-form', title: 'A form', zone: 'connect', src: shot('form') },
  { key: 'shot-dark', title: 'On ink', zone: 'observe', src: shot('dark') },
  { key: 'shot-phone', title: 'On a phone', zone: 'money', src: shot('phone') },
  { key: 'sources', title: 'Where the rules come from', zone: 'core' },
] as Array<{ key: string; title: string; zone: string; dark?: boolean; src?: string }>

const ideas = [
  { name: 'Ink on paper', text: 'Black on white, or white on black. Colour is a guest: four inks tell where you are, three signals tell what needs you.' },
  { name: 'One axis', text: 'Every page is composed on its middle line. Rooms are halves, thirds or quarters. What stands on the left has a twin on the right.' },
  { name: 'Space speaks', text: 'What belongs together touches. What is separate stands apart. The distance does the work that labels and lines did before.' },
]
const inks = [
  { token: '--ag-ink', name: 'Ink', use: 'Words, frames, main actions' },
  { token: '--ag-paper', name: 'Paper', use: 'Every surface' },
  { token: '--ag-paper-2', name: 'Paper 2', use: 'Table heads, tabs that wait' },
  { token: '--ag-wall', name: 'Wall', use: 'Lines between rooms' },
]
const zones = [
  { token: '--ag-zone-connect', name: 'Teal', use: 'Connect, Upstream' },
  { token: '--ag-zone-apps', name: 'Orange', use: 'Apps' },
  { token: '--ag-zone-observe', name: 'Purple', use: 'Usage, Monitor' },
  { token: '--ag-zone-money', name: 'Coral', use: 'Wallet, Revenue' },
]
const signals = [
  { token: '--ag-warn', badge: 'badge-warning', word: 'Near its limit', use: 'Somebody should look' },
  { token: '--ag-crit', badge: 'badge-danger', word: 'Failed', use: 'Somebody must act' },
  { token: '--ag-good', badge: 'badge-success', word: 'Healthy', use: 'Only the fill of a judged meter' },
]
const roles = [
  { key: 'display', weight: 600, sample: '¥700.00', use: 'The one main figure' },
  { key: 'hero', weight: 600, sample: 'IP 纯净度自查', use: 'A public headline' },
  { key: 'figure', weight: 600, sample: '10,482', use: 'A figure in a half' },
  { key: 'heading', weight: 600, sample: '380ms', use: 'A figure in a quarter' },
  { key: 'title', weight: 600, sample: '用量与余额', use: 'Pages, parts, dialogs' },
  { key: 'subtitle', weight: 600, sample: 'Where the money goes', use: 'Rooms and sections' },
  { key: 'body', weight: 400, sample: 'Create a key for each device. 每台设备一个密钥。', use: 'Everything that is read' },
  { key: 'caption', weight: 400, sample: 'Last use 2026/12/24 13:04', use: 'Labels, times, notes' },
]
const steps = [
  { token: '--ag-gap-help', use: 'A field and its message' },
  { token: '--ag-gap-icon', use: 'A mark and its word, a label and its field, controls of one set' },
  { token: '--ag-gap-group', use: 'A title and what it names, two sets in a row' },
  { token: '--ag-gap-field', use: 'One field and the next, the inside of a room' },
  { token: '--ag-gap-section', use: 'One section and the next, two columns of fields, the page margin' },
  { token: '--ag-gap-part', use: 'A new part with its own title' },
  { token: '--ag-size-sm', use: 'A small control' },
  { token: '--ag-size-md', use: 'A control' },
  { token: '--ag-size-lg', use: 'Tabs, table heads, rows of one line, floors' },
  { token: '--ag-size-xl', use: 'Rows of two lines, the header' },
]
const figures = [['Spend', '¥21.00'], ['Requests', '40'], ['Tokens', '10.50K'], ['Response', '380ms']]
const relations = [
  ['Touching', 'Rooms of one picture share a soft line.'],
  ['16', 'A title belongs to what it names.'],
  ['32', 'Two sections of one part.'],
  ['48', 'A new part begins.'],
]
const plans = [
  { name: 'Account', text: 'One star, then halves and quarters.', rows: [['star', 1], ['room', 2], ['title', 1], ['low', 4], ['room', 2]] },
  { name: 'List', text: 'Controls, then rows in one frame.', rows: [['tools', 3], ['tools', 2], ['rows', 1]] },
  { name: 'Form', text: 'Twin columns, buttons on the axis.', rows: [['title', 1], ['tall', 2], ['title', 1], ['room', 2], ['button', 1]] },
]
const states = [['Hover', 'The surface changes'], ['Focus', 'A ring of 2px, 2px away'], ['Chosen', 'Ink fill, or a bar in the zone ink'], ['Off', 'A soft frame, a pale word']]
const icons = ['key', 'search', 'refresh', 'plus', 'edit', 'trash', 'copy', 'download', 'upload', 'filter', 'calendar', 'bell', 'user', 'users', 'shield', 'lock', 'link', 'globe', 'server', 'database', 'cube', 'cog', 'eye', 'check'] as Array<'key'>
const lines = [{ d: 'M0 150L130 120L260 96L390 60L520 42L640 70', dash: '' }, { d: 'M0 180L130 170L260 150L390 128L520 120L640 110', dash: '8 5' }, { d: 'M0 206L130 200L260 190L390 192L520 180L640 176', dash: '3 4' }, { d: 'M0 214L130 212L260 208L390 204L520 206L640 200', dash: '12 4 3 4' }]
const bars: Array<[string, number]> = [['Studio key', 48], ['Laptop', 27], ['Research', 17], ['Phone', 8]]
const times = [
  { token: '--ag-fast-01', use: 'A control answers' },
  { token: '--ag-fast-02', use: 'A fade' },
  { token: '--ag-moderate-01', use: 'A small part opens' },
  { token: '--ag-moderate-02', use: 'A dialog, a panel, a notice' },
  { token: '--ag-slow-01', use: 'A large part' },
  { token: '--ag-slow-02', use: 'The ground dims' },
]
const words = [
  { name: 'Short', lines: ['No label that the layout already says.', 'Sentence case. 近 7 天, 30 days, ¥8,753.85.'] },
  { name: 'Exact', lines: ['A button says what happens: Create key, Delete key.', 'An error says what to do: Enter an amount above 0.'] },
  { name: 'Honest', lines: ['What costs money, deletes or gives access is said before it happens.', 'Old or missing data is never called good.'] },
]
const sources = [
  ['Space', '2 4 8 12 16 24 32 40 48 64 80 96 160', 'The same steps up to 80', 'Taken as they are'],
  ['Relations', 'Near things belong together; condensed, narrow and wide gutters', 'Similarity, proximity, order, rhythm', '1, 8, 16, 24, 32, 48'],
  ['Type', 'Productive set, 12 to 54, weights 400 and 600', 'Lines on multiples of 4', 'Carbon sizes in JetBrains Mono'],
  ['Controls', '24 32 40 48 64 80', 'Targets of 24 and more', '40, 32 in rows, 48 in bands'],
  ['Page', 'Grid of two: halves, quarters', '1296 wide, margins of 32 and 16', 'Halves, thirds, quarters on one axis'],
  ['Motion', '70 110 150 240 400 700ms', 'The same roles', 'Carbon times'],
  ['Corners', 'Square buttons, fields, dialogs; round tags', 'Round', 'Square, everywhere'],
  ['Alignment', 'From the left', 'From the left', 'Titles and figures on the axis; words in fields and lists from the left'],
]
</script>

<style scoped>
.id-book { display: grid; gap: var(--ag-space-07); justify-content: center; padding: var(--ag-space-07); background: var(--ag-paper-2); }
.id-sheet { display: grid; grid-template-rows: 64px minmax(0, 1fr); box-sizing: border-box; width: 1280px; height: 720px; overflow: hidden; border: 1px solid var(--ag-rule); background: var(--ag-paper); break-after: page; }
.id-head { display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; padding: 0 var(--ag-space-07); border-bottom: 1px solid var(--ag-rule); }
.id-head > :last-child { text-align: right; font-variant-numeric: tabular-nums; }
.id-head-mark { width: auto; height: 20px; }
.id-head > h2 { display: flex; align-items: center; gap: var(--ag-gap-group); margin: 0; font-size: var(--ag-type-title); font-weight: 600; line-height: var(--ag-lead-title); }
.id-head > h2::before, .id-head > h2::after { content: ''; width: 8px; height: 8px; background: var(--ag-zone); }
.id-body { display: flex; flex-direction: column; justify-content: center; gap: var(--ag-space-08); min-height: 0; padding: var(--ag-space-07) var(--ag-space-10); }
.id-cover { display: grid; place-content: center; justify-items: center; gap: var(--ag-space-07); }
.id-cover-mark { width: 400px; fill: currentColor; }
.id-cover-word, .id-wordmark { margin: 0; font-size: var(--ag-type-display); font-weight: 600; line-height: var(--ag-lead-display); }
:is(.id-cover-word, .id-wordmark) > i { font-style: normal; color: var(--ag-zone) !important; }
.id-cover-line { margin: 0; font-size: var(--ag-type-subtitle); line-height: var(--ag-lead-subtitle); }
.id-three { display: grid; grid-template-columns: repeat(3, 1fr); align-content: center; gap: var(--ag-space-10); padding: 0 var(--ag-space-10); text-align: center; }
.id-three h3 { margin: 0 0 var(--ag-space-06); font-size: var(--ag-type-heading); font-weight: 600; line-height: var(--ag-lead-heading); }
.id-three p { margin: 0 0 var(--ag-space-05); font-size: var(--ag-type-subtitle); line-height: var(--ag-lead-subtitle); text-wrap: balance; }
.id-plate { display: grid; place-items: center; height: 272px; }
.id-invert { background: var(--ag-ink) !important; color: var(--ag-paper) !important; }
.id-mark { width: 240px; fill: currentColor; }
.id-notes { display: grid; grid-template-columns: repeat(3, 1fr); gap: var(--ag-space-07); text-align: center; }
.id-notes p { margin: 0; text-wrap: balance; font-size: var(--ag-type-body); line-height: var(--ag-lead-body); }
.id-notes strong { display: block; margin-bottom: var(--ag-space-03); font-size: var(--ag-type-subtitle); font-weight: 600; line-height: var(--ag-lead-subtitle); }
.id-swatch { display: grid; align-content: start; justify-items: center; gap: var(--ag-space-02); padding: var(--ag-space-06); text-align: center; }
.id-swatch > i { width: 100%; height: 112px; margin-bottom: var(--ag-space-05); outline: 1px solid var(--ag-wall); }
.id-swatch > strong { font-size: var(--ag-type-subtitle); font-weight: 600; line-height: var(--ag-lead-subtitle); }
.id-swatch > p { margin: 0; color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-2-share), transparent); }
.id-state { align-content: center; min-height: 144px; }
.id-type { width: 100%; border-collapse: collapse; }
.id-type :is(th, td) { padding: var(--ag-space-03) var(--ag-space-05); border-bottom: 1px solid var(--ag-wall) !important; text-align: left; font-weight: 400; white-space: nowrap; }
.id-type th { font-weight: 600; }
.id-type tr:last-child > :is(th, td):not(#id) { border-bottom: 0 !important; }
.id-type td:last-child { text-align: right; }
.id-space i { display: block; height: 24px; background: var(--ag-ink); }
.id-sources :is(th, td) { white-space: normal; vertical-align: top; }
.id-sources td:last-child { text-align: left; font-weight: 600; }
.id-sources thead :is(th, td) { font-weight: 600; background: var(--ag-paper-2); }
.id-relations { display: grid; grid-template-columns: 1fr 1fr; align-items: center; gap: var(--ag-space-10); }
.id-page { display: grid; }
.id-page > b { display: grid; place-items: center; font-weight: 400; color: var(--ag-paper) !important; background: var(--ag-zone); }
.id-page > b[data-gap='group'] { height: var(--ag-gap-group); font-size: var(--ag-type-caption); line-height: 1; }
.id-page > b[data-gap='section'] { height: var(--ag-gap-section); }
.id-page > b[data-gap='part'] { height: var(--ag-gap-part); }
.id-room { height: 136px; }
.id-notes-tall { grid-template-columns: 1fr; gap: var(--ag-space-06); text-align: left; }
.id-plans { display: grid; grid-template-columns: repeat(3, 1fr); gap: var(--ag-space-09); }
.id-plans figure { margin: 0; text-align: center; }
.id-plans figcaption { margin-top: var(--ag-space-06); }
.id-plans figcaption strong { display: block; font-size: var(--ag-type-subtitle); font-weight: 600; line-height: var(--ag-lead-subtitle); }
.id-plan { display: flex; flex-direction: column; gap: var(--ag-space-05); height: 400px; padding: var(--ag-space-06); border: 1px solid var(--ag-wall); }
.id-plan > i { display: flex; border: 1px solid var(--ag-rule); }
.id-plan b { flex: 1; } .id-plan b + b { border-left: 1px solid var(--ag-wall) !important; }
.id-plan > [data-kind='star'] { flex: 3; outline: 1px solid var(--ag-rule); outline-offset: -8px; } .id-plan > [data-kind='room'] { flex: 2; } .id-plan > [data-kind='tall'] { flex: 3; } .id-plan > [data-kind='low'] { flex: 1; }
.id-plan > [data-kind='title'] { justify-content: center; border: 0; } .id-plan > [data-kind='title'] > b { flex: none; width: 25%; height: 8px; background: var(--ag-ink); }
.id-plan > [data-kind='tools'] { gap: var(--ag-space-03); height: 24px; border: 0; } .id-plan > [data-kind='tools'] > b { border: 1px solid var(--ag-rule) !important; }
.id-plan > [data-kind='rows'] { flex: 1; background: repeating-linear-gradient(var(--ag-paper) 0 47px, var(--ag-wall) 47px 48px); }
.id-plan > [data-kind='button'] { align-self: center; width: 25%; height: 24px; background: var(--ag-ink); }
.id-cell { display: grid; align-content: center; gap: var(--ag-space-05); min-height: 264px; padding: var(--ag-space-06); }
.id-line { display: flex; align-items: center; justify-content: space-between; }
.id-icons > div { display: grid; justify-items: center; align-content: center; gap: var(--ag-space-04); height: 112px; }
.id-chart { padding: var(--ag-space-05) var(--ag-space-06) var(--ag-space-06); }
.id-chart h3 { margin: 0 0 var(--ag-space-06); text-align: center; font-size: var(--ag-type-subtitle); font-weight: 600; line-height: var(--ag-lead-subtitle); }
.id-chart svg { width: 100%; } .id-grid { stroke: var(--ag-wall); } .id-axis { stroke: var(--ag-ink); }
.id-bars { display: grid; gap: var(--ag-space-06); margin: 0; padding: 0; list-style: none; }
.id-bars li { display: grid; grid-template-columns: 1fr auto; gap: var(--ag-space-03); } .id-bars i { grid-column: 1 / -1; height: 12px; border: 1px solid var(--ag-rule); } .id-bars b { display: block; height: 100%; }
.id-globe { display: grid; grid-template-rows: minmax(0, 1fr) auto; justify-items: center; gap: var(--ag-space-06); padding: var(--ag-space-06) var(--ag-space-10) var(--ag-space-07); }
.id-globe canvas { width: 100%; height: 100%; min-height: 0; }
.id-globe p { margin: 0; max-width: 70ch; text-align: center; text-wrap: balance; }
.id-shot { display: grid; place-items: center; min-height: 0; background: var(--ag-paper-2); }
.id-shot img { max-width: calc(100% - 2 * var(--ag-space-09)); max-height: calc(656px - 2 * var(--ag-space-09)); border: 1px solid var(--ag-rule); }
@page { size: 1280px 720px; margin: 0; }
@media print { .id-book { display: block; padding: 0; } .id-sheet { border: 0; } }
</style>
