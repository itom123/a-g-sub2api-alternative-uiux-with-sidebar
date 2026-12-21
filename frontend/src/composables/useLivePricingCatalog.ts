import { onMounted, onBeforeUnmount } from 'vue'
import { usePricingCatalogStore } from '@/stores/pricingCatalog'

export function useLivePricingCatalog() {
  const catalog = usePricingCatalogStore()
  onMounted(catalog.retain)
  onBeforeUnmount(catalog.release)
  return catalog
}
