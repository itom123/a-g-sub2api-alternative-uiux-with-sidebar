import { ref, shallowRef } from 'vue'
import { getModelCheckDetail, type ModelCheckDetail } from '@/api/modelCheck'

/** The questions, answers and numbers behind a result. Read once for each week and model, when somebody asks for them. */
export function useDetail() {
  const detail = shallowRef<ModelCheckDetail | null>(null)
  const failed = ref(false)
  const read = new Map<string, ModelCheckDetail>()
  let wanted = ''
  async function load(week: number, model: string) {
    const key = wanted = `${week}/${model}`
    detail.value = read.get(key) ?? null
    failed.value = false
    if (detail.value) return
    try {
      const answer = await getModelCheckDetail(week, model)
      read.set(key, answer)
      if (key === wanted) detail.value = answer
    } catch { if (key === wanted) failed.value = true }
  }
  return { detail, failed, load }
}
