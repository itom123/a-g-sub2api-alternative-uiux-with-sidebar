<template>
  <!-- The save on the floor of a section that saves on its own: always there, pale until a field changes. What could not be
       read cannot be saved either, or the defaults on the screen would replace what is stored: the button reads again. -->
  <button v-if="lost" type="button" class="btn btn-secondary" @click="emit('retry')">{{ t('admin.settings.retry') }}</button>
  <button v-else type="button" class="btn btn-primary" :disabled="saving || !changed" @click="emit('save')">{{ saving ? t('common.saving') : t('common.save') }}</button>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'

defineProps<{ lost: boolean; changed: boolean; saving: boolean }>()
const emit = defineEmits<{ save: []; retry: [] }>()
const { t } = useI18n()
</script>
