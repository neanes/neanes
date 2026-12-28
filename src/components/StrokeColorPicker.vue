<template>
  <Popover :open="isOpen" @update:open="onOpenChange">
    <PopoverTrigger as-child>
      <Button
        type="button"
        variant="secondary"
        :disabled="disabled"
        :aria-label="label"
        class="chrome-button color-picker-trigger"
      >
        <span
          class="relative block size-full overflow-hidden rounded-sm"
          :style="swatchStyle"
        >
          <span
            v-if="sameAsText"
            class="absolute inset-[2px] rounded-[1px] border border-dashed border-foreground/40"
          />
        </span>
      </Button>
    </PopoverTrigger>
    <PopoverContent
      align="start"
      prioritize-position
      sticky="always"
      :collision-padding="4"
      class="chrome-menu z-[51] w-auto p-0"
      @focus-outside.prevent
    >
      <ColorPickerPanel
        v-model:color="draftColor"
        :open="isOpen"
        :initial-color="previewColor"
        :changed="draftSameAsText !== sameAsText"
        :disabled="draftSameAsText"
        :history-key="historyKey"
        :default-colors="defaultColors"
        @apply="onApply"
        @cancel="isOpen = false"
      >
        <template #before>
          <div class="flex items-center gap-2">
            <Checkbox
              :id="sameAsTextCheckboxId"
              :model-value="draftSameAsText"
              @update:model-value="onSameAsTextChanged"
            />
            <label
              :for="sameAsTextCheckboxId"
              class="text-xs text-popover-foreground"
            >
              {{ sameAsTextLabel }}
            </label>
          </div>

          <div class="h-px chrome-separator" />
        </template>
      </ColorPickerPanel>
    </PopoverContent>
  </Popover>
</template>

<script setup lang="ts">
import type { PropType } from 'vue';
import { computed, ref, useId, watch } from 'vue';

import ColorPickerPanel from '@/components/ColorPickerPanel.vue';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';

const emit = defineEmits<{
  'update:modelValue': [value: string];
}>();

const props = defineProps({
  modelValue: {
    type: String,
    required: true,
  },
  previewColor: {
    type: String,
    required: true,
  },
  textColor: {
    type: String,
    required: true,
  },
  sameAsText: {
    type: Boolean,
    default: false,
  },
  disabled: {
    type: Boolean,
    default: false,
  },
  label: {
    type: String,
    required: true,
  },
  sameAsTextLabel: {
    type: String,
    required: true,
  },
  historyKey: {
    type: String,
    default: 'colorPicker_presetColors',
  },
  defaultColors: {
    type: Array as PropType<string[]>,
    default: () => ['#000000', '#800000', '#FF0000'],
  },
});

const isOpen = ref(false);
const draftColor = ref(props.previewColor);
const draftSameAsText = ref(props.sameAsText);
const sameAsTextCheckboxId = useId();

const swatchStyle = computed(() => ({
  backgroundColor: props.previewColor,
}));

watch(
  () => props.disabled,
  (disabled) => {
    if (disabled) {
      isOpen.value = false;
    }
  },
);

// Closing without applying, such as with Escape, discards the changes.
function onOpenChange(open: boolean) {
  if (open) {
    draftColor.value = props.previewColor;
    draftSameAsText.value = props.sameAsText;
  }

  isOpen.value = open;
}

function onApply(value: string) {
  isOpen.value = false;
  emit('update:modelValue', draftSameAsText.value ? 'currentcolor' : value);
}

function onSameAsTextChanged(value: boolean | 'indeterminate') {
  draftSameAsText.value = value === true;
  draftColor.value = props.textColor;
}
</script>
