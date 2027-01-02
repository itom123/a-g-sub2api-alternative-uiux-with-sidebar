<template>
  <!-- On the admin pages: an account looks like another model, brought no result, could not be tested for a day, or was
       switched off after an error (owner, 2 January 2027). What was read stays away until something new is wrong. Made like the popout for an ended login. -->
  <BaseDialog :show="shown" :title="copy.warnTitle" :z-index="60" @close="read">
    <ul class="warn-list">
      <li v-for="one in list" :key="one.account" class="warn-row">
        <span class="warn-name">
          <strong>{{ one.name }}</strong>
          <span class="warn-state" :data-tone="grave(one) ? 'crit' : undefined"><Icon :name="grave(one) ? 'exclamationTriangle' : 'clock'" size="sm" aria-hidden="true" /><span class="warn-words"><span>{{ fill(copy.warnings[one.kind], { n: one.models.length }) }} ·</span> <span>{{ one.serving ? copy.withCustomers : copy.noCustomers }}</span></span></span>
        </span>
        <button type="button" class="btn btn-secondary warn-look" @click="look(one)">{{ copy.look }}</button>
      </li>
    </ul>
    <template #footer><button type="button" class="btn btn-secondary" @click="read">{{ copy.gotIt }}</button></template>
  </BaseDialog>
</template>
<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { getModelCheckWarnings, type ModelCheckWarning } from '@/api/admin/modelCheck'
import BaseDialog from '@/components/common/BaseDialog.vue'
import Icon from '@/components/icons/Icon.vue'
import { fill } from '../messages'
import { useAdminCopy } from './messages'

const CHECK_EVERY = 5 * 60_000
const READ = 'ag_model_check_read'
const copy = useAdminCopy()
const router = useRouter()
const list = ref<ModelCheckWarning[]>([])
const shown = ref(false)

/** One key for each thing that is wrong, so that another model of the same account is news. */
const keys = () => list.value.flatMap(one => one.models.length ? one.models.map(pair => `${one.account}:${pair.model}>${pair.closest ?? ''}`) : [`${one.account}:${one.kind}`])
function known(): string[] {
  try { const saved: unknown = JSON.parse(localStorage.getItem(READ) ?? '[]'); return Array.isArray(saved) ? saved : [] } catch { return [] }
}
const keep = (read: string[]) => localStorage.setItem(READ, JSON.stringify(read))
function read() { shown.value = false; keep(keys()) }
const grave = (one: ModelCheckWarning) => one.kind === 'other' || one.kind === 'off'
/** An account that is switched off stands only in the list of accounts. */
function look(one: ModelCheckWarning) { read(); void router.push(one.kind === 'off' ? '/admin/accounts' : { path: '/weekly-check', query: { account: one.account } }) }

async function check() {
  if (document.visibilityState === 'hidden' || shown.value) return
  try { list.value = await getModelCheckWarnings() } catch { return } // the next check tries again
  const now = keys(), before = known().filter(key => now.includes(key)) // what was put right is news when it comes back
  keep(before)
  // Never over another dialog: the owner is in the middle of something.
  shown.value = now.some(key => !before.includes(key)) && !document.querySelector('.modal-overlay')
}
let timer: number | undefined
onMounted(() => { void check(); timer = window.setInterval(check, CHECK_EVERY); document.addEventListener('visibilitychange', check) })
onBeforeUnmount(() => { window.clearInterval(timer); document.removeEventListener('visibilitychange', check) })
</script>
<style scoped>
.warn-list { margin: 0; padding: 0; list-style: none; }
.warn-row { display: flex; align-items: center; justify-content: space-between; gap: var(--ag-space-05); min-height: var(--ag-size-xl); padding-block: var(--ag-space-03); }
:root body .warn-row + .warn-row:not(#ag) { border-top: 1px solid var(--ag-wall) !important; }
.warn-name { display: grid; min-width: 0; }
.warn-state { display: flex; align-items: center; gap: var(--ag-space-03); }
/* A line breaks between the two facts, never in one. */
.warn-words > span { display: inline-block; white-space: nowrap; }
.warn-look { flex: none; white-space: nowrap; }
/* The sheets of the system set the ink of all dialog text, so the alert takes the same strength. */
:root body .warn-state[data-tone='crit']:not(#ag):not(#ag) { color: var(--ag-crit-ink) !important; }
</style>
