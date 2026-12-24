<template>
  <div v-if="exclusive.length || groups.public.length" class="ag-user-groups">
    <HelpTooltip
      v-if="exclusive.length"
      :spaced="false"
      :disabled="open"
      tabindex="-1"
      width-class="w-max max-w-80"
    >
      <template #trigger>
        <button
          ref="anchor"
          type="button"
          data-testid="user-exclusive-groups"
          class="ag-user-group-line hover:underline"
          :aria-expanded="open"
          :aria-controls="open ? menuId : undefined"
          :title="t('admin.users.clickToReplace')"
          @click.stop="open = !open"
        >
          <Icon name="shield" size="compact" aria-hidden="true" />
          <span class="font-medium">{{ exclusive.length }}</span>
          {{ t('admin.users.exclusiveLabel') }}
        </button>
      </template>
      <p v-for="group in exclusive" :key="group.id">{{ group.name }}</p>
    </HelpTooltip>
    <FloatingMenu
      v-if="open"
      :id="menuId"
      v-model:open="open"
      :anchor="anchor"
      width="content"
      :min-width="160"
      align="start"
      :label="t('admin.users.replaceGroup')"
      class="group-options"
    >
      <button
        v-for="group in exclusive"
        :key="group.id"
        type="button"
        :title="t('admin.users.replaceGroup')"
        @click="replaceGroup(group)"
      >
        <Icon name="swap" size="sm" class="shrink-0" aria-hidden="true" />
        <span class="min-w-0 [overflow-wrap:anywhere]">{{ group.name }}</span>
      </button>
    </FloatingMenu>
    <HelpTooltip
      v-if="groups.public.length"
      data-testid="user-public-groups"
      class="ag-user-group-line cursor-help"
      :spaced="false"
      width-class="w-max max-w-80"
    >
      <template #trigger>
        <Icon name="globe" size="compact" aria-hidden="true" />
        <span class="font-medium">{{ groups.public.length }}</span>
        {{ t('admin.users.publicLabel') }}
      </template>
      <p v-for="group in groups.public" :key="group.id">{{ group.name }}</p>
    </HelpTooltip>
  </div>
  <span v-else>—</span>
</template>

<script setup lang="ts">
import { computed, ref, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import type { AdminGroup, AdminUser } from '@/types'
import FloatingMenu from '@/components/common/FloatingMenu.vue'
import HelpTooltip from '@/components/common/HelpTooltip.vue'
import Icon from '@/components/icons/Icon.vue'

const props = defineProps<{
  groups: { exclusive: AdminGroup[]; public: AdminGroup[] }
  allowed: AdminUser['allowed_groups']
}>()
const emit = defineEmits<{ replace: [group: AdminGroup] }>()
const { t } = useI18n()
const anchor = ref<HTMLButtonElement>()
const menuId = useId()
const open = ref(false)
const exclusive = computed(() => {
  if (!props.allowed?.length) return []
  const allowed = new Set(props.allowed)
  return props.groups.exclusive.filter(group => allowed.has(group.id))
})

function replaceGroup(group: AdminGroup) {
  open.value = false
  anchor.value?.focus({ preventScroll: true })
  emit('replace', group)
}
</script>

<style scoped>
.ag-user-groups { display: grid; justify-items: center; }
.data-card .ag-user-groups { justify-items: start; }
:root body .ag-user-group-line:not(#ag) { display: inline-flex; align-items: center; gap: var(--ag-gap-icon); min-height: 20px; line-height: var(--ag-lead-body); white-space: nowrap; }
</style>
