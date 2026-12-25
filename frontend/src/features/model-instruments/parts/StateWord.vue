<template>
  <!-- A state from the present is a full lamp. One from earlier is hollow and says when the model was last asked. -->
  <span class="ins-state" :data-state="old ? 'old' : status.state"><small v-if="!old && !status.recent">{{ partName(status.last, span, true) }}</small><i class="ins-lamp" :data-state="old ? 'none' : status.state" :data-hollow="!old && !status.recent || undefined" aria-hidden="true" />{{ old ? copy.stale : status.state === 'ok' ? copy.available : copy.issues }}</span>
</template>
<script setup lang="ts">
import { useCopy } from '../messages'
import type { ModelStatus } from '../status'
import { usePartName } from '../strip'

defineProps<{ status: ModelStatus; old?: boolean; span: number }>()
const copy = useCopy()
const partName = usePartName()
</script>
