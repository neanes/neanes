<template>
  <!-- Takes clicks outside the picker, so that they cannot move the selection
       the color is for. -->
  <Teleport :to="backdropTarget">
    <div
      v-if="open"
      class="pointer-events-auto fixed inset-0 z-50"
      @pointerdown.stop
      @mousedown.prevent.stop
      @contextmenu.prevent.stop
      @click.stop="onBackdropClick"
    />
  </Teleport>
  <div ref="root" @keydown.enter="onEnter">
    <ColorPickerRoot
      v-model="color"
      class="chrome-color-picker"
      :ui="pickerUi"
      format="hex"
      :disabled="disabled"
    >
      <slot name="before" />
      <div
        class="space-y-2"
        :class="disabled ? 'pointer-events-none opacity-50' : ''"
      >
        <ColorPickerCanvas class="aspect-auto! h-40!" />
        <ColorPickerSliderHue />
        <ColorPickerInputHex />
        <div class="flex flex-wrap gap-1">
          <ColorPickerSwatch
            v-for="recentColor in recentColors"
            :key="recentColor"
            :value="recentColor"
            :aria-label="recentColor"
            @select="apply"
          />
        </div>
      </div>
      <div class="mt-1 grid grid-cols-2 text-center text-xs">
        <span>{{
          $t(($) => $.toolbar.common.currentColor, { ns: 'toolbar' })
        }}</span>
        <span>{{
          $t(($) => $.toolbar.common.newColor, { ns: 'toolbar' })
        }}</span>
        <span
          class="mt-1 h-6 border border-r-0 border-input"
          :style="{ backgroundColor: initialColor }"
        />
        <span
          class="mt-1 h-6 border border-l-0 border-input"
          :style="{ backgroundColor: color }"
        />
      </div>
      <div class="mt-1 flex justify-end gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          @click="emit('cancel')"
        >
          {{ $t(($) => $.dialog.common.cancel, { ns: 'dialog' }) }}
        </Button>
        <Button type="button" size="sm" @click="confirm">
          {{ $t(($) => $.toolbar.common.ok, { ns: 'toolbar' }) }}
        </Button>
      </div>
    </ColorPickerRoot>
  </div>
</template>

<script setup lang="ts">
import {
  ColorPickerCanvas,
  ColorPickerInputHex,
  ColorPickerRoot,
  ColorPickerSliderHue,
  ColorPickerSwatch,
  parseHex,
} from '@vuelor/picker';
import type { PropType } from 'vue';
import { nextTick, useTemplateRef } from 'vue';

import { Button } from '@/components/ui/button';
import { useRichTextPortalRoot } from '@/composables/useRichTextPortalRoot';
import {
  addRecentColor,
  getRecentColors,
  isSameColor,
} from '@/utils/pickerColors';

const emit = defineEmits<{
  apply: [color: string];
  cancel: [];
}>();

const props = defineProps({
  /** False while the picker fades out. */
  open: {
    type: Boolean,
    required: true,
  },
  initialColor: {
    type: String,
    required: true,
  },
  /** Whether something other than the color has changed. */
  changed: {
    type: Boolean,
    default: false,
  },
  disabled: {
    type: Boolean,
    default: false,
  },
  richTextPortal: {
    type: Boolean,
    default: false,
  },
  historyKey: {
    type: String,
    required: true,
  },
  defaultColors: {
    type: Array as PropType<string[]>,
    required: true,
  },
});

const color = defineModel<string>('color', { required: true });

const root = useTemplateRef<HTMLElement>('root');
const recentColors = getRecentColors(props.historyKey, props.defaultColors);
const backdropTarget = props.richTextPortal ? useRichTextPortalRoot() : 'body';

const pickerUi = {
  input: {
    group: 'chrome-color-picker-input-group',
    item: 'chrome-color-picker-input-item',
    label: 'chrome-color-picker-input-label',
    field: 'chrome-color-picker-input-field',
  },
  swatch: {
    root: 'vuelor-picker-swatch-root',
  },
};

function getHexInput() {
  return root.value!.querySelector<HTMLInputElement>('input[name="hex"]')!;
}

// The library reads the hex field only when it loses focus.
async function readHexInput() {
  getHexInput().dispatchEvent(new FocusEvent('blur'));
  await nextTick();
}

function hasChanges() {
  return props.changed || !isSameColor(color.value, props.initialColor);
}

function apply(value: string) {
  if (!props.open) {
    return;
  }

  if (!props.disabled) {
    addRecentColor(props.historyKey, recentColors, value);
  }

  emit('apply', value);
}

async function confirm() {
  await readHexInput();

  if (hasChanges()) {
    apply(color.value);
  } else {
    emit('cancel');
  }
}

function onEnter(event: KeyboardEvent) {
  // Enter presses the focused button.
  if (event.target instanceof HTMLButtonElement) {
    return;
  }

  event.preventDefault();

  const hexInput = getHexInput();
  if (event.target === hexInput && parseHex(hexInput.value) == null) {
    return;
  }

  void confirm();
}

async function onBackdropClick() {
  await readHexInput();

  if (!hasChanges()) {
    emit('cancel');
  }
}
</script>
