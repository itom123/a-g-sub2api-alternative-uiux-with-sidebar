<template>
  <!-- Four views on the quarter lines, each saying how much is in it. The first is the answer to "who has access, on which
       computer, with what limit": one line for each person. -->
  <div class="ag-sections directory">
    <ViewTabs :model-value="tab" id-base="harness" :tabs="views" :label="t('harness.title')" @update:model-value="openTab" />
    <section :id="'harness-panel-' + tab" class="ag-part" role="tabpanel" :aria-labelledby="'harness-tab-' + tab">
      <RecordToolbar class="filters">
        <template #search><SearchInput v-model="query" :placeholder="t(narrow ? 'common.search' : 'harness.search')" /></template>
        <template v-if="$slots.primary" #primary><slot name="primary" /></template>
        <template #tools>
          <!-- The list is one person's: the tool says whose, and a press opens it to everybody again. -->
          <button v-if="personFilter" type="button" class="btn btn-secondary" :title="byId.get(personFilter)?.name" :aria-label="`${t('common.clear')} ${byId.get(personFilter)?.name}`" @click="clear"><span class="harness-person">{{ byId.get(personFilter)?.name }}</span><Icon name="x" size="sm" aria-hidden="true" /></button>
          <button v-else-if="query || status" type="button" class="btn btn-secondary" :title="t('common.clear')" @click="clear"><Icon name="x" size="sm" aria-hidden="true" /><span class="ag-tool-label">{{ t('common.clear') }}</span></button>
          <slot name="tools" />
        </template>
        <template v-if="tab === 'employees' || tab === 'computers'" #fields>
          <Select v-model="status" :options="statusOptions" :searchable="false" :aria-label="t('common.status')" />
          <label class="harness-check"><input v-model="revoked" type="checkbox" /> {{ t('harness.allDevices') }}</label>
        </template>
      </RecordToolbar>
      <!-- The list, what can be done with the chosen, its sums and its foot are one frame. -->
      <div class="ag-rooms harness-list" :class="{ 'mobile-mode': narrow }" style="--ag-rooms: 1">
      <template v-if="tab === 'employees'">
        <div v-if="people.length" class="table-wrapper">
          <table class="table roster" :aria-label="t('harness.employees')">
            <thead>
              <tr>
                <th scope="col" data-column="select">
                  <input type="checkbox" :checked="selection.length === people.length" :indeterminate="selection.length > 0 && selection.length < people.length"
                         :disabled="busy" :aria-label="t('common.selectAll')" @change="toggleAll" />
                </th>
                <th scope="col" data-column="name">{{ t('harness.employee') }}</th>
                <th scope="col" data-column="computers">{{ t('harness.device') }}</th>
                <th scope="col" data-column="state">{{ t('common.status') }}</th>
                <th scope="col" data-column="key">{{ t('harness.assignedKey') }}</th>
                <th scope="col" data-column="spend" :title="t('harness.usageHint')">{{ t('harness.usage30d') }}</th>
                <th scope="col" data-column="allowance">{{ t('harness.allowance') }}</th>
                <th scope="col" data-column="actions">{{ t('common.actions') }}</th>
              </tr>
            </thead>
            <tbody>
              <template v-for="e in people" :key="e.id">
                <tr :class="{ expanded: expanded === e.id }">
                  <td data-column="select"><input v-model="selected" type="checkbox" :value="e.id" :disabled="busy" :aria-label="e.name" /></td>
                  <td data-column="name"><div class="ag-cell-lines"><span :title="e.name">{{ e.name }}</span><span v-if="e.team" class="ag-cell-note" :title="e.team">{{ e.team }}</span></div></td>
                  <td data-column="computers" :data-label="t('harness.device')"><div class="ag-cell-lines" :title="names(e).join(' · ') || undefined"><span>{{ names(e)[0] || '—' }}</span><span v-if="names(e).length > 1" class="ag-cell-note">{{ names(e).length === 2 ? names(e)[1] : t('harness.moreComputers', { count: names(e).length - 1 }) }}</span></div></td>
                  <td data-column="state">
                    <div class="ag-cell-lines">
                      <span class="badge" :class="stateMark(e)">{{ employeeStatus(e) }}</span>
                      <button v-if="openByPerson.has(e.id)" type="button" class="request-link" :title="t('harness.states.' + openByPerson.get(e.id)?.state)" @click="showRequests(e.id)">{{ t('harness.requestStates.' + openByPerson.get(e.id)?.state) }}</button>
                    </div>
                  </td>
                  <td data-column="key" :data-label="t('harness.assignedKey')"><div class="ag-cell-lines"><span :title="e.device_keys_only ? t('harness.employeeBudget') : e.key_name || undefined">{{ e.device_keys_only ? t('harness.deviceAccess') : e.key_name || '—' }}</span><span v-if="e.group_name" class="ag-cell-note" :title="e.group_name">{{ e.group_name }}</span></div></td>
                  <td data-column="spend" :data-label="t('harness.usage30d')"><div class="ag-cell-lines"><span :title="money(e.usage_30d, locale)">{{ cents(e.usage_30d, locale) }}</span><span v-if="e.unattributed_30d" class="ag-cell-note" :title="`${t('harness.unattributed')} ${money(e.unattributed_30d, locale)}`">{{ t(narrow ? 'harness.unattributed' : 'harness.other') }} {{ cents(e.unattributed_30d, locale) }}</span></div></td>
                  <td data-column="allowance" :data-label="t('harness.allowance')"><HarnessAllowance :employee="e" /></td>
                  <td data-column="actions">
                    <div class="roster-actions">
                      <RowActions :actions="rowActions(e)" :mobile="narrow" :label="e.name" />
                      <button type="button" class="ag-row-action" :aria-expanded="expanded === e.id" :aria-controls="expanded === e.id ? 'employee-' + e.id : undefined"
                              :aria-label="t('harness.manage', { count: computersOf(e).filter(d => d.status !== 'revoked').length }) + ' ' + e.name"
                              :title="t('harness.manage', { count: computersOf(e).filter(d => d.status !== 'revoked').length })" @click="expand(e.id)">
                        <Icon :name="expanded === e.id ? 'chevronUp' : 'chevronDown'" size="sm" aria-hidden="true" />
                        <span v-if="narrow" class="ag-row-action-label" aria-hidden="true">{{ t('harness.manageShort') }}</span>
                      </button>
                    </div>
                  </td>
                </tr>
                <!-- The opened row is a set of its own: what comes next for a new employee, the rest of the facts, the
                     computers, and on the floor what can be done to the person. -->
                <tr v-if="expanded === e.id" :id="'employee-' + e.id" class="details">
                  <td colspan="8">
                    <div class="ag-sections">
                      <section v-if="isNew(e)" data-testid="harness-employee-created" class="ag-sections created" tabindex="-1" aria-labelledby="created-heading">
                        <div class="harness-note">
                          <strong id="created-heading" role="status">{{ t('harness.created', { name: e.name }) }}</strong>
                          <p v-if="e.status === 'paused'">{{ t('harness.pausedNext') }}</p>
                          <p v-else-if="openByPerson.has(e.id)">{{ t('harness.states.' + openByPerson.get(e.id)?.state) }}</p>
                          <p v-else-if="e.device_keys_only">{{ t('harness.dedicatedStep') }}</p>
                          <p v-else>{{ t('harness.nextStep', { key: e.key_name }) }}</p>
                          <p v-if="!reviewedLimits(e)">{{ t('harness.quotaUnknown') }}</p>
                        </div>
                        <div class="ag-floor">
                          <button v-if="reviewedLimits(e)" type="button" data-testid="harness-next-limits" class="btn btn-secondary" :disabled="busy" @click="emit('limits', e)">{{ t('harness.setLimits') }}</button>
                          <button v-else type="button" class="btn btn-secondary" :disabled="busy" @click="emit('refresh')">{{ t('harness.reload') }}</button>
                          <button v-if="e.status === 'active' && openByPerson.has(e.id)" type="button" class="btn btn-primary" @click="showRequests(e.id)">{{ t('harness.tabs.approvals') }}</button>
                          <button v-else-if="e.status === 'active'" type="button" data-testid="harness-next-pair" class="btn btn-primary" :disabled="busy" @click="emit('invite', e)">{{ t('harness.pairDevice') }}</button>
                        </div>
                      </section>
                      <dl class="ag-rooms ag-figures harness-facts" data-pair :style="{ '--ag-rooms': facts(e).length }">
                        <div v-for="item in facts(e)" :key="item.label"><dt>{{ item.label }}</dt><dd :title="item.exact">{{ item.value }}</dd><p v-if="item.hint" class="input-hint">{{ item.hint }}</p></div>
                      </dl>
                      <ul v-if="visibleDevices(e).length" class="harness-rows">
                        <HarnessDeviceRow v-for="d in visibleDevices(e)" :key="d.id" :employee="e" :device="d" :busy="busy" v-on="deviceActions" />
                      </ul>
                      <p v-else class="harness-note">{{ t(computersOf(e).length ? 'harness.revokedHidden' : 'harness.noDevices') }}</p>
                      <p v-if="e.device_keys_only && visibleDevices(e).length" class="harness-note harness-foot">{{ t('harness.employeeBudget') }}</p>
                      <div class="ag-floor">
                        <button type="button" class="btn btn-secondary" :disabled="busy" @click="emit('edit', e)">{{ t('harness.editEmployee') }}</button>
                        <button type="button" class="btn btn-secondary" :disabled="busy" @click="emit('toggleEmployee', e)">{{ t(e.status === 'paused' ? 'harness.resume' : 'harness.pause') }}</button>
                        <button type="button" class="btn btn-secondary harness-danger" :disabled="busy" @click="emit('remove', e)">{{ t('harness.removeEmployee') }}</button>
                      </div>
                    </div>
                  </td>
                </tr>
              </template>
            </tbody>
          </table>
        </div>
        <EmptyState v-else :title="t('harness.noResults')" />
        <!-- As in every list, it opens under the rows, so that none moves away from the pointer that chooses. -->
        <SelectionBand v-if="selection.length" :label="t('harness.selection', { count: selection.length })" @clear="busy || (selected = [])">
          <button v-if="toPause.length" type="button" class="btn btn-secondary" :disabled="busy" @click="emit('batch', toPause, 'paused')">{{ t('harness.pauseSome', { count: toPause.length }) }}</button>
          <button v-if="toResume.length" type="button" class="btn btn-secondary" :disabled="busy" @click="emit('batch', toResume, 'active')">{{ t('harness.resumeSome', { count: toResume.length }) }}</button>
          <!-- A card list has no head to select everybody from. -->
          <button v-if="narrow && selection.length < people.length" type="button" class="btn btn-secondary" :disabled="busy" @click="toggleAll">{{ t('common.selectAll') }}</button>
        </SelectionBand>
      </template>

      <template v-else-if="tab === 'computers'">
        <template v-if="computers.length">
          <div v-if="!narrow" class="harness-row harness-head" aria-hidden="true">
            <div>{{ t('harness.device') }}</div><div>{{ t('harness.system') }}</div><div>{{ t('common.status') }}</div><div>{{ t('harness.key') }}</div><div>{{ t('harness.usage30d') }}</div><div>{{ t('harness.lastSeen') }}</div><div>{{ t('common.actions') }}</div>
          </div>
          <ul class="harness-rows">
            <HarnessDeviceRow v-for="row in computers" :key="row.device.id" v-bind="row" :busy="busy" show-person v-on="deviceActions" />
          </ul>
        </template>
        <EmptyState v-else :title="t(query || status ? 'harness.noResults' : revoked || !model.devices.length ? 'harness.noDevices' : 'harness.revokedHidden')" />
      </template>

      <template v-else-if="tab === 'approvals'">
        <ul v-if="queue.length" class="harness-rows">
          <li v-for="r in queue" :key="r.id" class="entry harness-row">
            <div><strong :title="r.employee_name">{{ r.employee_name }}</strong><small>{{ t(r.kind === 'pin_reset' ? 'harness.pinReset' : 'harness.pairDevice') }}</small></div>
            <div><span :title="r.alias || r.hostname || undefined">{{ r.alias || r.hostname || r.device_id.slice(-8) || '—' }}</span><small v-if="r.os">{{ r.os === 'macos' ? 'macOS' : r.os === 'windows' ? 'Windows' : r.os }} {{ r.app_version }}</small></div>
            <div>
              <span class="badge" :class="r.state === 'pending' ? 'badge-warning' : r.state === 'consumed' ? 'badge-success' : 'badge-gray'">{{ t('harness.requestStates.' + r.state) }}</span>
              <p class="input-hint">{{ t('harness.states.' + r.state) }}</p>
            </div>
            <div>
              <button v-if="r.state === 'pending'" type="button" class="request-link" :disabled="busy || !reviewable" @click="emit('review', r.id)">{{ t('harness.review') }}</button>
              <small>{{ t(isOpen(r) ? 'harness.expires' : 'harness.updated') }} {{ date(isOpen(r) ? r.expires_at : r.updated_at, locale) }}</small>
            </div>
          </li>
        </ul>
        <EmptyState v-else :title="t(query ? 'harness.noResults' : 'harness.noRequests')" />
      </template>

      <template v-else>
        <ol v-if="audit.length" class="harness-rows">
          <li v-for="(a, i) in audit" :key="i" class="entry audit harness-row">
            <div><strong :title="a.person">{{ a.person }}</strong></div><div><span :title="a.event">{{ a.event }}</span></div><div><span :title="a.computer">{{ a.computer }}</span></div>
            <div><time :datetime="a.at">{{ date(a.at, locale) }}</time></div>
          </li>
        </ol>
        <EmptyState v-else :title="t(query ? 'harness.noResults' : 'harness.noActivity')" />
      </template>
      <!-- The foot says what the list leaves out, or, under the people, what they can see; under the computers, their sum. -->
      <dl v-if="tab === 'computers' && model.devices.length" class="ag-rooms ag-figures readings" data-pair style="--ag-rooms: 2">
        <div><dt>{{ t('harness.devices') }}</dt><dd><strong>{{ model.approved.length }}</strong></dd><p class="input-hint">{{ t('harness.pairedPeople', { count: model.enrolled.size }) }} · {{ t('harness.approvedHint') }}</p></div>
        <div><dt>{{ t('harness.deviceRequests') }}</dt><dd><strong>{{ requestCount }}</strong></dd><p class="input-hint">{{ t('harness.attributedOnly') }}</p></div>
      </dl>
      <p v-if="foot" class="harness-note harness-foot"><HarnessSentences :text="foot" /></p>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { useMediaQuery } from '@vueuse/core'
