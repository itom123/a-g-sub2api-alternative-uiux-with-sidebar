<template>
  <div v-if="exclusive.length || groups.public.length" class="flex flex-col items-start gap-1 text-xs">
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
          class="inline-flex min-h-6 items-center gap-1 whitespace-nowrap hover:underline"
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
      class="group-options border border-gray-200 bg-white py-1 text-xs dark:border-dark-600 dark:bg-dark-700"
    >
      <div class="border-b border-gray-100 px-3 py-1.5 dark:border-dark-600">
        {{ t('admin.users.clickToReplace') }}
      </div>
      <button
        v-for="group in exclusive"
        :key="group.id"
        type="button"
        class="flex w-full items-center gap-2 px-3 py-2 text-left hover:underline"
        @click="replaceGroup(group)"
      >
        <Icon name="swap" size="compact" class="shrink-0" aria-hidden="true" />
        <span class="min-w-0 [overflow-wrap:anywhere]">{{ group.name }}</span>
      </button>
    </FloatingMenu>
    <HelpTooltip
      v-if="groups.public.length"
      data-testid="user-public-groups"
      class="min-h-6 cursor-help gap-1 whitespace-nowrap"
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
  <span v-else class="text-xs text-gray-400 dark:text-dark-500">-</span>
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
