<template>
  <div class="directory">
    <div class="ag-underline-tabs tabs-row" role="tablist" :aria-label="t('harness.title')" @keydown="navigate">
      <button v-for="name in tabs" :id="'harness-tab-' + name" :key="name" type="button" role="tab"
              :aria-selected="tab === name" :tabindex="tab === name ? 0 : -1" aria-controls="harness-panel"
              @click="tab = name">
        {{ t('harness.tabs.' + name) }}
        <span v-if="name === 'approvals' && pendingCount">({{ pendingCount }})</span>
      </button>
    </div>
    <section id="harness-panel" role="tabpanel" :aria-labelledby="'harness-tab-' + tab">
      <div ref="filters" class="ag-toolbar flex-wrap filters">
        <label class="search">
          <span class="sr-only">{{ t('harness.search') }}</span>
          <SearchInput v-model="query" :placeholder="t('harness.search')" />
        </label>
        <select v-if="tab === 'employees' || tab === 'computers'" v-model="status" class="input filter" :aria-label="t('common.status')">
          <option value="">{{ t('harness.allStates') }}</option>
          <option v-for="s in statuses" :key="s" :value="s">{{ t('harness.filters.' + s) }}</option>
        </select>
        <label v-if="tab === 'computers' || tab === 'employees'" class="check">
          <input v-model="revoked" type="checkbox" /> {{ t('harness.allDevices') }}
        </label>
        <span v-if="personFilter">{{ byId.get(personFilter)?.name }}</span>
        <button v-if="query || status || personFilter" class="btn btn-secondary" @click="clear">{{ t('common.clear') }}</button>
      </div>

      <template v-if="tab === 'employees'">
        <div v-if="selection.length" class="ag-toolbar batch" role="group" :aria-label="t('harness.selection', { count: selection.length })">
          <strong>{{ t('harness.selection', { count: selection.length }) }}</strong>
          <button v-if="toPause.length" class="btn btn-secondary btn-sm" :disabled="busy" @click="emit('batch', toPause, 'paused')">
            {{ t('harness.pauseSome', { count: toPause.length }) }}
          </button>
          <button v-if="toResume.length" class="btn btn-secondary btn-sm" :disabled="busy" @click="emit('batch', toResume, 'active')">
            {{ t('harness.resumeSome', { count: toResume.length }) }}
          </button>
          <button class="btn btn-secondary btn-sm" :disabled="busy" @click="selected = []">{{ t('common.clear') }}</button>
        </div>
        <table v-if="people.length" class="table roster" :aria-label="t('harness.employees')">
          <thead>
            <tr>
              <th scope="col">
                <label class="check">
                  <input type="checkbox" :checked="selection.length === people.length"
                         :indeterminate="selection.length > 0 && selection.length < people.length"
                         :disabled="busy" :aria-label="t('common.selectAll')" @change="toggleAll" />
                  {{ t('harness.employee') }}
                </label>
              </th>
              <th scope="col">{{ t('harness.assignedKey') }}</th>
              <th scope="col">{{ t('harness.usage30d') }}</th>
              <th scope="col">{{ t('harness.allowance') }}</th>
              <th scope="col">{{ t('harness.employeeActions') }}</th>
            </tr>
          </thead>
          <tbody>
            <template v-for="e in people" :key="e.id">
              <tr :class="{ expanded: expanded === e.id }">
                <td>
                  <label class="check">
                    <input v-model="selected" type="checkbox" :value="e.id" :disabled="busy" />
                    <strong>{{ e.name }}</strong>
                  </label>
                  <p v-if="e.team" class="caption">{{ e.team }}</p>
                  <span class="ag-status">{{ employeeStatus(e) }}</span>
                </td>
                <td :data-label="t('harness.assignedKey')">
                  <strong>{{ e.device_keys_only ? t('harness.employeeBudget') : e.key_name || '—' }}</strong>
                  <p class="caption">{{ e.group_name || '—' }}</p>
                  <p class="caption">{{ t(e.images ? 'harness.imagesOn' : 'harness.imagesOff') }}</p>
                </td>
                <td :data-label="t('harness.usage30d')">
                  <strong>{{ money(e.usage_30d, locale) }}</strong>
                  <p class="caption">{{ t('harness.unattributed') }} {{ money(e.unattributed_30d, locale) }}</p>
                </td>
                <td :data-label="t('harness.allowance')">
                  <HarnessAllowance :employee="e" :busy="busy" @edit="emit('limits', e)" />
                </td>
                <td>
                  <div class="ag-toolbar">
                    <button class="btn btn-secondary btn-sm" :aria-expanded="expanded === e.id"
                            :aria-controls="expanded === e.id ? 'employee-' + e.id : undefined" @click="expand(e.id)">
                      <Icon :name="expanded === e.id ? 'chevronUp' : 'chevronDown'" size="sm" aria-hidden="true" />
                      {{ t('harness.manage', { count: computersOf(e).filter(d => d.status !== 'revoked').length }) }}
                      <span class="sr-only">{{ e.name }}</span>
                    </button>
                    <button v-if="e.status === 'active' && !(expanded === e.id && isNew(e))"
                            type="button" class="btn btn-secondary btn-sm" :disabled="busy" @click="emit('invite', e)">
                      {{ t('harness.pairDevice') }}
                    </button>
                  </div>
                  <button v-if="openByPerson.has(e.id)" class="request-link" @click="showRequests(e.id)">
                    {{ t('harness.states.' + openByPerson.get(e.id)?.state) }}
                  </button>
                </td>
              </tr>
              <tr v-if="expanded === e.id" :id="'employee-' + e.id" class="details">
                <td colspan="5">
                  <section v-if="isNew(e)" data-testid="harness-employee-created" class="created" tabindex="-1"
                           aria-labelledby="created-heading">
                    <div>
                      <strong id="created-heading" role="status">{{ t('harness.created', { name: e.name }) }}</strong>
                      <p v-if="e.status === 'paused'">{{ t('harness.pausedNext') }}</p>
                      <p v-else-if="openByPerson.has(e.id)">{{ t('harness.states.' + openByPerson.get(e.id)?.state) }}</p>
                      <p v-else-if="e.device_keys_only">{{ t('harness.dedicatedStep') }}</p>
                      <p v-else>{{ t('harness.nextStep', { key: e.key_name }) }}</p>
                    </div>
                    <div class="ag-toolbar">
                      <button v-if="reviewedLimits(e)" type="button" data-testid="harness-next-limits"
                              class="btn btn-secondary btn-sm" :disabled="busy" @click="emit('limits', e)">
                        {{ t('harness.setLimits') }}
                      </button>
                      <template v-else>
                        <span>{{ t('harness.quotaUnknown') }}</span>
                        <RefreshButton :disabled="busy" @refresh="emit('refresh')" />
                      </template>
                      <button v-if="e.status === 'active' && openByPerson.has(e.id)" type="button"
                              class="btn btn-primary btn-sm" @click="showRequests(e.id)">
                        {{ t('harness.tabs.approvals') }}
                      </button>
                      <button v-else-if="e.status === 'active'" type="button" data-testid="harness-next-pair"
                              class="btn btn-primary btn-sm" :disabled="busy" @click="emit('invite', e)">
                        {{ t('harness.pairDevice') }}
                      </button>
                    </div>
                  </section>
                  <div class="detail-heading">
                    <div>
                      <strong>{{ e.name }}</strong> · {{ t(e.pin_set ? 'harness.pinSet' : 'harness.pinUnset') }}
                      <p v-if="e.pin_set">{{ t('harness.pinHint') }}</p>
                    </div>
                    <div class="ag-toolbar">
                      <button class="btn btn-secondary btn-sm" :disabled="busy" @click="emit('edit', e)">{{ t('harness.editEmployee') }}</button>
                      <button class="btn btn-secondary btn-sm" :disabled="busy" @click="emit('toggleEmployee', e)">
                        {{ t(e.status === 'paused' ? 'harness.resume' : 'harness.pause') }}
                      </button>
                      <button class="btn btn-danger btn-sm" :disabled="busy" @click="emit('remove', e)">{{ t('harness.removeEmployee') }}</button>
                    </div>
                  </div>
                  <ul v-if="visibleDevices(e).length">
                    <HarnessDeviceRow v-for="d in visibleDevices(e)" :key="d.id" :employee="e" :device="d" :busy="busy" v-on="deviceActions" />
                  </ul>
                  <p v-else class="inset">{{ t(computersOf(e).length ? 'harness.revokedHidden' : 'harness.noDevices') }}</p>
                </td>
              </tr>
            </template>
          </tbody>
        </table>
        <EmptyState v-else :title="t('harness.noResults')" compact />
        <p class="footnote">{{ t('harness.usageHint') }}</p>
      </template>

      <template v-else-if="tab === 'computers'">
        <ul v-if="computers.length">
          <HarnessDeviceRow v-for="row in computers" :key="row.device.id" v-bind="row" :busy="busy" show-person v-on="deviceActions" />
        </ul>
        <EmptyState v-else :title="t(query || status ? 'harness.noResults' : revoked || !model.devices.length ? 'harness.noDevices' : 'harness.revokedHidden')" compact />
      </template>

      <template v-else-if="tab === 'approvals'">
        <p class="inset">{{ t('harness.requestHint') }}</p>
        <ul v-if="queue.length">
          <li v-for="r in queue" :key="r.id" class="entry">
            <div><strong>{{ r.employee_name }}</strong><p>{{ t(r.kind === 'pin_reset' ? 'harness.pinReset' : 'harness.pairDevice') }}</p></div>
            <div>{{ r.alias || r.hostname || r.device_id.slice(-8) || '—' }}<p class="caption">{{ r.os }} {{ r.app_version }}</p></div>
            <div>
              <strong>{{ t('harness.states.' + r.state) }}</strong>
              <p class="caption">{{ t(isOpen(r) ? 'harness.expires' : 'harness.updated') }} {{ date(isOpen(r) ? r.expires_at : r.updated_at, locale) }}</p>
            </div>
            <div v-if="r.state === 'pending'">
              <button class="btn btn-primary btn-sm" :disabled="busy || !reviewable" @click="emit('review', r.id)">{{ t('harness.review') }}</button>
            </div>
          </li>
        </ul>
        <EmptyState v-else :title="t(query ? 'harness.noResults' : 'harness.noRequests')" compact />
      </template>

      <template v-else>
        <p class="inset">{{ t('harness.auditHint') }}</p>
        <ol v-if="audit.length">
          <li v-for="(a, i) in audit" :key="i" class="entry audit">
            <strong>{{ a.person }}</strong><span>{{ a.event }}</span>
            <span>{{ a.computer }}</span><time :datetime="a.at">{{ date(a.at, locale) }}</time>
          </li>
        </ol>
        <EmptyState v-else :title="t(query ? 'harness.noResults' : 'harness.noActivity')" compact />
      </template>
    </section>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { reviewedLimits, type HarnessAudit, type HarnessDevice, type HarnessEmployee, type HarnessRequest } from '@/api/harness'
