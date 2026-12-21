<template>
  <div
    class="neume"
    :style="style"
    @mousedown.left.exact="$emit('select-single')"
    @mousedown.left.shift.exact="$emit('select-range')"
  >
    <template v-if="neume.error"> ? </template>
    <template v-else>
      <Neume
        v-if="hasMeasureBarLeft && !isMeasureBarAbove"
        :neume="neume.drawnMeasureBarLeft!"
        :style="measureBarLeftStyle"
        class="measure-bar"
        :class="{ 'selected-bar': isSameBar(neume.measureBarLeftSource) }"
        @mousedown.left.exact="onPressBar($event, neume.measureBarLeftSource)"
      />
      <Neume
        v-if="hasTempoLeft"
        :neume="neume.tempoLeft!"
        :style="tempoLeftStyle"
      />
      <Neume :neume="neume.note" />
      <Neume :neume="neume.rootSign" />
      <Neume v-if="hasFthora" :neume="neume.fthora!" :style="fthoraStyle" />
      <Neume v-if="hasTempo" :neume="neume.tempo!" :style="tempoStyle" />
      <Neume
        v-if="hasMeasureBarLeft && isMeasureBarAbove"
        :neume="neume.drawnMeasureBarLeft!"
        :style="measureBarStyle"
        :class="{ 'selected-bar': isSameBar(neume.measureBarLeftSource) }"
        @mousedown.left.exact="onPressBar($event, neume.measureBarLeftSource)"
      />
      <Neume
        v-if="hasQuantitativeNeume"
        :neume="neume.quantitativeNeume!"
        :style="quantitativeNeumeStyle"
      />
      <Neume
        v-if="hasQuantitativeNeumeFthora"
        :neume="neume.quantitativeNeumeFthora!"
        :style="fthoraStyle"
      />
      <Neume
        v-if="hasTempoRight"
        :neume="neume.tempoRight!"
        :style="tempoRightStyle"
      />
      <Neume
        v-if="hasMeasureBarRight"
        :neume="neume.drawnMeasureBarRight!"
        :style="measureBarRightStyle"
        class="measure-bar"
        :class="{ 'selected-bar': isSameBar(measureBarRightSource) }"
        @mousedown.left.exact="onPressBar($event, measureBarRightSource)"
      />
    </template>
  </div>
</template>

<script setup lang="ts">
import type { CSSProperties, PropType, StyleValue } from 'vue';
import { computed, toRaw } from 'vue';

import Neume from '@/components/NeumeGlyph.vue';
import type { Bar } from '@/models/Bar';
import type { MartyriaElement } from '@/models/Element';
import type { PageSetup } from '@/models/PageSetup';
import { withZoom } from '@/utils/withZoom';

const props = defineProps({
  neume: {
    type: Object as PropType<MartyriaElement>,
    required: true,
  },
  pageSetup: {
    type: Object as PropType<PageSetup>,
    required: true,
  },
  selectedBar: {
    type: Object as PropType<Bar | null>,
    default: null,
  },
});

// Emitted on mouse press, not click: the press blurs an edited lyric, and the
// layout that follows can replace this element, so a click may never arrive.
const emit = defineEmits<{
  'select-single': [];
  'select-range': [];
  'select-bar': [bar: Bar];
}>();

function isSameBar(bar: Bar | null) {
  return bar != null && toRaw(bar) === toRaw(props.selectedBar);
}

function onPressBar(event: MouseEvent, bar: Bar | null) {
  if (bar != null) {
    event.stopPropagation();
    emit('select-bar', bar);
  }
}

const hasFthora = computed(() => props.neume.fthora != null);
const hasTempoLeft = computed(() => props.neume.tempoLeft != null);
const hasTempo = computed(() => props.neume.tempo != null);
const hasTempoRight = computed(() => props.neume.tempoRight != null);
const hasMeasureBarLeft = computed(
  () => props.neume.drawnMeasureBarLeft != null,
);
const hasMeasureBarRight = computed(
  () => props.neume.drawnMeasureBarRight != null,
);
// The end-of-line glyph of a bar that starts the next line takes no room in
// the box, so it is drawn just past it.
const hasTransferredMeasureBarRight = computed(
  () =>
    props.neume.measureBarRight == null &&
    props.neume.computedMeasureBarRight != null,
);
const measureBarRightSource = computed(
  () =>
    props.neume.measureBarRightSource ??
    props.neume.computedMeasureBarRightSource,
);
const hasQuantitativeNeume = computed(
  () => props.neume.quantitativeNeume != null && props.neume.alignRight,
);
const hasQuantitativeNeumeFthora = computed(
  () =>
    hasQuantitativeNeume.value && props.neume.quantitativeNeumeFthora != null,
);
const isMeasureBarAbove = computed(() =>
  props.neume.drawnMeasureBarLeft?.endsWith('Above'),
);

