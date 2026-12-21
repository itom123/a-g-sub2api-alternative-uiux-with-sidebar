import { onBeforeUnmount, onMounted, ref } from 'vue'

/** True below the 640px phone breakpoint, following resizes (the same test PhoneFilterDisclosure uses). */
export function usePhoneWidth() {
  const phone = ref(typeof window !== 'undefined' && window.innerWidth < 640)
  const update = () => { phone.value = window.innerWidth < 640 }
  onMounted(() => {
    update()
    window.addEventListener('resize', update)
  })
  onBeforeUnmount(() => window.removeEventListener('resize', update))
  return phone
}
