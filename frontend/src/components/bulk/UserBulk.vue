<template>
  <BulkBand :list="list" :acts="acts" />
  <BulkEditDialog :show="open === 'edit'" :title="t('bulk.edit')" :list="list" :fields="editFields" :update="update" @close="open = null" />
  <BulkEditDialog :show="open === 'balance'" :title="t('bulk.users.balance')" :list="list" :fields="balanceFields" :update="book" :summary="balanceTotal" :question="askWithdrawal" @close="open = null" />
  <BulkEditDialog :show="open === 'subscription'" :title="t('bulk.users.subscription')" :list="list" :fields="subscriptionFields" :update="assign" @close="open = null" />
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { adminAPI } from '@/api/admin'
import type { BulkList } from '@/composables/useBulkList'
import { useAppStore } from '@/stores/app'
import type { AdminGroup, AdminUser, UpdateUserRequest } from '@/types'
import { formatCny } from '@/utils/currency'
import { changeMembers, sharedValue, type MemberChange } from '@/utils/bulkRun'
import { isManagedOpenClawGroup } from '@/utils/openclaw'
import { MAX_TARGET_USERS } from '@/components/admin/announcements/targeting'
import BulkBand, { type BulkActItem } from './BulkBand.vue'
import BulkEditDialog from './BulkEditDialog.vue'
import type { BulkField, BulkValues } from './bulkFields'

const props = defineProps<{ list: BulkList<AdminUser> }>()
const { t } = useI18n()
const router = useRouter()
const appStore = useAppStore()

const open = ref<'edit' | 'balance' | 'subscription' | null>(null)
const groups = ref<AdminGroup[]>([])
const standardGroups = computed(() => groups.value.filter((group) => group.status === 'active' && group.subscription_type === 'standard' && !isManagedOpenClawGroup(group.name)))
// The managed ClawHub group is public too; a restriction must not cut a workspace off.
const publicGroups = computed(() => groups.value.filter((group) => group.status === 'active' && group.subscription_type === 'standard' && !group.is_exclusive).map((group) => group.id))
const packages = computed(() => groups.value.filter((group) => group.status === 'active' && group.subscription_type === 'subscription'))
const notAdmin = computed(() => props.list.rows.filter((user) => user.role !== 'admin'))

async function show(dialog: 'edit' | 'balance' | 'subscription') {
  if (dialog !== 'balance') {
    try {
      groups.value = await adminAPI.groups.getAll()
    } catch (error) {
      appStore.showError(props.list.errorText(error))
      return
    }
  }
  if (dialog === 'subscription' && !packages.value.length) {
    appStore.showError(t('common.noGroupsAvailable'))
    return
  }
  open.value = dialog
}

const editFields = computed<BulkField[]>(() => {
  const rows = props.list.rows
  return [
    { key: 'status', kind: 'select', label: t('common.status'), initial: sharedValue(rows, (user) => user.status), options: [{ value: 'active', label: t('common.active') }, { value: 'disabled', label: t('common.inactive') }] },
    { key: 'concurrency', kind: 'number', integer: true, min: 0, label: t('admin.users.columns.concurrency'), initial: sharedValue(rows, (user) => user.concurrency) },
    { key: 'rpm_limit', kind: 'number', integer: true, min: 0, label: t('admin.users.form.rpmLimit'), hint: t('admin.users.form.rpmLimitPlaceholder'), initial: sharedValue(rows, (user) => user.rpm_limit ?? 0) },
    { key: 'allowed_groups', kind: 'groups', label: t('admin.users.groups'), groups: standardGroups.value },
    { key: 'restrict_public_groups', kind: 'switch', label: t('admin.users.restrictPublicGroups'), hint: t('bulk.users.restrictHint'), initial: sharedValue(rows, (user) => user.restrict_public_groups ?? false) },
    { key: 'balance_overflow_admin_allowed', kind: 'switch', label: t('admin.users.form.balanceOverflowAdminAllowed'), initial: sharedValue(rows, (user) => user.balance_overflow_admin_allowed ?? true) },
    { key: 'applications_enabled', kind: 'switch', label: t('admin.users.form.applicationsEnabled'), hint: t('admin.users.form.applicationsEnabledHint'), initial: sharedValue(rows, (user) => user.applications_enabled ?? false) },
    { key: 'notes', kind: 'text', lines: 2, none: t('bulk.empty'), label: t('admin.users.notes'), initial: sharedValue(rows, (user) => user.notes ?? '') }
  ]
})

async function update(user: AdminUser, values: BulkValues) {
  const { allowed_groups: change, ...request } = values as Omit<UpdateUserRequest, 'allowed_groups'> & { allowed_groups?: MemberChange }
  // The row may have been read a while ago, on another page: its groups are read again before they are merged.
  const merges = Boolean(change) || request.restrict_public_groups !== undefined
  const groups = merges ? nextGroups(await adminAPI.users.getById(user.id), change, request.restrict_public_groups) : undefined
  return adminAPI.users.update(user.id, groups ? { ...request, allowed_groups: groups } : request)
}

/**
 * The groups to store, as the form of one user stores them. An account without the restriction can use every public group
 * and none of them is stored; with it, only the stored ones are left. So switching it on writes the public groups down
 * first, or the account would lose them all at once.
 */
