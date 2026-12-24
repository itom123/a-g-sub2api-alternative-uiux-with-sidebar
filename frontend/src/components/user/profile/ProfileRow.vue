<template>
  <!-- One thing of the account as one line: its name at the left wall (with what identifies it below), its state on the
       axis, what can be done at the right wall; where nothing can be done, the reason stands in that place. In half a page
       or on a phone the same four stand two by two: name and state, then what identifies it and what can be done. A thing
       without a state is two columns on every width. -->
  <div class="profile-row">
    <div class="profile-row-line" :data-given="heading ? undefined : ''" :data-plain="$slots.state ? undefined : ''">
      <div class="profile-row-name">
        <component :is="heading ? 'h4' : 'strong'" :title="heading ? undefined : name"><BreakingText :text="name" /></component>
        <span v-if="note" :title="note"><BreakingText v-if="note.includes('@')" :text="note" /><template v-else>{{ note }}</template></span>
      </div>
      <div v-if="$slots.state" class="profile-row-state"><slot name="state" /></div>
      <div class="profile-row-actions">
        <p v-if="reason" class="profile-row-reason">{{ reason }}</p>
        <slot name="actions" />
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import BreakingText from '@/components/common/BreakingText.vue'

defineProps<{ name: string; note?: string; heading?: boolean; reason?: string }>()
</script>

<style scoped>
.profile-row { container-type: inline-size; background: var(--ag-paper); }
.profile-row-line { display: grid; grid-template-columns: minmax(0, 1fr) fit-content(33.333%) minmax(0, 1fr); align-items: center; column-gap: var(--ag-u); min-height: var(--ag-g-64); padding: 8px calc(var(--ag-u) * 1.5); }
.profile-row-line > * { min-width: 0; }
.profile-row-name { display: grid; justify-items: start; }
:root body .profile-row-name > h4:not(#ag), :root body .profile-row-name > strong:not(#ag) { margin: 0; font-size: var(--ag-type-body); font-weight: 600; line-height: var(--ag-lead-body); overflow-wrap: anywhere; }
:root body .profile-row-name > span:not(#ag) { font-size: var(--ag-type-caption); line-height: 16px; overflow-wrap: anywhere; color: color-mix(in srgb, currentColor var(--ag-ink-2-share), transparent) !important; }
.profile-row-state { grid-column: 2; display: grid; justify-items: center; font-size: var(--ag-type-caption); line-height: 16px; text-align: center; text-wrap: balance; }
.profile-row-actions { grid-column: 3; display: flex; align-items: center; justify-content: flex-end; gap: var(--ag-u); }
:root body .profile-row-reason:not(#ag) { margin: 0; font-size: var(--ag-type-caption); line-height: 16px; text-align: right; text-wrap: balance; }
:root:lang(zh) body .profile-row-reason:not(#ag) { word-break: keep-all; overflow-wrap: anywhere; }
/* A word that acts: underlined, as tall as a finger, its last letter on the wall. */
:root body .profile-row-actions:not(#ag) :deep(button:not(.ag-switch)) { min-height: var(--ag-control); font-size: var(--ag-type-body); font-weight: 600; line-height: var(--ag-lead-body); text-align: right; white-space: nowrap; text-decoration: underline; text-decoration-color: color-mix(in srgb, currentColor 32%, transparent); text-underline-offset: 4px; }
:root body .profile-row-actions:not(#ag) :deep(button:not(.ag-switch, :disabled):hover) { text-decoration-color: currentColor; }
:root body .profile-row-actions:not(#ag) :deep(button:not(.ag-switch):disabled) { opacity: 1 !important; color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-3-share), transparent) !important; text-decoration: none; }
/* Half of the widest frame is 671px, the whole of a tablet 734px: the line between them. In one line the name and what
   identifies it have one line each too, so every row has the same height. */
@container (min-width: 43.001rem) {
  :root body .profile-row-name > *:not(#ag) { max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .profile-row-name :deep(wbr) { display: none; }
}
@container (max-width: 43rem) {
  .profile-row-line { grid-template-columns: minmax(0, 1fr) fit-content(50%); min-height: 80px; }
  .profile-row-name { grid-row: 1 / span 2; gap: 4px; }
  .profile-row-state { grid-row: 1; justify-items: end; align-self: end; text-align: right; }
  .profile-row-actions { grid-column: 2; grid-row: 2; }
  .profile-row-actions:has(> .profile-row-reason) { align-self: start; padding-top: 4px; }
}
/* Two columns: what it is, what can be done. Beside another room the name keeps one line, and so does what identifies it
   where half a page has the width for it; on a phone, where nothing hovers, the whole of both is read. */
.profile-row-line[data-plain] { grid-template-columns: minmax(0, 1fr) auto; min-height: var(--ag-g-64); }
.profile-row-line[data-plain] > .profile-row-name { grid-row: 1; gap: 0; }
.profile-row-line[data-plain] > .profile-row-actions { grid-column: 2; grid-row: 1; }
@media (min-width: 768px) {
  :root body .profile-row-line[data-plain] > .profile-row-name > strong:not(#ag) { max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .profile-row-line[data-plain] > .profile-row-name :deep(wbr) { display: none; }
}
/* A name somebody typed (an address, a device) can be long: on a narrow frame it has the first line to itself. */
@container (max-width: 30rem) {
  .profile-row-line[data-given]:not([data-plain]) { grid-template-columns: minmax(0, 1fr) auto; }
  .profile-row-line[data-given]:not([data-plain]) > .profile-row-name { grid-row: 1; grid-column: 1 / -1; gap: 0; }
  .profile-row-line[data-given]:not([data-plain]) > .profile-row-state { grid-row: 2; grid-column: 1; justify-items: start; align-self: center; }
  .profile-row-line[data-given]:not([data-plain]) > .profile-row-actions { grid-row: 2; }
}
@media (max-width: 767px) { .profile-row-line { padding-inline: var(--ag-u); } }
</style>
