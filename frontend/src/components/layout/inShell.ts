import type { InjectionKey } from 'vue'

/** Given by AppShell: the sidebar and the header are there already. */
export const IN_SHELL: InjectionKey<boolean> = Symbol('in-shell')
