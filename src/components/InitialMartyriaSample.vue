<template>
  <span
    ref="frame"
    class="initial-martyria-sample flex w-full"
    :class="justifyClasses[align]"
    :style="{
      '--zoom': zoom,
      paddingTop: withZoom(sample.inkOverflow.top),
      paddingBottom: withZoom(sample.inkOverflow.bottom),
    }"
    aria-hidden="true"
  >
    <ModeKey
      class="initial-martyria-sample-key !w-auto"
      :element="sample.element"
      :page-setup="pageSetup"
    />
  </span>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';

import ModeKey from '@/components/ModeKey.vue';
import { useResizeObserver } from '@/composables/useResizeObserver';
import { ModeKeyElement, TextBoxAlignment } from '@/models/Element';
import { resolveInitialMartyriaStyleAppearances } from '@/models/InitialMartyriaResolver';
import type { InitialMartyriaStyle } from '@/models/InitialMartyriaStyle';
import { getModeKeyInkOverflow } from '@/models/ModeKeyLineBox';
import { modeKeyTemplates } from '@/models/ModeKeys';
import type { PageSetup } from '@/models/PageSetup';
import type { ParagraphStyle } from '@/models/ParagraphStyle';
import { LayoutService } from '@/services/LayoutService';
import { withZoom } from '@/utils/withZoom';

/**
 * One initial martyria rendered for a mode key template, exactly as the
 * score would draw it, scaled down when it would not fit its frame.
 */
const props = withDefaults(
  defineProps<{
    martyriaStyle: InitialMartyriaStyle;
    paragraphStyles: ParagraphStyle[];
    templateId: number;
    pageSetup: PageSetup;
    /** Text taller than this (in pixels) is scaled down. */
    maxFontSize?: number | null;
    /** Where the martyria sits in its frame. */
    align?: 'center' | 'start' | 'end';
  }>(),
  { maxFontSize: null, align: 'center' },
);

const justifyClasses = {
  center: 'justify-center',
  start: 'justify-start',
  end: 'justify-end',
};

const frame = ref<HTMLElement | null>(null);
const frameWidth = ref<number | null>(null);
const { observe } = useResizeObserver();

onMounted(() => {
  if (frame.value != null) {
    observe(frame.value, ([entry]) => {
      frameWidth.value = entry.contentRect.width;
    });
  }
});

const sample = computed(() => {
  const template = modeKeyTemplates.find(
    (item) => item.id === props.templateId,
  )!;
  const element = ModeKeyElement.createFromTemplate(
    template,
    props.pageSetup.useOptionalDiatonicFthoras,
    TextBoxAlignment.Left,
  );

  const resolvedStyle = resolveInitialMartyriaStyleAppearances(
    props.martyriaStyle,
    props.paragraphStyles,
  );
  const geometry = LayoutService.layoutModeKey(
    element,
    props.pageSetup,
    resolvedStyle,
  );
  return {
    element,
    fontSize: element.computedFontSize,
    width: geometry.width,
    inkOverflow: getModeKeyInkOverflow(geometry, geometry.layout.inkBounds),
  };
});

const zoom = computed(() => {
  const limits = [1];
  if (props.maxFontSize != null) {
    limits.push(props.maxFontSize / sample.value.fontSize);
  }
  if (frameWidth.value != null && sample.value.width > 0) {
    limits.push(frameWidth.value / sample.value.width);
  }
  return Math.min(...limits);
});
</script>

<style scoped>
:deep(.initial-martyria-sample-key.mode-key-container) {
  border: 0;
  outline: 0;
}
</style>
