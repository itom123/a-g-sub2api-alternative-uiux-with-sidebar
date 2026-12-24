<template>
  <SetSection bare :level="2" :title="t('adminAccessKeys.title')">
    <template #left>
      <RefreshButton :loading="loading" :label="t('adminAccessKeys.refresh')" @refresh="!busy && !loading && load()" />
    </template>
    <template #right>
      <button type="button" data-test="create" class="btn btn-secondary" :disabled="busy || loading || !loaded" @click="edit()">
        <Icon name="plus" size="sm" aria-hidden="true" />
        {{ t('adminAccessKeys.create') }}
      </button>
    </template>
    <div ref="frame" class="ag-sections">
      <p v-if="error && !draft && loaded" role="alert" class="key-line" data-tone="crit">{{ error }}</p>
      <p v-if="notice" role="status" class="key-line">{{ notice }}</p>
      <!-- The one moment the whole key can be read: the warning, the key, and the two ways on. -->
      <template v-if="secret">
        <p class="key-line" data-tone="warn">{{ t('adminAccessKeys.secretWarning') }}</p>
        <p class="key-line"><code class="select-all break-all">{{ secret }}</code></p>
        <div class="ag-floor">
          <button type="button" data-test="dismiss-secret" class="btn btn-secondary" @click="secret = ''">{{ t('adminAccessKeys.dismissSecret') }}</button>
          <button type="button" class="btn btn-primary" @click="copySecret">{{ t('adminAccessKeys.copySecret') }}</button>
        </div>
      </template>
      <DataTable :cards="compactCards" :columns="columns" :data="items" :loading="loading && !items.length" row-key="id">
        <template #cell-name="{ row }">
          <span class="ag-cell-lines">
            <span class="max-w-full truncate" :title="row.name">{{ row.name }}</span>
            <span v-if="row.description" class="max-w-full truncate" :title="row.description">{{ row.description }}</span>
          </span>
        </template>
        <template #cell-key_prefix="{ row }"><code>{{ row.key_prefix }}…</code></template>
        <template #cell-status="{ row }"><span class="badge" :class="statusClass(row)">{{ status(row) }}</span></template>
        <template #cell-policy="{ row }">
          <!-- What the key may do; each rule in full hangs from the count. -->
          <HelpTooltip :spaced="false" width-class="w-96">
            <template #trigger>
              <span v-if="row.policy.full_access" class="badge badge-danger">{{ t('adminAccessKeys.fullAccessLabel') }}</span>
              <span v-else class="ag-cell-lines key-summary"><span v-for="part in summaryLines(row)" :key="part">{{ part }}</span></span>
            </template>
            <ul class="key-rules" :aria-label="t('adminAccessKeys.summaryLabel')">
              <li v-if="row.policy.full_access">{{ t('adminAccessKeys.rulesSuspended') }}</li>
              <li v-for="(rule, index) in row.policy.rules" :key="index">{{ t('adminAccessKeys.ruleLine', { index: Number(index) + 1, summary: ruleSummary(rule) }) }}</li>
              <li v-if="!row.policy.full_access && !row.policy.rules.length">{{ t('adminAccessKeys.noGroups') }}</li>
            </ul>
          </HelpTooltip>
        </template>
        <template #cell-expires_at="{ row }">
          <span v-if="row.expires_at" class="ag-cell-lines"><span v-for="part in timeParts(row.expires_at)" :key="part">{{ part }}</span></span>
          <template v-else>{{ t('adminAccessKeys.never') }}</template>
        </template>
        <template #cell-last_used_at="{ row }">
          <span class="ag-cell-lines">
            <span>{{ row.last_used_at ? formatDateTime(row.last_used_at) : t('adminAccessKeys.neverUsed') }}</span>
            <span v-if="row.last_used_ip">{{ row.last_used_ip }}</span>
          </span>
        </template>
        <template #cell-actions="{ row, mobile }">
          <RowActions
            :mobile="mobile"
            :label="`${t('common.actions')} · ${row.name}`"
            :actions="row.revoked_at ? [
              { key: 'delete', icon: 'trash', label: t('adminAccessKeys.deleteRecord'), tone: 'danger', disabled: busy, onSelect: () => deleteRecord(row) }
            ] : [
              { key: 'edit', icon: 'edit', label: mobile ? t('common.edit') : t('adminAccessKeys.editPermissions'), disabled: busy, onSelect: () => edit(row) },
              { key: 'toggle', icon: row.enabled ? 'ban' : 'checkCircle', label: row.enabled ? t('adminAccessKeys.disable') : t('adminAccessKeys.enable'), disabled: busy, onSelect: () => toggle(row) },
              { key: 'rotate', icon: 'sync', label: t('adminAccessKeys.rotate'), disabled: busy, onSelect: () => rotateKey(row) },
              { key: 'revoke', icon: 'trash', label: t('adminAccessKeys.revoke'), tone: 'danger', disabled: busy, onSelect: () => revokeKey(row) }
            ]"
          />
        </template>
        <!-- After a failed load nobody knows whether there are keys. -->
        <template #empty><EmptyState :role="error && !loaded ? 'alert' : 'status'" :title="t(error && !loaded ? 'admin.settings.failedToLoad' : 'adminAccessKeys.empty')" :description="error && !loaded ? error : undefined" :retry="Boolean(error) && !loaded" @retry="load" /></template>
      </DataTable>
    </div>
  </SetSection>

  <!-- One key: who and how long, what it may touch, what it may do everywhere. -->
  <BaseDialog :show="!!draft" :title="editingID ? t('adminAccessKeys.editTitle') : t('adminAccessKeys.createTitle')" width="wide" @close="draft = null">
    <DialogViews v-if="draft" :model-value="view" :tabs="views" :label="t('adminAccessKeys.summaryLabel')" :id-base="idBase" @update:model-value="view = $event as KeyView">
      <template v-if="error" #band><p role="alert" class="key-line" data-tone="crit">{{ error }}</p></template>
      <template #basic>
        <p v-if="error && draft.policy.full_access" role="alert" class="key-line" data-tone="crit">{{ error }}</p>
        <div class="ag-form">
          <div>
            <label :for="`${idBase}-name`" class="input-label">{{ t('adminAccessKeys.name') }}</label>
            <input :id="`${idBase}-name`" v-model="draft.name" data-test="name" class="input" maxlength="100" />
          </div>
          <div>
            <label :for="`${idBase}-expiration`" class="input-label">{{ t('adminAccessKeys.expiration') }}</label>
            <input :id="`${idBase}-expiration`" v-model="expiration" type="datetime-local" class="input" />
            <p class="input-hint">{{ t('adminAccessKeys.expirationHint') }}</p>
          </div>
          <div>
            <label :for="`${idBase}-description`" class="input-label">{{ t('adminAccessKeys.description') }}</label>
            <textarea :id="`${idBase}-description`" v-model="draft.description" class="input" rows="3" maxlength="1000" />
          </div>
          <div>
            <label :for="`${idBase}-ips`" class="input-label">{{ t('adminAccessKeys.allowedIps') }}</label>
            <textarea :id="`${idBase}-ips`" v-model="ips" class="input" rows="3" placeholder="192.0.2.1&#10;2001:db8::/32" />
            <p class="input-hint">{{ t('adminAccessKeys.allowedIpsHint') }}</p>
          </div>
          <SettingRow :label="t('adminAccessKeys.enabled')">
            <Toggle v-model="draft.enabled" compact data-test="enabled" :aria-label="t('adminAccessKeys.enabled')" />
          </SettingRow>
          <SettingRow :label="t('adminAccessKeys.fullAccessLabel')">
            <Toggle data-test="full-access" compact :model-value="draft.policy.full_access || fullAccessPrompt" :disabled="busy" :aria-label="t('adminAccessKeys.fullAccessLabel')" @update:model-value="changeFullAccess" />
          </SettingRow>
        </div>
        <template v-if="draft.policy.full_access">
          <p class="key-line" data-tone="crit">{{ t('adminAccessKeys.fullAccessWarning') }}</p>
          <p class="key-line">{{ t('adminAccessKeys.rulesSuspended') }}</p>
        </template>
      </template>
      <template #rules>
        <fieldset :disabled="busy" class="key-panel">
          <div class="ag-sections">
            <p class="key-line">{{ t('adminAccessKeys.authorizationHint') }}</p>
            <p class="key-line" data-tone="warn">{{ t('adminAccessKeys.sharedAccountWarning') }}</p>
            <SetSection v-for="(rule, index) in draft.policy.rules" :key="index" bare :title="t('adminAccessKeys.ruleLegend', { index: index + 1 })">
              <template #right>
                <button type="button" class="btn btn-secondary" :aria-label="`${t('adminAccessKeys.removeRule')} ${index + 1}`" @click="draft.policy.rules.splice(index, 1)">{{ t('common.remove') }}</button>
              </template>
              <div class="ag-sections">
                <div class="ag-form">
                  <SettingRow :label="t('adminAccessKeys.allGroups')"><Toggle v-model="rule.all_groups" compact :aria-label="t('adminAccessKeys.allGroups')" /></SettingRow>
                  <SettingRow :label="t('adminAccessKeys.includeUngrouped')"><Toggle v-model="rule.include_ungrouped" compact :aria-label="t('adminAccessKeys.includeUngrouped')" /></SettingRow>
                </div>
                <template v-if="!rule.all_groups">
                  <p class="key-head" aria-hidden="true">{{ t('adminAccessKeys.groups') }}</p>
                  <CheckGrid v-model="rule.group_ids" class="key-groups" :data-test="`groups-${index}`" :label="t('adminAccessKeys.groups')" :options="groupOptions" />
                </template>
                <p class="key-head" aria-hidden="true">{{ t('adminAccessKeys.platforms') }}</p>
                <CheckGrid v-model="rule.platforms" :label="t('adminAccessKeys.platforms')" :options="platformOptions" />
                <p class="key-head" aria-hidden="true">{{ t('adminAccessKeys.accountTypes') }}</p>
                <CheckGrid v-model="rule.account_types" :label="t('adminAccessKeys.accountTypes')" :options="accountTypeOptions" />
                <p class="key-head" aria-hidden="true">{{ t('adminAccessKeys.accountOperations') }}</p>
                <CheckGrid v-model="rule.permissions" :label="t('adminAccessKeys.accountOperations')" :options="permissionOptions(accountPermissions)" />
                <template v-if="groupPermissions.length">
                  <p class="key-head" aria-hidden="true">{{ t('adminAccessKeys.groupOperations') }}</p>
                  <CheckGrid v-model="rule.permissions" :label="t('adminAccessKeys.groupOperations')" :options="permissionOptions(groupPermissions)" />
                  <p class="key-line" data-tone="warn">{{ t('adminAccessKeys.modelAllowlistHint') }}</p>
                </template>
              </div>
            </SetSection>
            <div class="ag-floor">
              <button type="button" data-test="add-rule" class="btn btn-secondary" @click="draft.policy.rules.push(emptyRule())">
                <Icon name="plus" size="sm" aria-hidden="true" />
                {{ t('adminAccessKeys.addRule') }}
              </button>
            </div>
          </div>
        </fieldset>
      </template>
      <template #global>
        <fieldset :disabled="busy" class="key-panel">
          <!-- A ledger: the area at the left, its permissions at the right. -->
          <div class="ag-sections">
            <div v-for="category in globalCategories" :key="category.name" class="key-ledger">
              <h4>{{ category.name }}</h4>
              <CheckGrid v-model="draft.policy.global_permissions" :label="category.name" :options="permissionOptions(category.permissions)" />
            </div>
          </div>
        </fieldset>
      </template>
    </DialogViews>
    <template #footer>
      <button type="button" class="btn btn-secondary" :disabled="busy" @click="draft = null">{{ t('adminAccessKeys.cancel') }}</button>
      <button type="button" data-test="save" class="btn btn-primary" :disabled="busy || fullAccessPrompt" @click="save">{{ busy ? t('adminAccessKeys.processing') : t('adminAccessKeys.save') }}</button>
    </template>
  </BaseDialog>

  <BaseDialog :show="fullAccessPrompt" :title="t('adminAccessKeys.fullAccessConfirmTitle')" width="normal" @close="cancelFullAccess">
    <div class="ag-ask">
      <p class="text-red-700 dark:text-red-300">{{ t('adminAccessKeys.fullAccessWarning') }}</p>
      <label class="key-phrase">
        <span>{{ t('adminAccessKeys.fullAccessPhraseHint', { phrase: t('adminAccessKeys.fullAccessPhrase') }) }}</span>
        <input v-model="fullAccessPhrase" data-test="full-access-phrase" class="input" autocomplete="off" />
      </label>
    </div>
    <template #footer>
      <button type="button" data-test="full-access-cancel" class="btn btn-secondary" @click="cancelFullAccess">{{ t('adminAccessKeys.cancel') }}</button>
      <button type="button" data-test="full-access-confirm" class="btn btn-danger" :disabled="fullAccessPhrase !== t('adminAccessKeys.fullAccessPhrase')" @click="confirmFullAccess">{{ t('adminAccessKeys.fullAccessConfirmTitle') }}</button>
    </template>
  </BaseDialog>
  <TotpStepUpDialog :controller="stepUp" />
  <ActionDialog v-if="pendingAction" :request="pendingAction" />
