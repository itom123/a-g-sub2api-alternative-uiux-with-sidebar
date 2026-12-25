import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'

/** The options the owner chooses from. The whole folder goes once the choice is made. */
export const PAGES = [
  { id: 'plaza', path: '/model-plaza', name: { zh: '模型广场', en: 'Model plaza' }, designs: [['A1', '价格标尺', 'Price ruler'], ['A2', '量程盘', 'Range plates'], ['A3', '零件抽屉', 'Parts drawer'], ['A4', '墨色密度', 'Ink density'], ['A5', '字符天平', 'Balance'], ['A6', '仪表墙', 'Gauge wall']] },
  { id: 'status', path: '/monitor', name: { zh: '模型状态', en: 'Model status' }, designs: [['B1', '电平条', 'Level meters'], ['B2', '时钟盘', 'Clock'], ['B3', '首字标尺', 'First-token ruler']] },
  { id: 'groups', path: '/available-channels', name: { zh: '模型与分组', en: 'Models & groups' }, designs: [['C1', '接线板', 'Patch bay'], ['C2', '门阵列', 'Gate array']] },
  { id: 'pricing', path: '/admin/channels/pricing', name: { zh: '渠道定价', en: 'Channel pricing' }, designs: [['D1', '归零校准', 'Zero check'], ['D2', '价格档案', 'Price record']] },
] as const
export type PageId = typeof PAGES[number]['id']

const memory = new Map<string, string>()
export function useDesign(page: PageId) {
  const route = useRoute()
  const router = useRouter()
  const designs = PAGES.find(entry => entry.id === page)!.designs
  const design = computed(() => {
    const asked = String(route.query.design ?? memory.get(page) ?? '')
    return designs.some(entry => entry[0] === asked) ? asked : designs[0][0]
  })
  function choose(id: string) {
    memory.set(page, id)
    void router.replace({ query: { ...route.query, design: id } })
  }
  return { designs, design, choose }
}
