<template>
  <BaseDialog :show="show" :title="t('admin.users.groups')" width="wide" @close="$emit('close')">
    <div v-if="user" class="ag-sections">
      <SetSection v-if="!loaded" :title="user.email" :level="4" bare>
        <DataTable class="ag-group-rows" :lines="1" :columns="columns" :data="[]" :loading="loading" :error="t('admin.users.failedToLoadGroups')" @retry="load" />
      </SetSection>
      <SetSection v-else :title="user.email" :level="4">
        <template v-if="publicGroupConfigs.length > 0" #default>
          <SettingRow class="ag-wide" :label="t('admin.users.restrictPublicGroups')" :hint="t('admin.users.restrictPublicGroupsHint')" :control-id="`${fieldId}-restrict`">
            <Toggle
              :id="`${fieldId}-restrict`"
              :model-value="restrictPublicGroups"
              compact
              :aria-label="t('admin.users.restrictPublicGroups')"
              data-testid="restrict-public-groups"
              @update:model-value="toggleRestrictPublicGroups"
            />
          </SettingRow>
        </template>
      </SetSection>
      <EmptyState v-if="loaded && groupConfigs.length === 0" :title="t('common.noGroupsAvailable')" />
      <template v-else-if="loaded">
        <!-- An exclusive group is granted row by row; an empty rate is the group's own. -->
        <SetSection v-if="exclusiveGroupConfigs.length > 0" :title="t('admin.users.exclusiveGroups')" :level="4" bare>
          <DataTable
            class="ag-group-rows"
            :lines="1"
            :columns="columns"
            :data="exclusiveGroupConfigs"
            row-key="groupId"
            selectable
            :selected-keys="selectedKeys(exclusiveGroupConfigs)"
            :selection-label="(config: GroupRateConfig) => config.groupName"
            @update:selected-keys="select(exclusiveGroupConfigs, $event)"
          >
            <template #cell-groupName="{ row }"><GroupBadge :name="row.groupName" :platform="row.platform" :show-rate="false" /></template>
            <template #cell-defaultRate="{ value }">{{ value }}x</template>
            <template #cell-customRate="{ row }">
              <input
                type="number"
                step="0.001"
                min="0.001"
                class="input ag-rate"
                :aria-label="`${t('admin.users.customRate')} · ${row.groupName}`"
                :value="row.customRate ?? ''"
                :placeholder="String(row.defaultRate)"
                @input="updateCustomRate(row.groupId, ($event.target as HTMLInputElement).value)"
              />
            </template>
          </DataTable>
        </SetSection>

        <!-- Public groups are open to everybody; only a restriction puts check marks in front of them. -->
        <SetSection v-if="publicGroupConfigs.length > 0" :title="restrictPublicGroups ? t('admin.users.publicGroupsRestricted') : t('admin.users.publicGroups')" :level="4" bare>
          <DataTable
            class="ag-group-rows"
            :lines="1"
            :columns="columns"
            :data="publicGroupConfigs"
            row-key="groupId"
            :selectable="restrictPublicGroups"
            :selected-keys="selectedKeys(publicGroupConfigs)"
            :selection-label="(config: GroupRateConfig) => config.groupName"
            @update:selected-keys="select(publicGroupConfigs, $event)"
          >
            <template #cell-groupName="{ row }"><GroupBadge :name="row.groupName" :platform="row.platform" :show-rate="false" /></template>
            <template #cell-defaultRate="{ value }">{{ value }}x</template>
            <template #cell-customRate="{ row }">
              <input
                type="number"
                step="0.001"
                min="0.001"
                class="input ag-rate"
                :aria-label="`${t('admin.users.customRate')} · ${row.groupName}`"
                :value="row.customRate ?? ''"
                :placeholder="String(row.defaultRate)"
                @input="updateCustomRate(row.groupId, ($event.target as HTMLInputElement).value)"
              />
            </template>
          </DataTable>
        </SetSection>
      </template>
    </div>

    <template #footer>
      <div>
        <button type="button" class="btn btn-secondary" @click="$emit('close')">{{ t('common.cancel') }}</button>
        <button type="button" class="btn btn-primary" :disabled="submitting || !loaded" @click="handleSave">
          {{ submitting ? t('common.saving') : t('common.save') }}
        </button>
      </div>
    </template>
  </BaseDialog>
