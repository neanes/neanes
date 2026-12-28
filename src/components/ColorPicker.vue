<template>
  <Popover :open="isOpen" @update:open="onOpenChange">
    <PopoverTrigger as-child>
      <Button
        v-bind="$attrs"
        :id="id"
        type="button"
        variant="secondary"
        :disabled="disabled"
        :aria-label="$t(($) => $.toolbar.common.chooseColor, { ns: 'toolbar' })"
        :class="triggerClass"
        @mousedown="onTriggerMousedown"
      >
        <span class="block size-full rounded-sm" :style="colorStyle" />
      </Button>
    </PopoverTrigger>
    <component
      :is="popoverContentComponent"
      align="start"
      prioritize-position
      sticky="always"
      :collision-padding="4"
      :class="contentClass"
      @close-auto-focus="onContentCloseAutoFocus"
      @focus-outside.prevent
    >
      <ColorPickerPanel
        v-model:color="color"
        :open="isOpen"
        :initial-color="modelValue"
        :rich-text-portal="richTextPortal"
        :history-key="historyKey"
        :default-colors="defaultColors"
        @apply="onApply"
        @cancel="onOpenChange(false)"
      />
    </component>
  </Popover>
</template>

<script setup lang="ts">
import { cn } from 'cn';
import type { HTMLAttributes, PropType } from 'vue';
import { computed, ref } from 'vue';

import ColorPickerPanel from '@/components/ColorPickerPanel.vue';
import RichTextPopoverContent from '@/components/RichTextPopoverContent.vue';
import { Button } from '@/components/ui/button';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';

defineOptions({ inheritAttrs: false });

const emit = defineEmits(['update:modelValue', 'update:open']);
const props = defineProps({
  id: {
    type: String,
    default: undefined,
  },
  modelValue: {
    type: String,
    required: true,
  },
  disabled: {
    type: Boolean,
    default: false,
  },
  historyKey: {
    type: String,
    default: 'colorPicker_presetColors',
  },
  richTextPortal: {
    type: Boolean,
    default: false,
  },
  defaultColors: {
    type: Array as PropType<string[]>,
    default: () => ['#000000', '#800000', '#FF0000'],
  },
  class: {
    type: [String, Array, Object] as PropType<HTMLAttributes['class']>,
    default: undefined,
  },
  contentClass: {
    type: [String, Array, Object] as PropType<HTMLAttributes['class']>,
    default: undefined,
  },
});

const isOpen = ref(false);
const color = ref(props.modelValue);

const popoverContentComponent = computed(() =>
  props.richTextPortal ? RichTextPopoverContent : PopoverContent,
);

const triggerClass = computed(() =>
  cn('chrome-button color-picker-trigger', props.class),
);

const contentClass = computed(() =>
  cn('chrome-menu z-[51] w-auto p-0', props.contentClass),
);

const colorStyle = computed(() => ({
  backgroundColor: props.modelValue,
}));

// In rich-text mode the selection guard owns focus: keep the editable focused
// when opening, and let the guard (not Reka) decide where focus goes on close.
// Elsewhere keep Reka's default behavior so dialogs stay keyboard-accessible.
function onTriggerMousedown(event: MouseEvent) {
  if (props.richTextPortal) {
    event.preventDefault();
  }
}

function onContentCloseAutoFocus(event: Event) {
  if (props.richTextPortal) {
    event.preventDefault();
  }
}

// Closing without applying, such as with Escape, discards the color.
function onOpenChange(open: boolean) {
  if (open) {
    color.value = props.modelValue;
  }

  isOpen.value = open;
  emit('update:open', open);
}

function onApply(value: string) {
  isOpen.value = false;
  emit('update:modelValue', value);
  emit('update:open', false);
}
</script>
