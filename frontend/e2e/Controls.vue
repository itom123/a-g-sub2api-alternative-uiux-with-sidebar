<template>
  <main class="mx-auto max-w-2xl space-y-6 p-4">
    <h1>Shared controls</h1>
    <Input id="name" v-model="name" label="Name" placeholder="Enter a name" />
    <Input id="invalid" model-value="" label="Required name" error="Enter your name" />
    <Input id="disabled" model-value="Unavailable" label="Disabled field" disabled />
    <TextArea id="notes" v-model="notes" label="Notes" placeholder="Additional context" />
    <Select v-model="choice" :options="options" searchable />
    <Select v-model="group" :options="groupOptions" aria-label="Group" searchable>
      <template #selected="{ option }">
        <GroupBadge v-if="option" :name="String(option.label)" platform="anthropic" :rate-multiplier="Number(option.rate)" />
      </template>
      <template #option="{ option, selected }">
        <GroupOptionItem :name="String(option.label)" platform="anthropic" :rate-multiplier="Number(option.rate)" :description="String(option.description)" :selected="selected" peak-rate-enabled peak-start="20:00" peak-end="23:00" :peak-rate-multiplier="1.5" />
      </template>
    </Select>
    <Toggle v-model="enabled" />
    <!-- Check-selection controls (ag-system.css §25): native inputs in each state, a column menu and a chart key's toggles. -->
    <fieldset class="space-y-2" data-testid="check-marks">
      <legend>Check marks</legend>
      <label class="flex items-center gap-2"><input v-model="checks.a" type="checkbox" class="h-4 w-4 rounded border-gray-300" data-check="unchecked" /> Notify by email</label>
      <label class="flex items-center gap-2"><input v-model="checks.b" type="checkbox" class="h-4 w-4 rounded" data-check="checked" /> Include archived keys</label>
      <label class="flex items-center gap-2"><input ref="mixed" type="checkbox" data-check="mixed" /> Some groups selected</label>
      <label class="flex items-center gap-2"><input type="checkbox" disabled data-check="disabled" /> Locked option</label>
      <!-- A table row's box has no label around it: its own 25px target is all there is. -->
      <div class="flex items-center gap-6 pl-6"><input type="checkbox" aria-label="Select row" data-check="bare" /><span>Row without a label</span></div>
      <div role="menu" aria-label="Columns" class="w-48 border">
        <button v-for="column in columns" :key="column.key" type="button" role="menuitemcheckbox" :aria-checked="column.on" class="flex w-full items-center justify-between px-4 py-2 text-left text-sm" @click="column.on = !column.on">
          <span>{{ column.label }}</span>
          <Icon v-if="column.on" name="check" size="sm" />
        </button>
      </div>
      <ChartKey layout="cells" caption="Range total" :sections="keySections" toggle @toggle="(key) => (hiddenKey = hiddenKey === key ? '' : key)" />
    </fieldset>
    <DateRangePicker start-date="2026-01-01" end-date="2026-01-07" />
    <!-- One button row, 12px apart like every row in the app: framed buttons never sit a text space apart. -->
    <div class="flex flex-wrap gap-3">
      <button class="btn btn-primary" @click="show = true"><span class="text-sm bg-transparent"><Icon name="plus" size="sm" /> Open dialog</span></button>
      <button class="btn btn-secondary" @click="legacy = true">Open legacy dialog</button>
      <button class="btn btn-secondary" @click="store.showToast('error', 'Example notification that wraps on a narrow phone.')">Show notification</button>
      <HelpTooltip content="Details remain readable in either theme." trigger="click"><template #trigger><span class="btn btn-secondary">Help</span></template></HelpTooltip>
    </div>
    <BaseDialog :show="show" title="A dialog with a long title that wraps on a narrow phone" @close="show = false">
      <p>Readable dialog content and nested action text.</p>
      <Input id="dialog-name" v-model="name" label="Dialog name" />
      <template #footer><button class="btn btn-primary" @click="show = false"><span class="text-sm">Done</span></button></template>
    </BaseDialog>
    <div v-if="legacy" data-testid="legacy-scrim" class="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-label="Legacy dialog">
      <div class="card w-full max-w-md space-y-4 p-4">
        <p>Legacy dialog content</p>
        <button class="btn btn-primary" @click="legacy = false">Close legacy dialog</button>
      </div>
    </div>
    <Toast />
  </main>
  <!-- The board: every shared control in every state and size, drawn with the tokens. Specimens only, hidden from the
       reading order, so the fixtures above stay the one of each that the browser checks name. Hover and focus are read by
       pointing at a specimen or pressing Tab. -->
  <div class="ag-shell" data-zone="observe" data-testid="gallery-board" aria-hidden="true">
    <main class="ag-workspace">
      <div class="ag-set">
        <SetSection title="Buttons: 48, 40 and 32px">
          <div class="ag-wide gallery-row">
            <button type="button" class="btn btn-primary btn-lg">Save</button>
            <button type="button" class="btn btn-secondary btn-lg">Cancel</button>
            <button type="button" class="btn btn-danger btn-lg">Delete</button>
            <button type="button" class="btn btn-secondary btn-lg" disabled>Unavailable</button>
          </div>
          <div class="ag-wide gallery-row">
            <button type="button" class="btn btn-primary">Save</button>
            <button type="button" class="btn btn-secondary"><Icon name="plus" size="sm" />Add key</button>
            <button type="button" class="btn btn-ghost">Cancel</button>
            <button type="button" class="btn btn-danger">Delete</button>
            <button type="button" class="btn btn-secondary" disabled>Unavailable</button>
            <button type="button" class="btn btn-primary" disabled aria-busy="true"><Icon name="loading" size="sm" class="animate-spin" />Saving</button>
          </div>
          <div class="ag-wide gallery-row">
            <button type="button" class="btn btn-primary btn-sm">Save</button>
            <button type="button" class="btn btn-secondary btn-sm"><Icon name="download" size="sm" />Export</button>
            <button type="button" class="btn btn-secondary btn-sm" disabled>Unavailable</button>
            <button type="button" class="btn btn-secondary btn-icon btn-sm" aria-label="Edit"><Icon name="edit" size="sm" /></button>
            <RefreshButton />
            <RefreshButton loading />
          </div>
          <div class="ag-wide gallery-row">
            <button type="button" class="btn btn-secondary btn-icon" aria-label="Add"><Icon name="plus" /></button>
            <button type="button" class="btn btn-primary btn-icon" aria-label="Add"><Icon name="plus" /></button>
            <button type="button" class="btn btn-secondary btn-icon" aria-label="Delete" disabled><Icon name="trash" /></button>
            <RefreshButton size="md" />
            <ThemeToggle />
          </div>
          <template #foot>
            <button type="button" class="btn btn-secondary">Cancel</button>
            <button type="button" class="btn btn-primary">Save changes</button>
          </template>
        </SetSection>

        <SetSection title="Fields">
          <Input id="g-value" model-value="Studio key" label="Name" />
          <Input id="g-empty" model-value="" label="Nickname" optional placeholder="Shown to your team" />
          <Input id="g-error" model-value="12" label="Monthly limit" error="Enter a limit of 20 or more." />
          <Input id="g-disabled" model-value="Unavailable" label="Organisation" disabled />
          <Input id="g-readonly" model-value="ag-key-7f3a91" label="Key id" readonly />
          <Input id="g-prefix" model-value="2500" label="Budget" type="number">
            <template #prefix>¥</template>
          </Input>
          <div>
            <label class="input-label" for="g-password">Password</label>
            <div class="relative">
              <input id="g-password" :type="reveal ? 'text' : 'password'" class="input pr-12" value="correct horse" autocomplete="off" />
              <RevealButton v-model="reveal" />
            </div>
          </div>
          <div>
            <label class="input-label" for="g-native">Region</label>
            <select id="g-native" class="input"><option>Singapore</option><option>London</option></select>
          </div>
          <div>
            <span class="input-label">Choice</span>
            <Select v-model="choice" :options="options" aria-label="Sample choice" />
          </div>
          <div>
            <span id="g-choice-off" class="input-label">Choice that is off</span>
            <Select model-value="one" :options="options" disabled aria-labelledby="g-choice-off" />
          </div>
          <div>
            <span class="input-label">Search</span>
            <SearchInput v-model="query" placeholder="Search keys" />
          </div>
          <div>
            <span class="input-label">Logo</span>
            <ImageUpload v-model="picture" />
          </div>
          <TextArea id="g-notes" model-value="Notes keep their own lines." label="Notes" />
          <TextArea id="g-notes-off" model-value="" label="Comment" placeholder="Off until the order is paid" disabled />
        </SetSection>

        <SetSection title="Switches, radios and segments">
          <SettingRow label="Email notices"><Toggle :model-value="true" /></SettingRow>
          <SettingRow label="Weekly summary" hint="Sent every Monday."><Toggle :model-value="false" /></SettingRow>
          <SettingRow label="Locked on"><Toggle :model-value="true" disabled /></SettingRow>
          <SettingRow label="Locked off"><Toggle :model-value="false" disabled /></SettingRow>
          <div class="ag-wide gallery-row">
            <label class="gallery-choice"><input type="radio" name="g-radio" checked /> Balance first</label>
            <label class="gallery-choice"><input type="radio" name="g-radio" /> Subscription first</label>
            <label class="gallery-choice"><input type="radio" name="g-radio-off" checked disabled /> Locked choice</label>
            <label class="gallery-choice"><input type="radio" name="g-radio-off" disabled /> Unavailable</label>
          </div>
          <div class="ag-wide gallery-row">
            <div class="ag-segmented" role="group" aria-label="Range">
              <button type="button" aria-pressed="false">Today</button>
              <button type="button" aria-pressed="true">7 days</button>
              <button type="button" aria-pressed="false">30 days</button>
              <button type="button" aria-pressed="false" disabled>Year</button>
            </div>
            <div class="ag-segmented ag-segmented-sm" role="group" aria-label="Unit">
              <button type="button" aria-pressed="true">Tokens</button>
              <button type="button" aria-pressed="false">Cost</button>
            </div>
          </div>
          <div class="ag-wide ag-rooms ag-choice-grid" style="--ag-rooms: 3">
            <ChoiceButton :selected="true" label="OpenAI" platform="openai" />
            <ChoiceButton :selected="false" label="Anthropic" platform="anthropic" />
            <ChoiceButton :selected="false" label="Gemini" platform="gemini" disabled />
          </div>
        </SetSection>

        <SetSection title="Tabs" bare>
          <ViewTabs v-model="view" id-base="gallery" :tabs="views" label="Gallery views" />
          <div class="gallery-pane">The frame under the tabs.</div>
        </SetSection>

        <SetSection v-model:open="open" title="Filters and folding" bare>
          <div class="gallery-pane gallery-row">
            <PhoneFilterDisclosure :active-count="1">
              <Select v-model="choice" :options="options" aria-label="Platform filter" />
              <Select v-model="choice" :options="options" aria-label="Status filter" />
            </PhoneFilterDisclosure>
          </div>
        </SetSection>

        <SetSection title="Keys beside a plot" bare>
          <ChartKey caption="Range total" :sections="keySections" toggle />
        </SetSection>

        <div class="ag-floor">
          <button type="button" class="btn btn-secondary">Cancel</button>
          <button type="button" class="btn btn-secondary">Save draft</button>
          <button type="button" class="btn btn-primary">Publish</button>
        </div>
        <div class="ag-floor" data-sticky>
          <button type="button" class="btn btn-primary">Save settings</button>
        </div>
      </div>
    </main>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import ChartKey from '../src/components/charts/ChartKey.vue'
