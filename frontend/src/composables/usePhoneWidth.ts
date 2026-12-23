import { onBeforeUnmount, onMounted, ref } from 'vue'

function desktopQuery() {
  return typeof window !== 'undefined' ? window.matchMedia?.('(min-width: 640px)') : undefined
}

/** The browser can reserve part of innerWidth for a scrollbar. Follow the CSS breakpoint. */
export function isPhoneWidth(query = desktopQuery()) {
  return typeof window !== 'undefined' && !(query?.matches ?? window.innerWidth >= 640)
}

export function usePhoneWidth() {
  const query = desktopQuery()
  const phone = ref(isPhoneWidth(query))
  const update = () => { phone.value = isPhoneWidth(query) }
  onMounted(() => {
    update()
    if (query?.addEventListener) query.addEventListener('change', update)
    else window.addEventListener('resize', update)
  })
  onBeforeUnmount(() => {
    if (query?.removeEventListener) query.removeEventListener('change', update)
    else window.removeEventListener('resize', update)
  })
  return phone
}