</template>

<script setup lang="ts">
import { isManagedOpenClawGroup } from '@/utils/openclaw'
import { useId, ref, watch, computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAppStore } from '@/stores/app'
import { adminAPI } from '@/api/admin'
import { extractApiErrorMessage } from '@/utils/apiError'
import type { AdminUser, Group, GroupPlatform } from '@/types'
import type { Column } from '@/components/common/types'
import BaseDialog from '@/components/common/BaseDialog.vue'
import DataTable from '@/components/common/DataTable.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import GroupBadge from '@/components/common/GroupBadge.vue'
import SetSection from '@/components/common/SetSection.vue'
import SettingRow from '@/components/common/SettingRow.vue'
import Toggle from '@/components/common/Toggle.vue'

const fieldId = useId()

interface GroupRateConfig {
  groupId: number
  groupName: string
  platform: GroupPlatform
  isExclusive: boolean
  defaultRate: number
  customRate: number | null
  isSelected: boolean
}

const props = defineProps<{ show: boolean; user: AdminUser | null }>()
const emit = defineEmits(['close', 'success'])
const { t } = useI18n()
const appStore = useAppStore()

const groups = ref<Group[]>([])
const groupConfigs = ref<GroupRateConfig[]>([])
const originalGroupRates = ref<Record<number, number>>({}) // 记录原始专属倍率，用于检测删除
const loading = ref(false)
const loaded = ref(false)
const submitting = ref(false)
const restrictPublicGroups = ref(false)

const columns = computed<Column[]>(() => [
  { key: 'groupName', label: t('admin.users.group'), mobileRole: 'title' },
  { key: 'defaultRate', label: t('admin.users.defaultRate'), numeric: true, mobileRole: 'pair' },
  { key: 'customRate', label: t('admin.users.customRate'), mobileRole: 'pair' }
])

const exclusiveGroupConfigs = computed(() => groupConfigs.value.filter((c) => c.isExclusive))
const publicGroupConfigs = computed(() => groupConfigs.value.filter((c) => !c.isExclusive))

watch(
  () => props.show,
  (v) => {
    if (v && props.user) {
      load()
    }
  }
)

const load = async () => {
  loaded.value = false
  loading.value = true
  try {
    const res = await adminAPI.groups.list(1, 1000)
    // 只显示标准类型且活跃的分组
    groups.value = res.items.filter((g) => g.subscription_type === 'standard' && g.status === 'active')

    // 初始化配置
    const userAllowedGroups = props.user?.allowed_groups || []
    const userGroupRates = props.user?.group_rates || {}
    restrictPublicGroups.value = props.user?.restrict_public_groups ?? false

    // 保存原始专属倍率，用于检测删除操作
    originalGroupRates.value = { ...userGroupRates }

    groupConfigs.value = groups.value.filter(g => !isManagedOpenClawGroup(g.name)).map((g) => ({
      groupId: g.id,
      groupName: g.name,
      platform: g.platform,
      isExclusive: g.is_exclusive,
      defaultRate: g.rate_multiplier,
      customRate: userGroupRates[g.id] ?? null,
      // 专属分组：检查是否在 allowed_groups 中
      // 公开分组：未开启限制时恒可用；开启后同样以 allowed_groups 为准
      isSelected:
        g.is_exclusive || restrictPublicGroups.value ? userAllowedGroups.includes(g.id) : true,
    }))
    loaded.value = true
  } catch (error) {
    console.error('Failed to load groups:', error)
  } finally {
    loading.value = false
  }
}

const selectedKeys = (configs: GroupRateConfig[]) => configs.filter((c) => c.isSelected).map((c) => c.groupId)
const select = (configs: GroupRateConfig[], keys: Array<string | number>) => {
  for (const config of configs) config.isSelected = keys.includes(config.groupId)
}