const style = computed(() => {
  const verticalOffset =
    props.pageSetup.martyriaVerticalOffset + props.neume.verticalOffset;

  return {
    color: props.pageSetup.martyriaDefaultColor,
    fontFamily: props.pageSetup.neumeDefaultFontFamily,
    fontSize: withZoom(props.pageSetup.neumeDefaultFontSize),
    webkitTextStrokeWidth: withZoom(props.pageSetup.martyriaDefaultStrokeWidth),
    position: verticalOffset != 0 ? 'relative' : undefined,
    top: verticalOffset != 0 ? withZoom(verticalOffset) : undefined,
  } as StyleValue;
});

const fthoraStyle = computed(() => {
  return {
    color: props.pageSetup.fthoraDefaultColor,
    webkitTextStrokeWidth: withZoom(props.pageSetup.fthoraDefaultStrokeWidth),
  } as StyleValue;
});

const quantitativeNeumeStyle = computed(() => {
  return {
    marginLeft: withZoom(props.neume.quantitativeNeumeSpacing),
    color: props.pageSetup.neumeDefaultColor,
    webkitTextStrokeWidth: withZoom(props.pageSetup.neumeDefaultStrokeWidth),
  } as StyleValue;
});

const tempoStyle = computed(() => {
  return {
    color: props.pageSetup.tempoDefaultColor,
    webkitTextStrokeWidth: withZoom(props.pageSetup.tempoDefaultStrokeWidth),
  } as CSSProperties;
});

const tempoLeftStyle = computed(() => {
  return {
    ...tempoStyle.value,
    left: withZoom(props.neume.computedTempoLeftOffsetX),
    marginInlineEnd: withZoom(props.neume.tempoLeftSpacing),
  } as StyleValue;
});

const tempoRightStyle = computed(() => {
  return {
    ...tempoStyle.value,
    marginInlineStart: withZoom(props.neume.tempoRightSpacing),
  } as StyleValue;
});

const getMeasureBarStyle = () => {
  return {
    color: props.pageSetup.measureBarDefaultColor,
    webkitTextStrokeWidth: withZoom(
      props.pageSetup.measureBarDefaultStrokeWidth,
    ),
  };
};

const measureBarStyle = computed(() => getMeasureBarStyle() as StyleValue);

const measureBarLeftStyle = computed(() => {
  return {
    ...getMeasureBarStyle(),
    transform: `translateX(${withZoom(
      props.neume.computedMeasureBarLeftOffsetX,
    )})`,
    marginInlineEnd: withZoom(props.neume.computedMeasureBarLeftLeadingSpacing),
  } as StyleValue;
});

const measureBarRightStyle = computed(() => {
  if (hasTransferredMeasureBarRight.value) {
    return {
      ...getMeasureBarStyle(),
      position: 'absolute',
      insetInlineStart: `calc(100% + ${withZoom(
        props.neume.computedMeasureBarRightTrailingSpacing,
      )})`,
      transform: `translateX(${withZoom(
        props.neume.computedMeasureBarRightOffsetX,
      )})`,
    } as StyleValue;
  }

  return {
    ...getMeasureBarStyle(),
    transform: `translateX(${withZoom(
      props.neume.computedMeasureBarRightOffsetX,
    )})`,
    marginInlineStart: withZoom(
      props.neume.computedMeasureBarRightTrailingSpacing,
    ),
  } as StyleValue;
});
</script>

<style scoped>
.selected-bar {
  background-color: var(--chrome-paper-selection);
}

.neume {
  position: relative;
  cursor: default;
  user-select: none;
}

.measure-bar {
  display: inline-block;
}
</style>