import Input from '../src/components/common/Input.vue'
import TextArea from '../src/components/common/TextArea.vue'
import Select from '../src/components/common/Select.vue'
import Toggle from '../src/components/common/Toggle.vue'
import GroupBadge from '../src/components/common/GroupBadge.vue'
import GroupOptionItem from '../src/components/common/GroupOptionItem.vue'
import DateRangePicker from '../src/components/common/DateRangePicker.vue'
import BaseDialog from '../src/components/common/BaseDialog.vue'
import HelpTooltip from '../src/components/common/HelpTooltip.vue'
import SetSection from '../src/components/common/SetSection.vue'
import SettingRow from '../src/components/common/SettingRow.vue'
import ViewTabs from '../src/components/common/ViewTabs.vue'
import ChoiceButton from '../src/components/common/ChoiceButton.vue'
import SearchInput from '../src/components/common/SearchInput.vue'
import ImageUpload from '../src/components/common/ImageUpload.vue'
import RevealButton from '../src/components/common/RevealButton.vue'
import RefreshButton from '../src/components/common/RefreshButton.vue'
import ThemeToggle from '../src/components/common/ThemeToggle.vue'
import PhoneFilterDisclosure from '../src/components/common/PhoneFilterDisclosure.vue'
import Icon from '../src/components/icons/Icon.vue'
import Toast from '../src/components/common/Toast.vue'
import { useAppStore } from '../src/stores/app'

