<template>
  <div class="ag-landing">
    <header class="ag-landing-nav">
      <!-- The mark is the letters AG: no wordmark beside it (owner, 6 December 2026); the name stays for screen readers. -->
      <RouterLink class="ag-brand" to="/home" :aria-label="app.siteName"><AgGlitchMark :size="56" :label="app.siteName" /></RouterLink>
      <nav :aria-label="t('arcade.navigation')">
        <RouterLink v-if="settings?.model_plaza_enabled" class="directory" :to="plazaTarget">{{ t('nav.modelPlaza') }}</RouterLink>
        <RouterLink v-if="settings?.available_channels_enabled" class="directory" to="/available-channels">{{ t('nav.availableChannels') }}</RouterLink>
        <RouterLink v-if="settings?.channel_monitor_enabled" class="directory" to="/monitor">{{ t('arcade.monitor') }}</RouterLink>
        <span class="directory"><CurrencyMenu /></span><LocaleSwitcher /><ThemeToggle />
        <RouterLink class="btn btn-primary" :to="dashboard">{{ auth.isAuthenticated ? t('home.dashboard') : t('home.login') }}</RouterLink>
      </nav>
    </header>
    <main>
      <IpCheckTerminal />
      <ArcadeGame />
      <section v-if="auth.isAuthenticated" class="ag-home-live">
        <div class="ag-page-heading"><h2>当前可用数据</h2><button class="btn btn-secondary" :disabled="live.loading" @click="live.refresh(true)">{{ live.loading ? '更新中…' : '刷新' }}</button></div>
        <StatusFreshness v-if="live.monitorEnabled" />
        <label v-if="live.monitorEnabled" class="ag-observation-toggle"><input v-model="showUnobserved" type="checkbox" /> 显示待观测模型 <span v-if="hiddenModelCount">（已隐藏 {{ hiddenModelCount }} 个）</span></label>
        <p v-if="live.catalogError" role="alert">模型目录刷新失败。请重试；已有目录保留供参考。</p>
        <p v-if="live.channelsError" role="alert">可用分组刷新失败，请重试；已有分组保留供参考。</p>
        <div v-if="visibleGroups.length" class="ag-live-groups"><article v-for="group in visibleGroups" :key="group.id"><h3>{{ groupDisplayName(group.name, group.platform) }}</h3><div v-for="model in group.models" :key="`${model.platform}:${model.name}`"><span class="ag-model-id">{{ model.name }}</span><ModelHealth :platform="model.platform" :model="model.name" compact /></div></article></div>
        <p v-else-if="!live.loading && (live.catalogError || live.channelsError)">无法确认当前可用模型，请刷新重试。</p>
        <p v-else-if="!live.loading && !settings?.available_channels_enabled">可用分组未启用。</p>
        <p v-else-if="!live.loading && availableGroups.length">当前暂无近期观测。勾选“显示待观测模型”查看可用目录，或前往<RouterLink :to="plazaTarget">模型广场</RouterLink>。</p>
        <p v-else-if="!live.loading && auth.isAdmin">当前管理员个人账户未分配业务分组。<RouterLink to="/available-channels">查看团队已配置分组</RouterLink>，或使用业务账户查看自己的模型目录。</p>
        <p v-else-if="!live.loading">暂无可用模型，请联系管理员确认分组权限。</p>
      </section>
    </main>
    <footer>
      <span>Algorithmic Goblin / 算法哥布林</span>
      <div class="ag-links">
        <RouterLink v-if="settings?.model_plaza_enabled" :to="plazaTarget">{{ t('nav.modelPlaza') }}</RouterLink>
        <RouterLink v-if="settings?.available_channels_enabled" to="/available-channels">{{ t('nav.availableChannels') }}</RouterLink>
        <RouterLink v-if="settings?.channel_monitor_enabled" to="/monitor">{{ t('arcade.monitor') }}</RouterLink>
        <a v-if="docUrl" :href="docUrl" target="_blank" rel="noopener noreferrer">{{ t('home.docs') }}</a>
      </div>
    </footer>
  </div>
