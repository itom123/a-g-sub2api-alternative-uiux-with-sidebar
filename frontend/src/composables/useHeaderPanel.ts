import { computed, onBeforeUnmount, onMounted, ref, type Ref } from 'vue'

/**
 * A panel that hangs from the header (owner, 6 December 2026: hover panels "不要把边框压住上边栏，而是完美契合着拓展到下方",
 * on every screen size). It opens on hover — with a short grace period so the pointer can travel into it — on keyboard
 * focus, or pinned by a click (touch). Its top is the header's bottom rule, so the header's own line is the panel's top
 * edge; on desktop it lines up with its control's right edge, on phones it spans the screen under the header.
 */
export function useHeaderPanel(container: Ref<HTMLElement | null>) {
  const pinned = ref(false)
  const hovered = ref(false)
  const style = ref<Record<string, string>>({})
  let leaveTimer: ReturnType<typeof setTimeout> | undefined

  const open = computed(() => pinned.value || hovered.value)

  function place() {
    const el = container.value
    if (!el) return
    const header = el.closest('header')
    const anchor = el.getBoundingClientRect()
    const top = header ? header.getBoundingClientRect().bottom : anchor.bottom
    const width = document.documentElement.clientWidth
    const edge = Math.round(top * 100) / 100
    const maxHeight = `calc(100dvh - ${edge}px - 12px)`
    style.value = width < 640
      ? { top: `${edge}px`, left: '0px', right: '0px', maxHeight }
      : { top: `${edge}px`, right: `${Math.max(8, Math.round(width - anchor.right))}px`, maxHeight }
  }

  function enter() {
    if (leaveTimer) clearTimeout(leaveTimer)
    place()
    hovered.value = true
  }
  function leave() {
    if (leaveTimer) clearTimeout(leaveTimer)
    leaveTimer = setTimeout(() => { hovered.value = false }, 160)
  }
  function toggle() {
    place()
    pinned.value = !pinned.value
    if (!pinned.value) hovered.value = false
  }
  function close() {
    pinned.value = false
    hovered.value = false
  }

  function onOutside(event: MouseEvent) {
    if (pinned.value && container.value && !container.value.contains(event.target as Node)) close()
  }
  function onKey(event: KeyboardEvent) {
    if (event.key === 'Escape' && open.value) close()
  }
  function onResize() {
    if (open.value) place()
  }
  onMounted(() => {
    document.addEventListener('click', onOutside)
    document.addEventListener('keydown', onKey)
    window.addEventListener('resize', onResize)
  })
  onBeforeUnmount(() => {
    if (leaveTimer) clearTimeout(leaveTimer)
    document.removeEventListener('click', onOutside)
    document.removeEventListener('keydown', onKey)
    window.removeEventListener('resize', onResize)
  })

  return { open, pinned, style, enter, leave, toggle, close, place }
}
