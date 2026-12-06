import { ref } from 'vue'

/**
 * What the sidebar last learnt about the self-service extensions, for one user. Module-level so it outlives the
 * sidebar: every page mounts its own AppLayout, and a fresh sidebar must not start from "not approved" and flash
 * 申请使用 … before its check returns (owner, 6 December). AppSidebar.vue re-checks it on mount and every 30 s.
 */
export const extensionAccessCache = ref<{ userId: number; glaud: boolean; clawhub: boolean } | null>(null)