import { useI18n } from 'vue-i18n'
import { reviewedLimits, type HarnessAudit, type HarnessDevice, type HarnessEmployee, type HarnessRequest } from '@/api/harness'
import EmptyState from '@/components/common/EmptyState.vue'
import SearchInput from '@/components/common/SearchInput.vue'
import Select from '@/components/common/Select.vue'
import ViewTabs from '@/components/common/ViewTabs.vue'
import RowActions, { type RowActionItem } from '@/components/common/RowActions.vue'
import RecordToolbar from '@/components/layout/RecordToolbar.vue'
import Icon from '@/components/icons/Icon.vue'
import HarnessAllowance from './HarnessAllowance.vue'
import HarnessDeviceRow from './HarnessDeviceRow.vue'
import HarnessSentences from './HarnessSentences.vue'
import SelectionBand from '@/components/admin/SelectionBand.vue'
import { cents, computerName, computersOf, date, employeeMatches, includesQuery, isApproved, money, type workspaceOf } from './workspace'

const props = defineProps<{
  model: ReturnType<typeof workspaceOf>
  createdId?: string
  requests: HarnessRequest[]
  events: HarnessAudit[]
  busy: boolean
  reviewable: boolean
}>()
const emit = defineEmits<{
  refresh: []
  edit: [employee: HarnessEmployee]
  limits: [employee: HarnessEmployee]
  remove: [employee: HarnessEmployee]
  invite: [employee: HarnessEmployee, target?: HarnessDevice]
  toggleEmployee: [employee: HarnessEmployee]
  batch: [employees: HarnessEmployee[], status: 'active' | 'paused']
  review: [id: string]
  rename: [device: HarnessDevice]
  toggleDevice: [device: HarnessDevice]
  revoke: [device: HarnessDevice]
}>()
const deviceActions = {
  rotate: (e: HarnessEmployee, d: HarnessDevice) => emit('invite', e, d),
  rename: (d: HarnessDevice) => emit('rename', d),
  toggle: (d: HarnessDevice) => emit('toggleDevice', d),
  revoke: (d: HarnessDevice) => emit('revoke', d)
}
const { t, locale, te } = useI18n()
// Below this width a person is a room of the frame, not a table row (the same line is drawn in the style block).
const wide = useMediaQuery('(min-width: 1280px)')
const narrow = computed(() => !wide.value)
type Tab = 'employees' | 'computers' | 'approvals' | 'activity'
const tabs = computed<Tab[]>(() => props.model.people.length
  ? ['employees', 'computers', 'approvals', 'activity'] : ['activity', 'approvals'])
