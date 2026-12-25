<template><PlatformIcon v-if="cut" class="ins-group-mark" :platform="platform" size="xs" :title="platformLabel(platform)" role="img" :aria-label="platformLabel(platform)" /></template>
<script setup lang="ts">
import { computed } from 'vue'
import PlatformIcon from '@/components/common/PlatformIcon.vue'
import { platformLabel } from '@/utils/platformColors'
import { nameWithoutProvider } from '../groups'

/** The provider's mark before a group whose shown name has lost its provider ("openai-管理" is shown as "管理"). */
const props = defineProps<{ name: string; platform: string }>()
const cut = computed(() => nameWithoutProvider(props.name, props.platform))
</script>