import RefreshButton from '@/components/common/RefreshButton.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import SearchInput from '@/components/common/SearchInput.vue'
import Icon from '@/components/icons/Icon.vue'
import { useToolbarFit } from '@/composables/useToolbarFit'
import HarnessAllowance from './HarnessAllowance.vue'
import HarnessDeviceRow from './HarnessDeviceRow.vue'
import { computersOf, date, employeeMatches, includesQuery, money, type workspaceOf } from './workspace'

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
const filters = ref<HTMLElement | null>(null)
useToolbarFit([filters])
type Tab = 'employees' | 'computers' | 'approvals' | 'activity'
const tabs = computed<Tab[]>(() => props.model.people.length
  ? ['employees', 'computers', 'approvals', 'activity'] : ['activity', 'approvals'])
const tab = ref<Tab>(tabs.value[0])
const status = ref('')
const query = ref('')
const personFilter = ref('')
const revoked = ref(false)
const expanded = ref('')
const selected = ref<string[]>([])
const statuses = computed(() => tab.value === 'employees'
  ? ['active', 'paused', 'needsPairing'] : ['active', 'paused', 'reauthorize'])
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
function expand(id: string) { expanded.value = expanded.value === id ? '' : id }
function choose(name: Tab) {
  tab.value = name
  void nextTick(() => document.getElementById('harness-tab-' + name)?.focus())
}
function navigate(event: KeyboardEvent) {
  const names = tabs.value
  const i = names.indexOf(tab.value)
  const target = { ArrowLeft: (i + names.length - 1) % names.length, ArrowRight: (i + 1) % names.length,
    Home: 0, End: names.length - 1 }[event.key]
  if (target === undefined) return
  event.preventDefault()
  choose(names[target])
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
.directory { container-type: inline-size; overflow-wrap: anywhere; }
.tabs-row { display: flex; flex-wrap: wrap; column-gap: var(--ag-g-24); margin-bottom: var(--ag-g-15); border-bottom: 1px solid var(--ag-rule); }
.tabs-row button { position: relative; min-height: var(--ag-control); }
.search { flex: 1 1 18rem; min-width: 0; }
.filter { width: auto; max-width: 100%; }
.check { display: flex; gap: var(--ag-g-9); align-items: center; }
.check input { flex: none; }
.batch { padding: var(--ag-g-12) var(--ag-g-15); background: var(--ag-zone-tint); }
[role='tabpanel'] { border: 1px solid var(--ag-rule); }
.filters { padding: var(--ag-box-y) var(--ag-box-x); margin: 0; }
.roster { table-layout: fixed; width: 100%; text-align: start; }
.roster th:first-child { width: 17%; }
.roster th:nth-child(2) { width: 16%; }
.roster th:nth-child(3) { width: 16%; }
.roster th:nth-child(4) { width: 27%; }
.roster th { border-top: 1px solid var(--ag-rule); background: var(--ag-paper-2); }
.roster td { vertical-align: top; }
.roster .ag-status { margin-top: var(--ag-g-5); white-space: normal; }
.roster .expanded { background: var(--ag-zone-tint); }
.request-link { text-decoration: underline; text-underline-offset: 3px; text-align: start; margin-top: var(--ag-g-9); }
.created, .detail-heading, .entry { display: flex; gap: var(--ag-g-15); align-items: center; justify-content: space-between; flex-wrap: wrap; }
.created { background: var(--ag-zone-tint); padding: var(--ag-box-y) var(--ag-box-x); margin-bottom: var(--ag-g-12); }
.created > div:first-child { flex: 1 1 18rem; }
.created p { margin-top: var(--ag-g-5); }
.created .ag-toolbar, .roster .ag-toolbar { flex-wrap: wrap; min-width: 0; }
.detail-heading { padding: var(--ag-g-9) 0 var(--ag-g-15); }
.detail-heading > div:first-child { flex: 1 1 20rem; }
.entry { display: grid; grid-template-columns: 1fr 1fr 2fr auto; }
.entry, .inset, .footnote { border-top: 1px solid var(--ag-rule); padding: var(--ag-box-y) var(--ag-box-x); }
.audit { grid-template-columns: 1fr 1fr 1fr auto; }
.caption, .footnote, .detail-heading p, .request-link { font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); }
.caption, .footnote, .detail-heading p { opacity: .75; }
@container (max-width: 980px) {
  .roster, .roster tbody { display: block; }
  .roster thead { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
  .roster tbody tr { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); border-top: 1px solid var(--ag-rule); }
  .roster tr td { display: block; min-width: 0; border: 0; }
  .roster td:last-child { grid-column: 1 / -1; }
  .roster td[data-label]::before { display: block; content: attr(data-label); opacity: .72; font-size: var(--ag-type-caption); }
  .entry { grid-template-columns: repeat(2, minmax(0,1fr)); }
}
@container (max-width: 560px) {
  .roster tbody tr, .entry { grid-template-columns: minmax(0, 1fr); }
  .created .ag-toolbar { width: 100%; }
  .created .btn { flex: 1 1 auto; }
  .tabs-row { column-gap: var(--ag-g-15); }
  .filter, .search { width: 100%; flex-basis: 100%; }
  .entry { gap: var(--ag-g-9); }
  .footnote, .detail-heading p { font-size: var(--ag-type-body); line-height: var(--ag-lead-body); }
}
</style>
