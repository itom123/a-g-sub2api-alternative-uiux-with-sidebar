<template>
  <!-- A key's actions on a phone card (owner, 7 December 2026: six equal actions made every card tall). Use Key stays one
       tap away (Copy sits with the masked key); client set-up and management each open a labelled menu. Delete keeps its
       own confirmation. -->
  <div class="ag-key-card-actions" data-testid="key-card-actions">
    <button type="button" class="btn btn-secondary btn-sm" data-testid="key-use" @click="emit('use')">
      <Icon name="terminal" size="sm" aria-hidden="true" />
      <span>{{ t('keys.useKey') }}</span>
    </button>
    <div ref="setupAnchor" class="ag-key-card-menu">
      <button
        type="button"
        class="btn btn-secondary btn-sm"
        aria-haspopup="menu"
        :aria-expanded="setupOpen"
        data-testid="key-setup-menu"
        @click="setupOpen = !setupOpen"
      >
        <span>{{ t('keys.actions.setUp') }}</span>
        <Icon name="chevronDown" size="compact" aria-hidden="true" />
      </button>
      <FloatingMenu v-model:open="setupOpen" :anchor="setupAnchor" role="menu" :label="t('keys.actions.setUp')" align="start" class="ag-key-menu border border-gray-200 bg-white py-1 shadow-lg dark:border-dark-600 dark:bg-dark-800">
        <button v-if="!hideCcs" type="button" role="menuitem" class="ag-key-menu-item" :aria-label="`${t('keys.importToCcSwitch')} · ${keyName}`" :title="`${t('keys.importToCcSwitch')} · ${keyName}`" @click="pick('ccs')">
          <Icon name="upload" size="sm" aria-hidden="true" />{{ t('keys.importToCcSwitch') }}
        </button>
        <button type="button" role="menuitem" class="ag-key-menu-item" :aria-label="t('keys.workBuddySetup.title')" @click="pick('workbuddy')">
          <Icon name="cube" size="sm" aria-hidden="true" />{{ t('keys.workBuddySetup.title') }}
        </button>
      </FloatingMenu>
    </div>
    <div ref="manageAnchor" class="ag-key-card-menu">
      <button
        type="button"
        class="btn btn-secondary btn-sm"
        aria-haspopup="menu"
        :aria-expanded="manageOpen"
        data-testid="key-manage-menu"
        @click="manageOpen = !manageOpen"
      >
        <span>{{ t('keys.actions.manage') }}</span>
        <Icon name="chevronDown" size="compact" aria-hidden="true" />
      </button>
      <FloatingMenu v-model:open="manageOpen" :anchor="manageAnchor" role="menu" :label="t('keys.actions.manage')" class="ag-key-menu border border-gray-200 bg-white py-1 shadow-lg dark:border-dark-600 dark:bg-dark-800">
        <button type="button" role="menuitem" class="ag-key-menu-item" @click="pick('edit')">
          <Icon name="edit" size="sm" aria-hidden="true" />{{ t('common.edit') }}
        </button>
        <button v-if="!managed" type="button" role="menuitem" class="ag-row-menu-item" data-testid="key-refresh"
          :disabled="refreshing" :aria-busy="refreshing" @click="pick('refresh')">
          <Icon name="refresh" size="sm" aria-hidden="true" :class="{ 'animate-spin': refreshing }" />
          <span>{{ t('keys.refreshKey') }}</span>
          <small class="ag-row-menu-note">{{ t('keys.refreshKeyHint') }}</small>
        </button>
        <button type="button" role="menuitem" class="ag-key-menu-item" @click="pick('toggle')">
          <Icon :name="active ? 'ban' : 'checkCircle'" size="sm" aria-hidden="true" />{{ active ? t('keys.disable') : t('keys.enable') }}
        </button>
        <button type="button" role="menuitem" class="ag-key-menu-item" data-tone="danger" @click="pick('delete')">
          <Icon name="trash" size="sm" aria-hidden="true" />{{ t('common.delete') }}
        </button>
      </FloatingMenu>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'
import FloatingMenu from '@/components/common/FloatingMenu.vue'

defineProps<{ active: boolean; keyName: string; hideCcs?: boolean; managed?: boolean; refreshing?: boolean }>()
const emit = defineEmits<{ use: []; ccs: []; workbuddy: []; edit: []; refresh: []; toggle: []; delete: [] }>()
const { t } = useI18n()
const setupOpen = ref(false)
const manageOpen = ref(false)
const setupAnchor = ref<HTMLElement | null>(null)
const manageAnchor = ref<HTMLElement | null>(null)

function pick(action: 'ccs' | 'workbuddy' | 'edit' | 'refresh' | 'toggle' | 'delete') {
  // The menu item disappears with its menu: focus goes back to the menu's button first, so a dialog that opens from
  // here returns focus to something that is still on the card when it closes.
  const anchor = setupOpen.value ? setupAnchor.value : manageAnchor.value
  anchor?.querySelector<HTMLButtonElement>('button')?.focus({ preventScroll: true })
  setupOpen.value = false
  manageOpen.value = false
  if (action === 'ccs') emit('ccs')
  else if (action === 'workbuddy') emit('workbuddy')
  else if (action === 'edit') emit('edit')
  else if (action === 'refresh') emit('refresh')
  else if (action === 'toggle') emit('toggle')
  else emit('delete')
}
</script>
