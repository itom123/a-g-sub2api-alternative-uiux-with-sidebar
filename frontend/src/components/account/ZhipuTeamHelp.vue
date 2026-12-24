<template>
  <HelpTooltip trigger="click" width-class="w-80" icon="questionCircle" :spaced="false" class="ag-side-centre">
    <p class="team-help-title">{{ t('admin.accounts.cnProviders.zhipuTeam.help.title') }}</p>
    <ol class="team-help-steps">
      <li v-for="step in 4" :key="step">{{ t(`admin.accounts.cnProviders.zhipuTeam.help.step${step}`) }}</li>
    </ol>
    <p class="team-help-example">{{ t('admin.accounts.cnProviders.zhipuTeam.help.example') }}</p>
  </HelpTooltip>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import HelpTooltip from '@/components/common/HelpTooltip.vue'

const { t } = useI18n()
</script>

<style scoped>
.team-help-title { font-weight: 700; }
.team-help-steps { display: grid; gap: 8px; margin: 8px 0; padding-left: 24px; list-style: decimal; }
.team-help-example { overflow-wrap: anywhere; }
</style>