</template>

<script setup lang="ts">
import ActionDialog from '@/components/common/ActionDialog.vue'
import { useActionDialog } from '@/composables/useActionDialog'
import { computed, onMounted, ref, useId, watch } from 'vue'
import { useElementSize } from '@vueuse/core'
import { useI18n } from 'vue-i18n'
import * as api from '@/api/admin/adminAccessKeys'
import type { AccessRule, AdminKey, AdminKeyInput, Permission } from '@/api/admin/adminAccessKeys'
import { getAllIncludingInactive } from '@/api/admin/groups'
import { CONCRETE_PLATFORM_OPTIONS } from '@/constants/platforms'
import BaseDialog from '@/components/common/BaseDialog.vue'
import DataTable from '@/components/common/DataTable.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import HelpTooltip from '@/components/common/HelpTooltip.vue'
import RefreshButton from '@/components/common/RefreshButton.vue'
import RowActions from '@/components/common/RowActions.vue'
import SetSection from '@/components/common/SetSection.vue'
import SettingRow from '@/components/common/SettingRow.vue'
import Toggle from '@/components/common/Toggle.vue'
import DialogViews from '@/components/admin/group/DialogViews.vue'
import type { Column } from '@/components/common/types'
import Icon from '@/components/icons/Icon.vue'
import CheckGrid from './CheckGrid.vue'
import { timeParts } from './timeParts'
import TotpStepUpDialog from '@/components/auth/TotpStepUpDialog.vue'
import { useAdminAccessKeyPermissions } from '@/composables/useAdminAccessKeyPermissions'
import { isStepUpCancelled, useStepUp } from '@/composables/useStepUp'
import { formatDateTime } from '@/utils/format'

