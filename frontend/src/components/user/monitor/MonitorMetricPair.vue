<template>
  <!-- How long a reply and a ping took. The unit names the first; the second says what it is. A time that was not
       measured is left out. -->
  <span v-if="primaryValue" :title="primaryLabel"> · <span class="sr-only">{{ primaryLabel }} </span><span class="monitor-measure">{{ primaryValue }} {{ primaryUnit }}</span></span><span v-if="secondaryValue" :title="secondaryLabel"> · <span class="monitor-measure">{{ t('monitorCommon.ping') }} {{ secondaryValue }} {{ secondaryUnit }}</span></span>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'

const { t } = useI18n()
defineOptions({ inheritAttrs: false })
defineProps<{
  primaryLabel: string
  primaryValue: string
  primaryUnit: string
  secondaryLabel: string
  secondaryValue: string
  secondaryUnit: string
}>()
</script>

<style scoped>
/* A number stays with its unit; a narrow line breaks between two times. */
.monitor-measure { white-space: nowrap; }
</style>