const tab = ref<Tab>(tabs.value[0])
const views = computed(() => tabs.value.map(value => ({ value, label: t('harness.tabs.' + value),
  testid: value === 'approvals' && props.model.people.length ? 'harness-pending' : undefined,
  count: value === 'employees' ? props.model.people.length : value === 'computers' ? props.model.devices.filter(row => row.device.status !== 'revoked').length : undefined,
  alert: value === 'approvals' && pendingCount.value ? { tone: 'warn' as const, text: String(pendingCount.value) } : undefined })))
const requestCount = computed(() => {
  const total = props.model.devices.reduce((n, row) => n + row.device.requests_30d, 0)
  return Number.isSafeInteger(total) ? total.toLocaleString(locale.value) : '—'
})
const status = ref('')
const query = ref('')
const personFilter = ref('')
const revoked = ref(false)
const expanded = ref('')
const selected = ref<string[]>([])
const statuses = computed(() => tab.value === 'employees'
  ? ['active', 'paused', 'needsPairing'] : ['active', 'paused', 'reauthorize'])
const statusOptions = computed(() => [{ value: '', label: t('harness.allStates') },
  ...statuses.value.map(value => ({ value, label: t('harness.filters.' + value) }))])
const people = computed(() => props.model.people.filter(e =>
  (status.value === 'needsPairing' ? e.status === 'active' && !props.model.enrolled.has(e.id)
    : !status.value || e.status === status.value) && employeeMatches(e, query.value, revoked.value)))