const { t, locale } = useI18n()
const { pendingAction, confirmAction } = useActionDialog()
const { permissionLabel, permissionCategory } = useAdminAccessKeyPermissions()
const stepUp = useStepUp()
const items = ref<AdminKey[]>([])
const permissions = ref<Permission[]>([])
const groups = ref<{ id: number; name: string }[]>([])
const loading = ref(false)
const loaded = ref(false)
const busy = ref(false)
const error = ref('')
const notice = ref('')
const secret = ref('')
const draft = ref<AdminKeyInput | null>(null)
const editingID = ref('')
const expiration = ref('')
const initialExpiration = ref('')
const ips = ref('')
const fullAccessPrompt = ref(false)
const fullAccessPhrase = ref('')
const fullAccessConfirmed = ref(false)
// 切换语言后重新阅读当前语言的风险说明，不能复用尚未保存的扩权确认。
watch(locale, () => {
  if (fullAccessConfirmed.value && draft.value) draft.value.policy.full_access = false
  fullAccessConfirmed.value = false
  cancelFullAccess()
})
const idBase = useId()
type KeyView = 'basic' | 'rules' | 'global'
const view = ref<KeyView>('basic')
// Full access suspends every rule, so there is nothing to choose behind the other two tabs.
const views = computed<Array<{ value: KeyView; label: string; count?: number }>>(() => [
  { value: 'basic' as const, label: t('adminAccessKeys.tabBasic') },
  ...(draft.value?.policy.full_access ? [] : [
    { value: 'rules' as const, label: t('adminAccessKeys.tabRules'), count: draft.value?.policy.rules.length },
    { value: 'global' as const, label: t('adminAccessKeys.tabGlobal'), count: draft.value?.policy.global_permissions.length },
  ]),
])
const columns = computed<Column[]>(() => [
  { key: 'name', label: t('adminAccessKeys.name'), width: 168, mobileRole: 'title' },
  { key: 'key_prefix', label: t('adminAccessKeys.prefix'), width: 100, mobileRole: 'lead' },
  { key: 'status', label: t('common.status'), width: 100, mobileRole: 'corner' },
  { key: 'policy', label: t('adminAccessKeys.accessLabel'), width: 132, mobileRole: 'block' },
  { key: 'expires_at', label: t('adminAccessKeys.expiration'), width: 108, mobileRole: 'pair' },
  { key: 'last_used_at', label: t('adminAccessKeys.lastUsedLabel'), width: 172, mobileRole: 'pair' },
  { key: 'actions', label: t('common.actions'), width: 144 },
])
const frame = ref<HTMLElement | null>(null)
const { width: frameWidth } = useElementSize(frame)
const compactCards = computed(() => frameWidth.value > 0 && frameWidth.value < 900)
const accountTypes = ['oauth', 'setup-token', 'apikey', 'upstream', 'bedrock', 'service_account']
const accountTypeOptions = accountTypes.map(type => ({ value: type, label: type }))
const platformOptions = CONCRETE_PLATFORM_OPTIONS.map(platform => ({ value: String(platform.value), label: platform.label }))
const groupOptions = computed(() => groups.value.map(group => ({ value: group.id, label: group.name })))
const permissionOptions = (list: Permission[]) => list.map(permission => ({ value: permission.id, label: permissionLabel(permission), title: permission.id }))
const accountPermissions = computed(() => permissions.value.filter(p => p.scope === 'account'))
const groupPermissions = computed(() => permissions.value.filter(p => p.scope === 'group'))
const globalCategories = computed(() => {
  const categories = new Map<string, Permission[]>()
  for (const permission of permissions.value.filter(p => p.scope === 'global')) {
    const name = permissionCategory(permission)
    categories.set(name, [...(categories.get(name) || []), permission])
  }
  return Array.from(categories, ([name, permissions]) => ({ name, permissions }))
})
// Go 的空切片可能序列化为 null；统一为空数组且不增加任何授权。
function normalizeItem(item: AdminKey): AdminKey {
  return { ...item, allowed_ips: item.allowed_ips ?? [], policy: {
    full_access: item.policy?.full_access ?? false,
    global_permissions: item.policy?.global_permissions ?? [],
    rules: (item.policy?.rules ?? []).map(rule => ({ ...rule,
      permissions: rule.permissions ?? [], group_ids: rule.group_ids ?? [],
      account_types: rule.account_types ?? [], platforms: rule.platforms ?? []
    }))
  } }
}
function ruleSummary(rule: AccessRule): string {
  const selectedGroups = rule.all_groups ? t('adminAccessKeys.allGroupsSummary') : rule.group_ids.map(id => groups.value.find(group => group.id === id)?.name || t('adminAccessKeys.groupFallback', { id })).join(t('adminAccessKeys.listSeparator')) || t('adminAccessKeys.noGroups')
  const groupLabel = selectedGroups + (rule.include_ungrouped ? t('adminAccessKeys.ungroupedSummary') : '')
  const types = rule.account_types.join(t('adminAccessKeys.listSeparator')) || t('adminAccessKeys.noAccountTypes')
  const platforms = rule.platforms.join(t('adminAccessKeys.listSeparator')) || t('adminAccessKeys.anyPlatform')
  return t('adminAccessKeys.ruleSummary', { groups: groupLabel, types, platforms, count: rule.permissions.length })
}
const summaryLines = (item: AdminKey) => t('adminAccessKeys.summary', { globals: item.policy.global_permissions.length, rules: item.policy.rules.length }).split(' · ')
function emptyRule(): AccessRule { return { permissions: [], group_ids: [], all_groups: false, include_ungrouped: false, account_types: [], platforms: [] } }
function report(e: unknown) { if (!isStepUpCancelled(e)) error.value = (e as { message?: string })?.message || t('adminAccessKeys.operationFailed') }
async function load() {
  loading.value = true
  error.value = ''
  try {
    const [result, allGroups] = await Promise.all([api.list(), getAllIncludingInactive()])
    items.value = (result.items ?? []).map(normalizeItem)
    permissions.value = result.permissions ?? []
    groups.value = allGroups ?? []
    loaded.value = true
  } catch (e) { report(e) } finally { loading.value = false }
}
function edit(item?: AdminKey) {
  error.value = ''; notice.value = ''; secret.value = ''
  cancelFullAccess()
  fullAccessConfirmed.value = false
  view.value = 'basic'
  editingID.value = item?.id || ''
  draft.value = item ? JSON.parse(JSON.stringify({ name: item.name, description: item.description, enabled: item.enabled, expires_at: item.expires_at, allowed_ips: item.allowed_ips, policy: item.policy })) : { name: '', description: '', enabled: true, expires_at: null, allowed_ips: [], policy: { rules: [emptyRule()], global_permissions: [] } }
  const date = item?.expires_at ? new Date(item.expires_at) : null
  expiration.value = date ? new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16) : ''
  initialExpiration.value = expiration.value
  ips.value = item?.allowed_ips.join('\n') || ''
}
function changeFullAccess(on: boolean) {
  if (!draft.value || busy.value) return
  if (on) {
    fullAccessPhrase.value = ''
    fullAccessPrompt.value = true
  } else {
    draft.value.policy.full_access = false
    fullAccessConfirmed.value = false
  }
}
function cancelFullAccess() {
  fullAccessPrompt.value = false
  fullAccessPhrase.value = ''
}
function confirmFullAccess() {
  if (!draft.value || fullAccessPhrase.value !== t('adminAccessKeys.fullAccessPhrase')) return
  draft.value.policy.full_access = true
  fullAccessConfirmed.value = true
  cancelFullAccess()
}
async function mutate(action: () => Promise<void>) {
  busy.value = true; error.value = ''; notice.value = ''; secret.value = ''
  try { await stepUp.run(action) } catch (e) { report(e) } finally { busy.value = false }
}
function replace(item: AdminKey) { items.value = [normalizeItem(item), ...items.value.filter(key => key.id !== item.id)] }
async function save() {
  if (!draft.value || busy.value || fullAccessPrompt.value) return
  if (!draft.value.name.trim()) { view.value = 'basic'; error.value = t('adminAccessKeys.nameRequired'); return }
  const date = expiration.value ? new Date(expiration.value) : null
  if (date && !Number.isFinite(date.getTime())) { view.value = 'basic'; error.value = t('adminAccessKeys.expirationInvalid'); return }
  const input: AdminKeyInput = JSON.parse(JSON.stringify(draft.value))
  input.confirm_full_access = !!input.policy.full_access && fullAccessConfirmed.value
  input.name = input.name.trim()
  // 未修改日期时保留服务端原值，避免丢失秒数、微秒或时区精度。
  if (expiration.value !== initialExpiration.value) input.expires_at = date?.toISOString() || null
  input.allowed_ips = ips.value.split(/[\n,]/).map(ip => ip.trim()).filter(Boolean)
  await mutate(async () => {
    if (editingID.value) replace(await api.update(editingID.value, input))
    else { const result = await api.create(input); replace(result.item); secret.value = result.key }
    draft.value = null
    notice.value = t('adminAccessKeys.saved')
  })
}
async function toggle(item: AdminKey) { await mutate(async () => { replace(await api.update(item.id, { name: item.name, description: item.description, enabled: !item.enabled, expires_at: item.expires_at, allowed_ips: item.allowed_ips, policy: item.policy })); notice.value = t('adminAccessKeys.statusUpdated') }) }
async function rotateKey(item: AdminKey) {
  if (!await confirmAction({
    title: t('adminAccessKeys.rotate'),
    message: t('adminAccessKeys.rotateConfirm', { name: item.name }),
    confirmText: t('adminAccessKeys.rotate'),
    danger: true
  })) return
  await mutate(async () => { const result = await api.rotate(item.id); replace(result.item); secret.value = result.key; notice.value = t('adminAccessKeys.rotated') })
}
async function revokeKey(item: AdminKey) {
  if (!await confirmAction({
    title: t('adminAccessKeys.revoke'),
    message: t('adminAccessKeys.revokeConfirm', { name: item.name }),
    confirmText: t('adminAccessKeys.revoke'),
    danger: true
  })) return
  await mutate(async () => { await api.revoke(item.id); replace({ ...item, enabled: false, revoked_at: new Date().toISOString() }); if (editingID.value === item.id) draft.value = null; notice.value = t('adminAccessKeys.revoked') })
}
async function deleteRecord(item: AdminKey) {
  if (busy.value || !item.revoked_at) return
  if (!await confirmAction({
    title: t('adminAccessKeys.deleteRecord'),
    message: t('adminAccessKeys.deleteConfirm', { name: item.name }),
    confirmText: t('adminAccessKeys.deleteRecord'),
    danger: true
  })) return
  await mutate(async () => {
    await api.deleteRecord(item.id)
    items.value = items.value.filter(key => key.id !== item.id)
    if (editingID.value === item.id) draft.value = null
    notice.value = t('adminAccessKeys.removed')
  })
}
async function copySecret() { try { await navigator.clipboard.writeText(secret.value); notice.value = t('adminAccessKeys.copied') } catch { error.value = t('adminAccessKeys.copyFailed') } }
function status(item: AdminKey) { return item.revoked_at ? t('adminAccessKeys.statusRevoked') : !item.enabled ? t('adminAccessKeys.statusDisabled') : item.expires_at && new Date(item.expires_at).getTime() <= Date.now() ? t('adminAccessKeys.statusExpired') : t('adminAccessKeys.statusEnabled') }
function statusClass(item: AdminKey) {
  if (item.revoked_at || !item.enabled) return 'badge-gray'
  return item.expires_at && new Date(item.expires_at).getTime() <= Date.now() ? 'badge-warning' : 'badge-success'
}
onMounted(load)
</script>

