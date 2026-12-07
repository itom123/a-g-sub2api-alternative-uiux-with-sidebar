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
</script>