const selection = computed(() => people.value.filter(e => selected.value.includes(e.id)))
const toPause = computed(() => selection.value.filter(e => e.status === 'active'))
const toResume = computed(() => selection.value.filter(e => e.status === 'paused'))
const computers = computed(() => props.model.devices.filter(({ employee: e, device: d }) =>
  (revoked.value || d.status !== 'revoked') &&
  (status.value === 'reauthorize' ? d.status !== 'revoked' && d.reauthorize_required : !status.value || d.status === status.value) &&
  includesQuery(query.value, e.name, e.team, e.key_name, e.group_name, d.hostname, d.alias, d.id.slice(-8))))
const isOpen = (r: HarnessRequest) => ['invited', 'pending', 'approved'].includes(r.state)
const pendingCount = computed(() => props.requests.filter(r => r.state === 'pending').length)
const openByPerson = computed(() => {
  const map = new Map<string, HarnessRequest>()
  for (const r of props.requests) if (isOpen(r) && !map.has(r.employee_id)) map.set(r.employee_id, r)
  return map
})
const byId = computed(() => new Map(props.model.people.map(e => [e.id, e])))
const queue = computed(() => props.requests.filter(r => {
  const e = byId.value.get(r.employee_id)
  return (!personFilter.value || r.employee_id === personFilter.value) &&
    includesQuery(query.value, r.employee_name, e?.team ?? '', e?.key_name ?? '', e?.group_name ?? '',
    r.alias, r.hostname, r.device_id.slice(-8))
}))
const audit = computed(() => props.events.map(a => {
  const e = byId.value.get(a.employee_id)
  const d = e && computersOf(e).find(d => d.id === a.device_id)
  const key = 'harness.actions.' + a.action.replace(/\./g, '_')
  const person = e?.name || (a.employee_id ? t('harness.previousEmployee', { id: a.employee_id.slice(-8) }) : '—')
  const computer = d?.alias || d?.hostname || a.device_id.slice(-8) || '—'
  const event = te(key) ? t(key) : t('harness.otherActivity')
  return { person, computer, event, at: a.at, matches: includesQuery(query.value, person, computer, event,
    e?.team ?? '', e?.key_name ?? '', e?.group_name ?? '', d?.hostname ?? '', a.device_id.slice(-8)) }
}).filter(a => a.matches))

