<template>
  <div class="ag-landing">
    <!-- The public home (owner, 6 December 2026): the IP check and nothing else — no game, no model plaza, no pricing or
         exchange rate, no docs, nothing that says what the site is for. The header keeps the mark, language, theme and
         the way in for members. -->
    <header class="ag-landing-nav">
      <!-- The mark is the letters AG: no wordmark beside it; the name stays for screen readers. -->
      <RouterLink class="ag-brand" to="/home" :aria-label="app.siteName"><AgGlitchMark :size="56" :label="app.siteName" /></RouterLink>
      <nav :aria-label="t('ipCheck.siteNav')">
        <LocaleSwitcher /><ThemeToggle />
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
.ag-landing { display: flex; flex-direction: column; min-height: 100vh; max-width: 1180px; margin: auto; padding: 0 clamp(14px, 3vw, 32px); line-height: 1.6; }
.ag-landing-nav { position: sticky; top: 0; z-index: 30; display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 12px 0; border-block: 1px solid; background: var(--ag-paper); }
.ag-brand { display: inline-flex; align-items: center; }
nav { display: flex; align-items: center; gap: clamp(8px, 1.5vw, 16px); font-size: 14px; }
nav .btn { min-height: 39px; }
/* The check sits on the golden section of the free height: 38.2% of it above, 61.8% below, not dead centre. */
.ag-landing-main { flex: 1; display: flex; flex-direction: column; padding: clamp(12px, 4vh, 48px) 0; }
.ag-landing-main::before { content: ''; flex: 382 1 0; }
.ag-landing-main::after { content: ''; flex: 618 1 0; }
footer { border-top: 1px solid; padding: 18px 0; font-size: 13px; }
</style>
