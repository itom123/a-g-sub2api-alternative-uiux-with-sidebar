<template>
  <!-- Particular accounts: a search by name or address, then the accounts to tick. The chosen ones come first, so that they
       can be let go. A pasted list of addresses is looked up as a whole. -->
  <div class="user-picker">
    <SearchInput v-model="query" :placeholder="t('bulk.audience.findUsers')" @search="search" @keydown.enter.prevent />
    <button v-if="addresses.length > 1" type="button" class="btn btn-secondary" data-test="add-addresses" :disabled="loading" @click="addAddresses">
      {{ t('bulk.audience.addAddresses', { count: addresses.length }) }}
    </button>
    <p v-if="problem" role="alert" class="user-picker-problem">{{ problem }}</p>
    <div v-if="shown.length || (searched && !loading)" class="user-picker-list" :aria-busy="loading">
      <AccountPicks :accounts="shown" :picked="(account) => chosen.has(account.id)" @toggle="toggle" />
    </div>
    <button v-if="hidden > 0" type="button" class="btn btn-secondary" :disabled="loading" @click="showMore">{{ t('bulk.audience.moreUsers', { count: hidden }) }}</button>
  </div>
</template>

<script setup lang="ts">
import { computed, onUnmounted, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { adminAPI } from '@/api/admin'
import AccountPicks from '@/components/admin/payment/AccountPicks.vue'
import SearchInput from '@/components/common/SearchInput.vue'
import { extractApiErrorMessage } from '@/utils/apiError'
import type { AdminUser } from '@/types'
import { MAX_TARGET_USERS } from './targeting'

const ids = defineModel<number[]>({ required: true })
const { t } = useI18n()

const query = ref('')
const loading = ref(false)
const problem = ref('')
const results = shallowRef<AdminUser[]>([])
/** Accounts whose name is known. A saved rule has only their numbers. */
const known = shallowRef(new Map<number, AdminUser>())
const listed = ref(20)
const searched = ref(false)
let request = 0

const chosen = computed(() => new Set(ids.value))
const addresses = computed(() => [...new Set(query.value.split(/[\s,;，；、]+/).filter((part) => part.includes('@')).map((part) => part.toLowerCase()))])

const nameless = (id: number) => ({ id, email: `#${id}`, username: '' }) as AdminUser
const shown = computed(() => {
  const found = new Set(results.value.map((user) => user.id))
  const picked = ids.value.filter((id) => !found.has(id)).slice(0, listed.value).map((id) => known.value.get(id) ?? nameless(id))
  return [...picked, ...results.value]
})
const hidden = computed(() => {
  const found = new Set(results.value.map((user) => user.id))
  return ids.value.filter((id) => !found.has(id)).length - listed.value
})

function remember(users: AdminUser[]) {
  const next = new Map(known.value)
  users.forEach((user) => next.set(user.id, user))
  known.value = next
}

async function nameChosen() {
  const missing = ids.value.slice(0, listed.value).filter((id) => !known.value.has(id))
  const users: AdminUser[] = []
  for (let offset = 0; offset < missing.length; offset += 5) {
    const answers = await Promise.allSettled(missing.slice(offset, offset + 5).map((id) => adminAPI.users.getById(id, true)))
    answers.forEach((answer) => { if (answer.status === 'fulfilled') users.push(answer.value) })
  }
  if (users.length) remember(users)
}

function showMore() {
  listed.value += 20
  void nameChosen()
}

async function search() {
  if (addresses.value.length > 1) return
  const current = ++request
  problem.value = ''
  if (!query.value.trim()) {
    results.value = []
    searched.value = false
    loading.value = false
    return
  }
  loading.value = true
  try {
    const page = await adminAPI.users.list(1, 20, { search: query.value.trim(), include_subscriptions: false })
    if (current !== request) return
    results.value = page.items
    searched.value = true
    remember(page.items)
  } catch (error) {
    if (current === request) problem.value = extractApiErrorMessage(error, t('common.error'))
  } finally {
    if (current === request) loading.value = false
  }
}

/** Every address is looked up exactly; those without an account stay in the field. */
async function addAddresses() {
  const wanted = addresses.value
  const current = ++request
  loading.value = true
  problem.value = ''
  const found: AdminUser[] = []
  const lost: string[] = []
  try {
    for (let offset = 0; offset < wanted.length; offset += 5) {
      const part = wanted.slice(offset, offset + 5)
      const pages = await Promise.all(part.map((address) => adminAPI.users.list(1, 20, { search: address, include_subscriptions: false })))
      if (current !== request) return
      pages.forEach((page, index) => {
        const user = page.items.find((item) => item.email.toLowerCase() === part[index])
        if (user) found.push(user)
        else lost.push(part[index])
      })
    }
    const next = [...new Set([...ids.value, ...found.map((user) => user.id)])]
    if (next.length > MAX_TARGET_USERS) {
      problem.value = t('bulk.audience.problems.tooManyUsers')
      return
    }
    remember(found)
    results.value = []
    searched.value = false
    ids.value = next
    listed.value = Math.max(listed.value, 20)
    query.value = lost.join(', ')
    if (lost.length) problem.value = t('bulk.audience.unknownAddresses', { addresses: lost.join(', ') })
  } catch (error) {
    if (current === request) problem.value = extractApiErrorMessage(error, t('common.error'))
  } finally {
    if (current === request) loading.value = false
  }
}

function toggle(account: AdminUser, picked: boolean) {
  if (picked && ids.value.length >= MAX_TARGET_USERS) {
    problem.value = t('bulk.audience.problems.tooManyUsers')
    return
  }
  ids.value = picked ? [...ids.value.filter((id) => id !== account.id), account.id] : ids.value.filter((id) => id !== account.id)
}

watch(ids, () => { void nameChosen() }, { immediate: true })
onUnmounted(() => { request++ })
</script>

<style scoped>
.user-picker { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--ag-gap-set); min-width: 0; }
.user-picker-list { max-height: calc(var(--ag-band) * 5); overflow-y: auto; border: 1px solid var(--ag-rule); }
.user-picker-problem { margin: 0; overflow-wrap: anywhere; }
:root body .user-picker-problem:not(#ag) { color: var(--ag-crit-ink) !important; }
</style>