watch(tabs, names => { if (!names.includes(tab.value)) tab.value = names[0] })
watch(tab, clear, { flush: 'sync' })
// A selection is always a subset of the visible rows from one snapshot.
watch([query, status, revoked, () => props.model], () => { selected.value = [] }, { flush: 'sync' })
function clear() {
  query.value = ''
  personFilter.value = ''
  status.value = ''
  expanded.value = ''
  selected.value = []
}
function toggleAll() {
  selected.value = selection.value.length === people.value.length ? [] : people.value.map(e => e.id)
}
function isNew(e: HarnessEmployee) {
  return props.createdId === e.id && !computersOf(e).length
}
function employeeStatus(e: HarnessEmployee) {
  if (e.status === 'paused') return t('harness.employeeStates.paused')
  if (props.model.enrolled.has(e.id)) return t('harness.enrolled')
  return t(computersOf(e).length ? 'harness.noActiveComputer' : 'harness.awaitingPairing')
}
function visibleDevices(e: HarnessEmployee) {
  return computersOf(e).filter(d => revoked.value || d.status !== 'revoked')
}
/** The computers of one person, those that can work first. */
function names(e: HarnessEmployee) {
  const works = (d: HarnessDevice) => Number(isApproved({ employee: e, device: d }))
  return [...visibleDevices(e)].sort((a, b) => works(b) - works(a)).map(d => computerName(d) || t('harness.unnamed'))
}
const foot = computed(() => ({ employees: t('harness.privacy'), computers: '', approvals: t('harness.requestHint'), activity: t('harness.auditHint') })[tab.value])
function stateMark(e: HarnessEmployee) {
  if (e.status === 'paused') return 'badge-gray'
  return props.model.enrolled.has(e.id) ? 'badge-success' : 'badge-warning'
}
/** Both marks stand in every row; one that has to wait says for what. */
function rowActions(e: HarnessEmployee): RowActionItem[] {
  const known = !!reviewedLimits(e), active = e.status === 'active'
  return [
    { key: 'limits', icon: 'capacity', label: t('harness.limits'), title: known ? undefined : t('harness.quotaUnknown'), disabled: props.busy || !known, onSelect: () => emit('limits', e) },
    { key: 'pair', icon: 'link', label: t('harness.pairDevice'), title: active ? undefined : t('harness.pausedNext'), disabled: props.busy || !active, onSelect: () => emit('invite', e) }
  ]
}
/** What the row leaves out: every time window, image permission and the PIN, in equal rooms. */
function facts(e: HarnessEmployee): Array<{ label: string; value: string; exact?: string; hint?: string }> {
  const windows = (reviewedLimits(e) && e.quota?.windows) || []
  return [
    ...windows.map(w => ({ label: t('harness.windows.' + w.name), value: `${cents(w.used, locale.value)} / ${cents(w.limit, locale.value, true)}`, exact: `${money(w.used, locale.value)} / ${money(w.limit, locale.value)}` })),
    { label: t('harness.images'), value: t(e.images ? 'harness.imagesOn' : 'harness.imagesOff') },
    { label: 'PIN', value: t(e.pin_set ? 'harness.pinSet' : 'harness.pinUnset'), hint: e.pin_set ? t('harness.pinHint') : '' }
  ]
}
function expand(id: string) { expanded.value = expanded.value === id ? '' : id }
/** A view always opens unfiltered, also when its own tab is pressed again. */
function openTab(name: Tab) {
  clear()
  tab.value = name
}
function choose(name: Tab) {
  tab.value = name
  void nextTick(() => document.getElementById('harness-tab-' + name)?.focus())
}
function showRequests(id = '') {
  clear()
  choose('approvals')
  personFilter.value = id
}
function showEmployee(id: string) {
  clear()
  choose('employees')
  expanded.value = id
  void nextTick(() => {
    const row = document.getElementById('employee-' + id)
    const next = row?.querySelector<HTMLElement>('.created')
    next?.focus({ preventScroll: true })
    if (next) next.scrollIntoView?.({ block: 'center' })
    else row?.scrollIntoView?.({ block: 'nearest' })
  })
}
defineExpose({ showRequests, showEmployee })
</script>

