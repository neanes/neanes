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
    <ColorPickerPopoverContent>
      <ColorPickerPanel
        v-model:color="draftColor"
        :open="isOpen"
        :initial-color="previewColor"
        :changed="draftSameAsText !== sameAsText"
        :disabled="draftSameAsText"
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
    </ColorPickerPopoverContent>
  </Popover>
</template>

<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue';

import ColorPickerPanel from '@/components/ColorPickerPanel.vue';
import ColorPickerPopoverContent from '@/components/ColorPickerPopoverContent.vue';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Popover, PopoverTrigger } from '@/components/ui/popover';
import { isSameColor, toHexColor } from '@/utils/pickerColors';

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
});

const isOpen = ref(false);
const draftColor = ref(props.previewColor);
const draftSameAsText = ref(props.sameAsText);
// The outline color to return to when "Same as text" is unticked.
let customColor = props.previewColor;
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
    draftColor.value = toHexColor(props.previewColor);
    customColor = draftColor.value;
    draftSameAsText.value = props.sameAsText;
  }

  isOpen.value = open;
}

function onApply(value: string) {
  isOpen.value = false;

  if (draftSameAsText.value) {
    emit('update:modelValue', 'currentcolor');
  } else if (props.sameAsText && isSameColor(value, props.textColor)) {
    // Only unlinked from the text, so keep its color as written. Hex would
    // drop the transparency.
    emit('update:modelValue', props.textColor);
  } else {
    emit('update:modelValue', value);
  }
}

function onSameAsTextChanged(value: boolean | 'indeterminate') {
  draftSameAsText.value = value === true;

  if (draftSameAsText.value) {
    customColor = draftColor.value;
    draftColor.value = toHexColor(props.textColor);
  } else {
    draftColor.value = customColor;
  }
}
</script>