const name = ref('Theme verification')
const notes = ref('A readable text area')
const choice = ref('one')
const group = ref(1)
const enabled = ref(false)
const checks = reactive({ a: false, b: true })
const mixed = ref<HTMLInputElement | null>(null)
onMounted(() => { if (mixed.value) mixed.value.indeterminate = true })
const columns = reactive([{ key: 'name', label: 'Name', on: true }, { key: 'rate', label: 'Rate multiplier', on: false }])
const hiddenKey = ref('')
const keySections = computed(() => [{ key: 'tokens', title: 'Tokens', valueLabel: 'Token', shareLabel: 'Share', rows: [
  { key: 'input', label: 'Input', value: '1.25B', share: '62.1%', colour: 'var(--ag-series-1)', dash: [], hidden: hiddenKey.value === 'input' },
  { key: 'output', label: 'Output', value: '80.1M', share: '4.0%', colour: 'var(--ag-series-2)', dash: [6, 4], hidden: hiddenKey.value === 'output' },
] }])
const show = ref(false)
const legacy = ref(false)
const store = useAppStore()
const options = [{ value: 'one', label: 'First option' }, { value: 'two', label: 'Second option' }]
const groupOptions = [
  { value: 1, label: 'Primary group', rate: 0.25, description: 'Selected group description.' },
  { value: 2, label: 'Secondary group', rate: 0.2, description: 'Another group description.' },
]
const reveal = ref(false)
const query = ref('studio')
const picture = ref('')
const open = ref(true)
const view = ref<'keys' | 'tokens' | 'platform'>('keys')
const views = [
  { value: 'keys' as const, label: 'Keys', count: 3 },
  { value: 'tokens' as const, label: 'Tokens' },
  { value: 'platform' as const, label: 'Platforms', alert: { tone: 'warn' as const, text: '85%' } },
]
</script>

<style scoped>
/* Specimens side by side, at their own widths. */
.gallery-row { display: flex; flex-wrap: wrap; align-items: center; gap: var(--ag-gap-group); }
.gallery-choice { display: inline-flex; align-items: center; gap: var(--ag-gap-icon); min-height: var(--ag-control); }
.gallery-pane { padding: var(--ag-pad-room); }
</style>
