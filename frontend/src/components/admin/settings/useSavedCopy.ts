import { computed, reactive, ref } from 'vue'

/**
 * What the server has of a section that saves on its own. `keep()` remembers it, after loading and after saving; the save
 * waits, disabled, until the fields differ from it. `lose()` marks a failed load: the fields then hold defaults, and saving
 * them would replace what is stored. So nothing is a change before a load has succeeded (`ready`), and a `lost` section
 * says so and offers to read again. `wait()` starts such a second reading.
 */
export function useSavedCopy(read: () => unknown) {
  const saved = ref<string | null>(null)
  const lost = ref(false)
  const ready = computed(() => saved.value !== null && !lost.value)
  return reactive({
    ready,
    lost,
    changed: computed(() => ready.value && saved.value !== JSON.stringify(read())),
    wait: () => { lost.value = false },
    keep: () => { saved.value = JSON.stringify(read()); lost.value = false },
    lose: () => { lost.value = true },
  })
}
