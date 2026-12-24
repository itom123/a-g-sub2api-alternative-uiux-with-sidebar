<template>
  <div ref="containerRef" data-test="excluded-accounts-section">
    <SetSection :title="t('admin.riskControl.excludedAccounts.title')">
      <template v-if="modelValue.length" #right>
        <button type="button" data-test="excluded-accounts-clear" class="btn btn-secondary" @click="clearAll">
          {{ t('admin.riskControl.excludedAccounts.clearAll') }}
        </button>
      </template>
      <div class="ag-wide">
        <PickList
          v-model="searchQuery"
          type="search"
          test-prefix="excluded-account"
          :label="t('admin.riskControl.excludedAccounts.searchPlaceholder')"
          :placeholder="scopeEmpty ? t('admin.riskControl.excludedAccounts.selectGroupFirst') : t('admin.riskControl.excludedAccounts.searchPlaceholder')"
          :disabled="scopeEmpty"
          :open="showDropdown && !scopeEmpty"
          :loading="searching"
          :options="searchResults.map((item) => ({ ...pickItem(item), picked: selectedIdSet.has(item.id) }))"
          :chosen="modelValue.map(pickItem)"
          :empty-label="t('admin.riskControl.excludedAccounts.noSearchResults')"
          :remove-label="t('common.delete')"
          :picked-label="t('admin.riskControl.excludedAccounts.alreadyAdded')"
          @search="scheduleSearch"
          @focus="handleFocus"
          @pick="pickAccount"
          @remove="removeAccount"
        />
        <!-- These requests are never checked: that has to be read before an account is added. -->
        <p class="input-hint" data-keep>{{ t('admin.riskControl.excludedAccounts.hint') }}</p>
      </div>
    </SetSection>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { adminAPI } from '@/api/admin'
import type { ContentModerationExcludedAccount } from '@/api/admin/riskControl'
import PickList from '@/components/admin/settings/PickList.vue'
import SetSection from '@/components/common/SetSection.vue'
import { useAppStore } from '@/stores/app'
import { extractApiErrorMessage } from '@/utils/apiError'

const props = defineProps<{
  modelValue: ContentModerationExcludedAccount[]
  allGroups: boolean
  groupIds: number[]
}>()

const emit = defineEmits<{
  (event: 'update:modelValue', value: ContentModerationExcludedAccount[]): void
}>()

const { t } = useI18n()
const appStore = useAppStore()
const containerRef = ref<HTMLElement | null>(null)
const searchQuery = ref('')
const searchResults = ref<ContentModerationExcludedAccount[]>([])
const searching = ref(false)
const showDropdown = ref(false)
let searchTimer: ReturnType<typeof setTimeout> | null = null
let searchRequestId = 0

const scopeEmpty = computed(() => !props.allGroups && props.groupIds.length === 0)

const selectedIdSet = computed(() => new Set(props.modelValue.map((item) => item.id)))

const pickItem = (account: ContentModerationExcludedAccount) => ({
  id: account.id,
  label: account.name,
  note: [account.platform, account.type && formatAccountType(account.type)].filter(Boolean).join(' · '),
})

watch(
  () => [props.allGroups, props.groupIds.join(',')] as const,
  () => {
    searchRequestId += 1
    if (searchTimer) {
      clearTimeout(searchTimer)
      searchTimer = null
    }
    searching.value = false
    searchResults.value = []
    if (scopeEmpty.value) {
      showDropdown.value = false
    } else if (showDropdown.value) {
      void runSearch()
    }
  }
)

onMounted(() => {
  document.addEventListener('mousedown', handleOutsideClick)
})

onUnmounted(() => {
  document.removeEventListener('mousedown', handleOutsideClick)
  if (searchTimer) clearTimeout(searchTimer)
  searchRequestId += 1
})

function handleOutsideClick(event: MouseEvent) {
  const target = event.target as Node | null
  if (containerRef.value && target && !containerRef.value.contains(target)) {
    showDropdown.value = false
  }
}

function formatAccountType(type: string): string {
  switch (type.toLowerCase()) {
    case 'oauth':
      return 'OAuth'
    case 'apikey':
    case 'api_key':
      return 'API Key'
    case 'setup-token':
      return 'Setup Token'
    default:
      return type
  }
}

function handleFocus() {
  if (scopeEmpty.value) return
  showDropdown.value = true
  if (searchResults.value.length === 0 && !searching.value) {
    void runSearch()
  }
}

function scheduleSearch() {
  if (searchTimer) clearTimeout(searchTimer)
  if (scopeEmpty.value) {
    searchResults.value = []
    searching.value = false
    showDropdown.value = false
    return
  }
  showDropdown.value = true
  searching.value = true
  searchTimer = setTimeout(() => {
    void runSearch()
  }, 250)
}

async function runSearch() {
  if (scopeEmpty.value) {
    searchResults.value = []
    searching.value = false
    return
  }
  const requestId = ++searchRequestId
  searching.value = true
  try {
    const items = await adminAPI.riskControl.searchAccounts({
      search: searchQuery.value.trim() || undefined,
      all_groups: props.allGroups,
      group_ids: props.allGroups ? undefined : props.groupIds,
      limit: 20,
    })
    if (requestId === searchRequestId) {
      searchResults.value = Array.isArray(items) ? items : []
    }
  } catch (error: unknown) {
    if (requestId === searchRequestId) {
      searchResults.value = []
      appStore.showError(
        extractApiErrorMessage(error, t('admin.riskControl.excludedAccounts.searchFailed'))
      )
    }
  } finally {
    if (requestId === searchRequestId) {
      searching.value = false
    }
  }
}

function addAccount(account: ContentModerationExcludedAccount) {
  if (selectedIdSet.value.has(account.id)) return
  emit('update:modelValue', [...props.modelValue, account])
}

function pickAccount(accountId: number) {
  const account = searchResults.value.find((item) => item.id === accountId)
  if (account) addAccount(account)
}

function removeAccount(accountId: number) {
  emit(
    'update:modelValue',
    props.modelValue.filter((item) => item.id !== accountId)
  )
}

function clearAll() {
  emit('update:modelValue', [])
}
</script>
