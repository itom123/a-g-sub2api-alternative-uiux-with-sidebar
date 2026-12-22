<template>
  <div class="ag-landing">
    <header class="ag-landing-nav">
      <RouterLink class="ag-brand" to="/home" :aria-label="app.siteName"><AgGlitchMark :size="56" :label="app.siteName" /></RouterLink>
      <nav :aria-label="t('ipCheck.siteNav')">
        <LocaleSwitcher in-place />
        <ThemeToggle />
        <RouterLink class="btn btn-secondary" :to="entry" data-testid="landing-entry">{{ auth.isAuthenticated ? t('home.dashboard') : t('home.login') }}</RouterLink>
      </nav>
    </header>
    <main class="ag-landing-main">
      <IpCheckTerminal />
    </main>
    <footer>
      <span>&copy; {{ year }} {{ app.siteName }}</span>
    </footer>
  </div>
</template>
<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import AgGlitchMark from '@/components/brand/AgGlitchMark.vue'
import IpCheckTerminal from '@/components/home/IpCheckTerminal.vue'
import LocaleSwitcher from '@/components/common/LocaleSwitcher.vue'
import ThemeToggle from '@/components/common/ThemeToggle.vue'
import { useAppStore } from '@/stores/app'
import { useAuthStore } from '@/stores/auth'

const { t } = useI18n()
const app = useAppStore()
const auth = useAuthStore()
const entry = computed(() => auth.isAuthenticated ? auth.isAdmin ? '/admin/dashboard' : '/dashboard' : '/login')
const year = new Date().getFullYear()
</script>
<style scoped>
:global(html:has(.ag-landing)) { scrollbar-gutter: auto; }
.ag-landing {
  --gutter: clamp(18px, 5vw, 120px);
  display: flex;
  flex-direction: column;
  min-height: 100vh;
  min-height: 100dvh;
  background: var(--ag-paper);
  font-family: var(--ag-font-mono);
}
.ag-landing-nav, footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 16px var(--gutter);
}
.ag-landing-nav {
  position: sticky;
  top: 0;
  z-index: 30;
  gap: 8px;
  background: var(--ag-paper);
  border-bottom: 1px solid;
}
.ag-brand { display: inline-flex; }
nav { display: flex; align-items: center; gap: clamp(6px, 1vw, 16px); font-size: 14px; }
nav :deep(.btn) { min-height: 40px; }
.ag-landing-main { flex: 1; display: flex; min-width: 0; }
footer { border-top: 1px solid; font-size: 13px; padding-bottom: max(16px, env(safe-area-inset-bottom)); }
@media (max-width: 540px) {
  .ag-landing-nav { padding-block: 10px; }
  footer { padding-block: 10px max(10px, env(safe-area-inset-bottom)); }
  .ag-brand :deep(svg) { width: 44px; }
  .ag-landing-nav nav { gap: 6px !important; }
  .ag-landing-nav nav :deep(.btn:not(.ag-theme-toggle)) {
    padding-inline: 9px !important;
    white-space: nowrap;
    font-size: 13px !important;
  }
}
</style>