</template>
<script setup lang="ts">
import ArcadeGame from './ArcadeGame.vue'
import AgGlitchMark from '@/components/brand/AgGlitchMark.vue'
import IpCheckTerminal from '@/components/home/IpCheckTerminal.vue'
import LocaleSwitcher from '@/components/common/LocaleSwitcher.vue'
import { useI18n } from 'vue-i18n'
import ThemeToggle from '@/components/common/ThemeToggle.vue'
import CurrencyMenu from '@/components/common/CurrencyMenu.vue'
import { groupDisplayName } from '@/utils/groupDisplayName'
import { computed, ref } from 'vue'
import { hasMonitorObservation } from '@/features/channel-monitor-v2/monitorFormat'
import { useAppStore } from '@/stores/app'
import { useAuthStore } from '@/stores/auth'
import { useLiveModelStatus } from '@/composables/useLiveModelStatus'
import { sanitizeUrl } from '@/utils/url'
import ModelHealth from './ModelHealth.vue'
import StatusFreshness from './StatusFreshness.vue'
const { t } = useI18n()
const app = useAppStore()
const auth = useAuthStore()
const live = useLiveModelStatus()
const availableGroups = computed(() => (live.catalog?.groups || []).filter(g => g.models.length && live.channels.some(ch => ch.platforms.some(p => p.groups.some(r => r.id === g.id)))))
const showUnobserved = ref(false)
const visibleGroups = computed(() => availableGroups.value.map(group => ({
  ...group,
  models: group.models.filter(model => {
    const row = live.findModel(model.platform, model.name)
    return !live.monitorEnabled || showUnobserved.value || Boolean(row && hasMonitorObservation(row.metrics, row.health))
  })
})).filter(group => group.models.length))
const hiddenModelCount = computed(() => availableGroups.value.reduce((sum, group) => sum + group.models.length, 0) - visibleGroups.value.reduce((sum, group) => sum + group.models.length, 0))
const settings = computed(() => app.cachedPublicSettings)
const dashboard = computed(() => auth.isAuthenticated ? auth.isAdmin ? '/admin/dashboard' : '/dashboard' : '/login')
const plazaTarget = computed(() => !auth.isAuthenticated && settings.value?.model_plaza_require_auth ? '/login?redirect=/model-plaza' : '/model-plaza')
const docUrl = computed(() => sanitizeUrl(settings.value?.doc_url || ''))
// Home summaries always describe the whole permitted catalog, not a previous monitor filter.
live.filter = { range: '24h', platforms: [], groupIds: [], models: [] }
</script>
<style scoped>
.ag-landing { max-width:1440px; margin:auto; padding:0 clamp(14px,3vw,32px); line-height:1.6; }
.ag-landing-nav { position:sticky; top:0; z-index:30; display:flex; align-items:center; justify-content:space-between; gap:8px; padding:12px 0; border-block:1px solid; background:var(--ag-paper); }
.ag-brand { display:inline-flex; align-items:center; }
nav { display:flex; align-items:center; gap:clamp(8px,1.5vw,22px); font-size:14px; }
nav .btn { min-height:40px; }
.ag-home-live { border-top:1px solid; padding:24px 0; }
.ag-observation-toggle { display:flex; flex-wrap:wrap; align-items:center; gap:8px; margin:12px 0; font-size:14px; }
.ag-live-groups { display:grid; grid-template-columns:repeat(auto-fit,minmax(min(100%,230px),1fr)); gap:24px; }
.ag-live-groups article > div { display:flex; flex-wrap:wrap; justify-content:space-between; gap:8px; padding:8px 0; border-bottom:1px solid; }
.ag-live-groups h3 { font-size:22px; font-weight:600; }
footer { border-top:1px solid; padding:18px 0; display:flex; flex-wrap:wrap; justify-content:space-between; gap:12px; font-size:13px; }
a:hover { text-decoration:underline; }
@media(max-width:740px) { nav .directory { display:none; } .ag-landing-nav { padding:8px 0; } }
</style>