<style scoped>
/* The columns of the people's table; the computers, under a person or in their own view, stand on the same lines. */
.directory { --who: 14.3%; --on: 13.3%; --state: 12.5%; --key: 12.5%; --spend: 11.8%; --acts: 128px; }
@media (min-width: 1400px) { .directory { --who: 18%; --on: 13%; --state: 12%; --key: 11%; --spend: 12%; } }
:root body .roster tr > [data-column='name']:not(#ag):not(#ag) { width: var(--who); }
:root body .roster tr > [data-column='computers']:not(#ag):not(#ag) { width: var(--on); }
:root body .roster tr > [data-column='state']:not(#ag):not(#ag) { width: var(--state); }
:root body .roster tr > [data-column='key']:not(#ag):not(#ag) { width: var(--key); }
:root body .roster tr > [data-column='spend']:not(#ag):not(#ag) { width: var(--spend); }
/* What can be done takes the width of its three marks, and gives the rest to the allowance beside it. */
:root body .roster tr > [data-column='actions']:not(#ag):not(#ag) { width: var(--acts); }
.harness-rows { margin: 0; padding: 0; list-style: none; background: var(--ag-paper); }
/* A long name in the tool that clears it. */
.harness-person { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
/* The twin of the choice beside it: a control of the same height in the same frame. */
:root body .harness-check:not(#ag) { display: flex; align-items: center; justify-content: center; gap: var(--ag-gap-icon); min-height: var(--ag-control); padding: 0 var(--ag-space-03); border: var(--ag-line) solid var(--ag-rule) !important; background: var(--ag-paper); font-size: var(--ag-type-body); line-height: var(--ag-lead-body); cursor: pointer; }
:root body .harness-check:hover:not(#ag) { background: var(--ag-hover); }
/* Where the list is longer than the window the band stays at its foot, and draws the wall over it itself. */
:root body .harness-list > .ag-selection-rooms:not(#ag):not(#ag) { position: sticky; bottom: 0; z-index: 10; margin-top: -1px; background: var(--ag-paper); }
.harness-note { display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 0 var(--ag-space-04); min-height: var(--ag-band); padding: var(--ag-space-04) var(--ag-space-06); background: var(--ag-paper); text-align: center; text-wrap: balance; }
@media (min-width: 360px) { :root:lang(zh) body .harness-note:not(#ag) { word-break: keep-all; overflow-wrap: anywhere; } }
:root body .harness-foot:not(#ag) { font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); }
/* What can be done to the opened person stands on the axis, clear of the rows around it. */
:root body .directory .ag-sections > .ag-floor:not(#ag):not(#ag) { margin: 0; padding: var(--ag-space-05) var(--ag-pad-room); }
:root body .harness-danger:not(:disabled):not(#ag) { color: var(--ag-crit-ink) !important; }
:root body .harness-facts dd:not(#ag) { font-size: var(--ag-type-body); line-height: var(--ag-lead-body); }
/* One line for a name or a key in the table; on a card the whole of it. An allowance that names its window has three short
   lines in the height of two, and the figures of the opened row stand on one line. */
@media (min-width: 1280px) {
  :root body .roster .ag-cell-lines > span:not(.badge):not(#ag) { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  :root body .roster > tbody > tr > td[data-column='allowance']:not(#ag):not(#ag) { padding-block: var(--ag-space-02) !important; }
  /* The kind of a key is said whole, as in the rows of the computers; a sum is never cut, its caption takes a second line. */
  :root body .roster > tbody > tr > td:is([data-column='computers'], [data-column='key'], [data-column='spend']):not(#ag):not(#ag) { padding: var(--ag-space-02) !important; }
  :root body .roster td[data-column='spend'] > .ag-cell-lines > span:not(#ag):not(#ag) { overflow: visible; white-space: normal; text-wrap: balance; overflow-wrap: normal; }
  :root body .harness-facts > div:not(#ag):not(#ag) { padding-inline: var(--ag-space-03); }
  :root body .harness-facts dd:not(#ag) { white-space: nowrap; }
}
:root body .request-link:not(#ag) { min-height: 24px; font-size: var(--ag-type-caption); font-weight: 600; line-height: var(--ag-lead-caption); color: var(--ag-ink); white-space: nowrap; text-decoration: underline; text-underline-offset: 4px; }
:root body .request-link:disabled:not(#ag) { opacity: 1; color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-3-share), transparent) !important; text-decoration: none; }
:root body .roster > tbody > tr:not(#ag) { background: var(--ag-paper) !important; }
:root body .roster > tbody > tr:not(.details):hover:not(#ag) { background: var(--ag-paper-2) !important; }
.roster-actions { display: flex; align-items: center; justify-content: flex-end; gap: var(--ag-space-02); margin-inline-end: calc(var(--ag-space-03) * -1); }
/* Three marks on one pitch: only the last one hangs over the wall's line. */
:root body .roster-actions > :deep(.ag-row-actions):not(#ag):not(#ag) { margin-inline-end: 0; }
:root body .roster .details > td:not(#ag):not(#ag) { height: auto; padding: 0 !important; text-align: left; border-bottom: 1px solid var(--ag-wall) !important; font-size: var(--ag-type-body); line-height: var(--ag-lead-body); }
:root body .roster > tbody > tr.details:last-child > td:not(#ag):not(#ag) { border-bottom: 0 !important; }
:root body .roster .expanded > td:not(#ag):not(#ag) { border-bottom: 1px solid var(--ag-wall) !important; }
/* Narrow: each person is a room. Who and whether they can work, on which computer and with which key, then two lines of a
   ledger, what was spent and what may be, and the floor. */
@media (max-width: 1279px) {
  :root body .roster:not(#ag), .roster > tbody { display: block; }
  .roster > thead { display: none; }
  :root body .roster > tbody > tr:not(.details):not(#ag) { display: grid; grid-template-columns: 32px minmax(0, 1fr) fit-content(50%); gap: var(--ag-space-04) 0; padding: var(--ag-space-05) var(--ag-space-05) 0; border-bottom: 1px solid var(--ag-wall) !important; }
  :root body .roster > tbody > tr:last-child:not(#ag), :root body .roster > tbody > tr:last-child.details > td:not(#ag):not(#ag) { border-bottom: 0 !important; }
  :root body .roster > tbody > tr:not(.details) > td:not(#ag):not(#ag) { display: block; width: auto; min-width: 0; height: auto; padding: 0 !important; border: 0 !important; text-align: left; }
  :root body .roster > tbody > tr > td[data-column='select'] > input:not(#ag):not(#ag) { margin: var(--ag-space-02) 0 0 !important; }
  :root body .roster > tbody > tr > td[data-column='name']:not(#ag):not(#ag) { order: 1; padding-inline-end: var(--ag-space-04) !important; }
  :root body .roster > tbody > tr > td[data-column='state']:not(#ag):not(#ag) { order: 2; grid-column: 3; text-align: right; }
  :root body .roster > tbody > tr > td[data-column='computers']:not(#ag):not(#ag) { order: 3; grid-column: 1 / 3; }
  :root body .roster > tbody > tr > td[data-column='key']:not(#ag):not(#ag) { order: 4; grid-column: 3; text-align: right; }
  :root body .roster > tbody > tr > td:is([data-column='spend'], [data-column='allowance']):not(#ag):not(#ag) { display: grid; grid-column: 1 / -1; grid-template-columns: auto minmax(0, 1fr); gap: var(--ag-space-02) var(--ag-space-04); }
  :root body .roster > tbody > tr > td[data-column='spend']:not(#ag):not(#ag) { order: 5; }
  :root body .roster > tbody > tr > td[data-column='allowance']:not(#ag):not(#ag) { order: 6; margin-top: calc(var(--ag-space-03) * -1); }
  .roster td:is([data-column='state'], [data-column='key']) > .ag-cell-lines { justify-items: end; }
  .roster td[data-column='computers'] > .ag-cell-lines { justify-items: start; }
  /* A line of the ledger: what it is and how much stand on one baseline. */
  :root body .roster > tbody > tr > td:is([data-column='spend'], [data-column='allowance']):not(#ag):not(#ag) { align-items: baseline; }
  .roster td[data-column='spend'] > .ag-cell-lines { display: flex; flex-flow: row-reverse wrap; align-items: baseline; justify-content: flex-start; gap: 0 var(--ag-space-04); }
  .roster td[data-label]::before { content: attr(data-label); display: block; font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); opacity: .72; }
  .roster td[data-column='allowance'] > :deep(.ag-key-usage) { display: contents; }
  .roster td[data-column='allowance'] :deep(:is(strong, .ag-key-usage > span:first-child)) { justify-self: end; }
  .roster td[data-column='allowance'] :deep(:is(.ag-usage-meter, .ag-meter, strong ~ span)) { grid-column: 1 / -1; justify-self: end; }
  .roster td[data-column='allowance'] :deep(:is(.ag-usage-meter, .ag-meter)) { justify-self: stretch; margin: 0; }
  .roster td[data-column='allowance'] :deep(strong) { text-align: right; }
  :root body .roster > tbody > tr > td[data-column='actions']:not(#ag):not(#ag) { order: 7; grid-column: 1 / -1; margin: var(--ag-space-02) calc(var(--ag-space-05) * -1) 0; }
  :root body .roster-actions:not(#ag) { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 1px; margin: 0; padding-top: 1px; background: var(--ag-wall); }
  .roster-actions > :deep(.ag-row-actions) { grid-column: span 2; }
  :root body .roster .details:not(#ag), :root body .roster .details > td:not(#ag) { display: block; }
  /* A chosen card is written whole, ground and zone bar on its wall, not on the cells laid in it. */
  :root body .roster > tbody > tr:has([data-column='select'] input:checked):not(#ag):not(#ag):not(#ag):not(#ag) { background: var(--ag-selected) !important; box-shadow: inset var(--ag-line-selected) 0 0 var(--ag-zone) !important; }
  :root body .roster > tbody > tr:not(.details) > td:not(#ag):not(#ag):not(#ag):not(#ag) { background: transparent !important; box-shadow: none !important; }
  /* The facts of the opened card are read like the lines of the ledger above them: what it is, and at the right wall how much. */
  :root body .harness-facts:not(#ag):not(#ag) { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  :root body .harness-facts > div:not(#ag):not(#ag) { flex-direction: row; align-items: center; justify-content: space-between; gap: var(--ag-space-04); min-height: var(--ag-band); padding: var(--ag-space-03) var(--ag-space-05); }
  :root body .harness-facts > div:nth-child(odd):last-child:not(#ag):not(#ag) { grid-column: 1 / -1; }
  :root body .harness-facts :is(dt, dd):not(#ag) { margin: 0; }
  :root body .harness-facts dd:not(#ag) { font-size: var(--ag-type-caption); text-align: right; }
}
@media (max-width: 767px) {
  .harness-note { padding-inline: var(--ag-space-05); }
  /* On a phone a sentence is read, not a caption. */
  :root body .harness-foot:not(#ag) { font-size: var(--ag-type-reading); line-height: var(--ag-lead-reading); }
}
@media (max-width: 639px) {
  /* "Include revoked computers" takes two lines in half a phone, inside the height of its twin. */
  :root:lang(en) body .harness-check:not(#ag):not(#ag) { font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); }
  :root body .harness-facts:not(#ag):not(#ag) { grid-template-columns: minmax(0, 1fr); }
  /* One line: the label and its figure stand on one centre. */
  :root body .harness-facts > div > :is(dt, dd):not(#ag):not(#ag) { align-self: center; }
}
</style>

<style>
/* Rows that are not a table (HarnessDirectory, HarnessDeviceRow): first cell flush left, last flush right, the rest centred;
   one line and one caption in each. Requests and activity stand on the quarter lines of the tabs. */
:root body .harness-row:not(#ag) { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); align-items: center; min-height: var(--ag-space-10); padding: var(--ag-space-03) var(--ag-space-06); font-size: var(--ag-type-body); line-height: var(--ag-lead-body); overflow-wrap: anywhere; }
:root body .harness-row .badge:not(#ag):not(#ag) { font-size: inherit; line-height: inherit; }
:root body .entry .request-link:not(#ag):not(#ag) { font-size: var(--ag-type-body); line-height: var(--ag-lead-body); }
:root body .harness-row + .harness-row:not(#ag) { border-top: 1px solid color-mix(in srgb, var(--ag-ink) var(--ag-rule-soft-share), transparent) !important; }
/* An activity record is one line of a list, an approval is two. */
@media (min-width: 1024px) { :root body .harness-row.audit:not(#ag) { min-height: var(--ag-row-list); } }
.harness-row > div { display: grid; justify-items: center; min-width: 0; padding-inline: var(--ag-space-03); text-align: center; }
.harness-row > div:first-child { justify-items: start; padding-inline-start: 0; text-align: left; }
.harness-row > div:last-child { justify-items: end; padding-inline-end: 0; text-align: right; }
:root body .harness-row strong:not(#ag) { font-size: var(--ag-type-body); font-weight: 600; line-height: var(--ag-lead-body); }
.computer-part { display: inline-block; max-width: 100%; }
:root body .harness-row small:not(#ag) { font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); color: color-mix(in srgb, currentColor var(--ag-ink-2-share), transparent) !important; }
@media (min-width: 1024px) {
  :root body .harness-row > div > :is(strong, span:not(.badge), small, time):not(#ag) { max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
}
/* A computer stands on the column lines of the people's table: the box (48) and the name, then its system, state, key and
   spending under theirs, when it was last there under the allowance, 128 for what can be done. Its head is a table's head. */
@media (min-width: 1280px) {
  :root body :is(.computer, .harness-head):not(#ag):not(#ag) { grid-template-columns: calc(var(--ag-size-lg) + var(--who)) var(--on) var(--state) var(--key) var(--spend) minmax(0, 1fr) var(--acts); height: var(--ag-space-10); padding: 0; }
  :root body .harness-head:not(#ag):not(#ag) { height: var(--ag-band); min-height: 0; background: var(--ag-paper-2); font-weight: 600; }
  /* A system, a moment and what tells two computers apart are never cut: they take two lines where the column is short. */
  :root body .computer > :is(.computer-system, .computer-seen) > span:not(#ag):not(#ag), :root body .details .computer > div:first-child > small:not(#ag):not(#ag) { white-space: normal; text-wrap: balance; overflow-wrap: normal; }
  :is(.computer, .harness-head) > div { padding-inline: var(--ag-space-02); }
  :is(.computer, .harness-head) > div:first-child { padding-inline: var(--ag-space-06) var(--ag-space-03); }
  .details .computer > div:first-child { padding-inline: calc(var(--ag-size-lg) + var(--ag-space-03)) var(--ag-space-02); }
  .computer > div:last-child { padding-inline-end: var(--ag-space-05); }
  .harness-head > div:last-child { padding-inline-end: var(--ag-space-06); }
}
/* Two by two on a narrow frame, the right cell as wide as its words: what and which, then state and when or what to do. */
@media (max-width: 1023px) {
  :root body .harness-row:not(#ag) { grid-template-columns: minmax(0, 1fr) fit-content(60%); align-items: start; gap: var(--ag-space-03) var(--ag-space-04); min-height: 80px; padding: var(--ag-space-04) var(--ag-space-05); }
  .entry > div { padding-inline: 0; }
  .entry > div:nth-child(2) { justify-items: end; text-align: right; }
  .entry > div:nth-child(3) { justify-items: start; text-align: left; }
  /* A moment alone stands on the line of the state beside it. */
  :root body .entry > div:last-child > small:first-child:not(#ag):not(#ag) { line-height: var(--ag-lead-body); }
}
/* A computer as a card, in the order of the person's: which one and whether it can work, its system and its key, then two
   lines of a ledger, what it used and when it was last there, and a floor of its own. */
@media (max-width: 1279px) {
  :root body .computer:not(#ag):not(#ag) { grid-template-columns: minmax(0, 1fr) fit-content(50%); align-items: start; gap: var(--ag-space-04); padding: var(--ag-space-04) var(--ag-space-05) 0; }
  .computer > div { justify-items: start; padding-inline: 0; text-align: left; }
  .computer > .computer-state { order: -1; justify-items: end; text-align: right; text-wrap: balance; }
  .computer > div:first-child { order: -2; }
  .computer > .computer-key { justify-items: end; text-align: right; }
  .computer > :is(.computer-spend, .computer-seen) { display: flex; flex-wrap: wrap; grid-column: 1 / -1; align-items: baseline; justify-content: flex-end; gap: 0 var(--ag-space-04); }
  .computer > .computer-seen { margin-top: calc(var(--ag-space-03) * -1); }
  .computer > :is(.computer-spend, .computer-seen)::before { content: attr(data-label); order: -2; margin-inline-end: auto; font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); opacity: .72; }
  .computer > .computer-spend > small { order: -1; }
  .computer > div:last-child { display: block; grid-column: 1 / -1; margin-inline: calc(var(--ag-space-05) * -1); padding: 1px 0 0; background: var(--ag-wall); }
}
/* Marks with their words are rooms of equal width; where a word stands, its icon goes. */
@media (max-width: 1279px) {
  :root body :is(.roster-actions, .computer) .ag-row-actions[data-phone]:not(#ag):not(#ag) { display: grid; grid-auto-flow: column; grid-auto-columns: minmax(0, 1fr); align-items: stretch; gap: 1px; width: 100%; background: var(--ag-wall); }
  :root body .roster-actions .ag-row-action:not(#ag):not(#ag), :root body .computer .ag-row-actions[data-phone] .ag-row-action:not(#ag):not(#ag) { display: flex; justify-content: center; gap: var(--ag-space-03); width: 100%; max-width: none; height: 100%; min-height: var(--ag-band); padding: var(--ag-space-02) var(--ag-space-03) !important; border: 0 !important; background: var(--ag-paper) !important; font-size: var(--ag-type-body); line-height: var(--ag-lead-body); text-align: center; white-space: normal; }
  :root body :is(.roster-actions, .computer) .ag-row-action:disabled:not(#ag):not(#ag) { opacity: 1 !important; color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-3-share), transparent) !important; }
  :root body :is(.roster-actions, .computer) .ag-row-actions[data-phone] > .ag-row-action > .ag-icon:not(#ag) { display: none; }
  :root body :is(.roster-actions, .computer) .ag-row-actions[data-phone] > .ag-row-action-more:not(#ag):not(#ag) { display: grid; }
}
</style>
