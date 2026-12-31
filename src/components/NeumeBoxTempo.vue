<template>
  <div
    class="neume"
    :style="style"
    @mousedown.left.exact="$emit('select-single')"
    @mousedown.left.shift.exact="$emit('select-range')"
  >
    <Neume
      :neume="neume.neume"
      :font-family="pageSetup.neumeDefaultFontFamily"
    />
  </div>
</template>

<script setup lang="ts">
import type { PropType, StyleValue } from 'vue';
import { computed } from 'vue';

import Neume from '@/components/NeumeGlyph.vue';
import type { TempoElement } from '@/models/Element';
import type { PageSetup } from '@/models/PageSetup';
import { withZoom } from '@/utils/withZoom';

const props = defineProps({
  neume: {
    type: Object as PropType<TempoElement>,
    required: true,
  },
  pageSetup: {
    type: Object as PropType<PageSetup>,
    required: true,
  },
});

// Emitted on mouse press, not click: the press blurs an edited lyric, and the
// layout that follows can replace this element, so a click may never arrive.
defineEmits(['select-single', 'select-range']);

const style = computed(() => {
  const verticalOffset = props.pageSetup.tempoVerticalOffset;

  return {
    color: props.pageSetup.tempoDefaultColor,
    fontSize: withZoom(props.pageSetup.neumeDefaultFontSize),
    webkitTextStrokeWidth: withZoom(props.pageSetup.tempoDefaultStrokeWidth),
    // Not position and top, which would override the position that a dialog
    // gives this element.
    transform:
      verticalOffset != 0
        ? `translateY(${withZoom(verticalOffset)})`
        : undefined,
  } as StyleValue;
});
</script>

<style scoped>
.neume {
  cursor: default;
  user-select: none;
}
</style>