function nextGroups(user: AdminUser, change: MemberChange | undefined, restrict: boolean | undefined): number[] | undefined {
  const was = user.restrict_public_groups ?? false
  const will = restrict ?? was
  if (!change && was === will) return undefined
  const open = new Set(publicGroups.value)
  const stored = user.allowed_groups ?? []
  const usable = was ? stored : [...new Set([...stored, ...open])]
  if (!will && change?.mode === 'remove' && change.ids.some((id) => open.has(id))) throw { message: t('bulk.users.publicStaysOpen') }
  const next = change ? changeMembers(usable, change) : usable
  return will ? next : next.filter((id) => !open.has(id))
}

const balanceFields = computed<BulkField[]>(() => [
  { key: 'operation', kind: 'choice', always: true, label: t('bulk.users.operation'), options: [{ value: 'add', label: t('admin.users.deposit') }, { value: 'subtract', label: t('admin.users.withdraw') }] },
  { key: 'amount', kind: 'money', always: true, above: 0, label: t('bulk.users.amountEach') },
  { key: 'notes', kind: 'text', always: true, lines: 2, label: t('admin.users.notes') }
])

const balanceTotal = (values: BulkValues, count: number) =>
  t('bulk.users.balanceTotal', { count, each: formatCny(values.amount), total: formatCny(values.amount * count) }, count)

/** Money that is taken away is asked for once more, with its sum. */
const askWithdrawal = (values: BulkValues, count: number) => values.operation === 'subtract'
  ? { title: t('bulk.users.balance'), subject: balanceTotal(values, count), message: t('bulk.users.withdrawEffect'), confirmText: t('bulk.actOn', { act: t('admin.users.withdraw'), count }), danger: true }
  : undefined

/** Changes whose answer never came: the account, what was asked, and the key that keeps it from being booked twice. */
const unanswered = new Map<number, { change: string; key: string }>()
async function book(user: AdminUser, values: BulkValues) {
  const change = JSON.stringify([values.operation, values.amount, values.notes])
  const open = unanswered.get(user.id)
  // It may be booked already. Another change now could make it two.
  if (open && open.change !== change) throw { message: t('bulk.users.balanceUnknown') }
  const key = open?.key ?? `bulk-balance-${user.id}-${globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`}`
  try {
    await adminAPI.users.updateBalance(user.id, values.amount, values.operation, values.notes, key)
    unanswered.delete(user.id)
  } catch (error) {
    const { status = 0, reason, code } = (error ?? {}) as { status?: number; reason?: string; code?: unknown }
    // Only a refusal says for certain that nothing was booked.
    if (status >= 400 && status < 500 && !/^IDEMPOTENCY_/.test(String(reason ?? code ?? ''))) {
      unanswered.delete(user.id)
      throw error
    }
    unanswered.set(user.id, { change, key })
    throw { message: t('bulk.users.balanceUnknown') }
  }
}

const subscriptionFields = computed<BulkField[]>(() => [
  { key: 'group_id', kind: 'select', always: true, label: t('admin.announcements.form.conditionSubscription'), options: packages.value.map((group) => ({ value: group.id, label: group.name })) },
  { key: 'validity_days', kind: 'number', always: true, integer: true, min: 1, max: 36500, initial: 30, label: t('bulk.users.days') }
])

async function assign(user: AdminUser, values: BulkValues) {
  const result = await adminAPI.subscriptions.bulkAssign({ user_ids: [user.id], group_id: values.group_id, validity_days: values.validity_days })
  if (result.failed_count) throw { message: result.errors?.[0]?.replace(/^user \d+: /, '') || t('common.error') }
  // The same package with the same end was there before: the server answers yes and changes nothing.
  const [now] = result.subscriptions ?? []
  const before = user.subscriptions?.find((subscription) => subscription.group_id === values.group_id)
  if (now && before && now.id === before.id && now.expires_at === before.expires_at) throw { message: t('bulk.users.hasPackage') }
}

/** The announcement form opens with these accounts as its audience. The browser's history carries them, not the address. */
function announce() {
  void router.push({ path: '/admin/announcements', state: { announceTo: [...props.list.ids] } })
}

const acts = computed<BulkActItem[]>(() => [
  { key: 'edit', label: t('bulk.edit'), onSelect: () => void show('edit') },
  { key: 'balance', label: t('bulk.users.balance'), onSelect: () => void show('balance') },
  { key: 'subscription', label: t('bulk.users.subscription'), onSelect: () => void show('subscription') },
  { key: 'announce', label: t('bulk.users.announce'), count: props.list.count > MAX_TARGET_USERS ? 0 : undefined, onSelect: announce },
  {
    key: 'delete',
    label: t('common.delete'),
    danger: true,
    count: notAdmin.value.length,
    why: t('bulk.users.adminsStay'),
    onSelect: () => void props.list.act(
      { verb: t('common.delete'), title: t('admin.users.bulkDelete.title'), message: t('admin.users.bulkDelete.confirm'), rows: notAdmin.value, danger: true },
      (user) => adminAPI.users.delete(user.id)
    )
  }
])
</script>