// 关闭限制时把公开分组全部勾回，避免保存出一份"限制已关但只勾了两个"的误导状态。
const toggleRestrictPublicGroups = () => {
  restrictPublicGroups.value = !restrictPublicGroups.value
  if (!restrictPublicGroups.value) {
    for (const config of groupConfigs.value) {
      if (!config.isExclusive) config.isSelected = true
    }
  }
}

const updateCustomRate = (groupId: number, value: string) => {
  const config = groupConfigs.value.find((c) => c.groupId === groupId)
  if (config) {
    if (value === '' || value === null || value === undefined) {
      config.customRate = null
    } else {
      const numValue = parseFloat(value)
      config.customRate = isNaN(numValue) ? null : numValue
    }
  }
}

const handleSave = async () => {
  if (!props.user || !loaded.value) return
  submitting.value = true

  try {
    // 构建 allowed_groups：专属分组中被勾选的，以及开启限制后被勾选的公开分组。
    // 未开启限制时不写入公开分组，保持该表"额外授予"的原有语义。
    const allowedGroups = groupConfigs.value
      .filter((c) => c.isSelected && (c.isExclusive || restrictPublicGroups.value))
      .map((c) => c.groupId)

    // 构建 group_rates
    // - 有新专属倍率: 设置为该值
    // - 原本有专属倍率但现在被清空: 设置为 null（表示删除）
    const groupRates: Record<number, number | null> = {}
    for (const c of groupConfigs.value) {
      const hadOriginalRate = originalGroupRates.value[c.groupId] !== undefined

      if (c.customRate !== null) {
        // 有专属倍率
        groupRates[c.groupId] = c.customRate
      } else if (hadOriginalRate) {
        // 原本有专属倍率，现在被清空，需要显式删除
        groupRates[c.groupId] = null
      }
    }

    await adminAPI.users.update(props.user.id, {
      allowed_groups: allowedGroups,
      restrict_public_groups: restrictPublicGroups.value,
      group_rates: Object.keys(groupRates).length > 0 ? groupRates : undefined,
    })

    appStore.showSuccess(t('admin.users.groupConfigUpdated'))
    emit('success')
    emit('close')
  } catch (error) {
    console.error('Failed to update user group config:', error)
    appStore.showError(extractApiErrorMessage(error, t('admin.users.failedToUpdateAllowedGroups')))
  } finally {
    submitting.value = false
  }
}
</script>

<style scoped>
/* The rates stand on the same two lines in both lists, with check marks in front of the names or without. */
:root body .ag-sections .ag-group-rows :deep(tr > [data-column='groupName']):not(#ag):not(#ag) { width: auto; }
:root body .ag-sections .ag-group-rows :deep(tr > :is([data-column='defaultRate'], [data-column='customRate'])):not(#ag):not(#ag) { width: 25%; }
/* A group is one line, so its rate is a dense field: 32px in a row of 48. A card keeps the 40px a finger needs. */
:root body .ag-rate.input:not(#ag):not(#ag) { width: 100%; max-width: 144px; height: var(--ag-control-sm); min-height: var(--ag-control-sm); text-align: center; appearance: textfield; }
:root body .data-card .ag-rate.input:not(#ag):not(#ag) { max-width: none; height: var(--ag-control); min-height: var(--ag-control); }
/* On a card the default stands level with the field beside it. */
.ag-group-rows :deep(.data-card [data-field='defaultRate'] .data-card-value) { display: flex; align-items: center; min-height: var(--ag-control); }
.ag-group-rows :deep(td .ag-group-name) { -webkit-line-clamp: 1; word-break: break-all; }
:root body .ag-sections :deep(.ag-group-rows .data-card .ag-group-name):not(#ag) { font-size: var(--ag-type-body); font-weight: 600; line-height: var(--ag-lead-body); }
.ag-rate::-webkit-outer-spin-button, .ag-rate::-webkit-inner-spin-button { margin: 0; appearance: none; }
</style>
