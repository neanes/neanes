<template>
  <!-- Stays above the backdrop of ColorPickerPanel, which is at z-50. -->
  <component
    :is="richTextPortal ? RichTextPopoverContent : PopoverContent"
    align="start"
    prioritize-position
    sticky="always"
    :collision-padding="4"
    class="chrome-menu z-[51] w-auto p-0"
    data-editor-shortcuts="ignore"
    @focus-outside.prevent
  >
    <slot />
  </component>
</template>

<script setup lang="ts">
import RichTextPopoverContent from '@/components/RichTextPopoverContent.vue';
import { PopoverContent } from '@/components/ui/popover';

defineProps({
  richTextPortal: {
    type: Boolean,
    default: false,
  },
});
</script>