<style scoped>
:root body .key-line:not(#ag) { margin: 0; padding: var(--ag-space-04) var(--ag-pad-room); font-size: var(--ag-type-reading); line-height: var(--ag-lead-reading); text-align: center; text-wrap: balance; }
/* Balanced lines must not cut a Chinese word. */
@media (min-width: 768px) { :root:lang(zh) body .key-line:not(#ag) { word-break: keep-all; overflow-wrap: anywhere; } }
:root body .key-line[data-tone='warn']:not(#ag) { color: var(--ag-warn-ink) !important; }
:root body .key-line[data-tone='crit']:not(#ag) { color: var(--ag-crit-ink) !important; }
/* A dotted line says that more hangs from these two counts. */
.key-summary > span { text-decoration: underline dotted; text-underline-offset: 4px; }
.key-groups { max-height: 308px; overflow: auto; }
.key-rules { display: grid; gap: var(--ag-space-03); margin: 0; padding: 0; list-style: none; text-align: left; }
.key-panel { min-width: 0; margin: 0; padding: 0; border: 0; }
/* Inside a rule every list has a table's head, its words over the boxes. */
:root body .key-head:not(#ag) { display: flex; align-items: center; min-height: var(--ag-control); margin: 0; padding: var(--ag-space-02) var(--ag-pad-room); background: var(--ag-paper-2); font-size: var(--ag-type-body); font-weight: 600; line-height: var(--ag-lead-body); }
.key-ledger { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 3fr); gap: 1px; background: var(--ag-wall) !important; }
:root body .key-ledger > h4:not(#ag) { display: flex; align-items: center; margin: 0; padding: var(--ag-space-03) var(--ag-pad-room); background: var(--ag-paper-2); font-size: var(--ag-type-body); font-weight: 600; line-height: var(--ag-lead-body); }
.key-phrase { display: grid; gap: var(--ag-space-03); width: 100%; }
@media (max-width: 767px) { .key-ledger { grid-template-columns: minmax(0, 1fr); } }
</style>
