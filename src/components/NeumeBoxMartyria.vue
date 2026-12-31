<template>
  <component
    :is="embedded ? 'span' : 'div'"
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
        :class="{ 'selected-bar': isSameBar(neume.drawnMeasureBarRightSource) }"
        @mousedown.left.exact="
          onPressBar($event, neume.drawnMeasureBarRightSource)
        "
      />
    </template>
  </component>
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
  /** Drawn in rich text, which sets the size, color and position itself. */
  embedded: {
    type: Boolean,
    default: false,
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

// Lengths follow the document zoom in the score, and the size of the sign in
// rich text, which zooms its text as a whole.
function scaled(x: number) {
  return props.embedded
    ? `${x / props.pageSetup.neumeDefaultFontSize}em`
    : withZoom(x);
}

const style = computed(() => {
  if (props.embedded) {
    return undefined;
  }

  const verticalOffset =
    props.pageSetup.martyriaVerticalOffset + props.neume.verticalOffset;

  return {
    color: props.pageSetup.martyriaDefaultColor,
    fontFamily: props.pageSetup.neumeDefaultFontFamily,
    fontSize: withZoom(props.pageSetup.neumeDefaultFontSize),
    webkitTextStrokeWidth: withZoom(props.pageSetup.martyriaDefaultStrokeWidth),
    // Not position and top, which would override the position that a dialog
    // gives this element.
    transform:
      verticalOffset != 0
        ? `translateY(${withZoom(verticalOffset)})`
        : undefined,
  } as StyleValue;
});

const fthoraStyle = computed(() => {
  return {
    color: props.pageSetup.fthoraDefaultColor,
    webkitTextStrokeWidth: scaled(props.pageSetup.fthoraDefaultStrokeWidth),
  } as StyleValue;
});

const quantitativeNeumeStyle = computed(() => {
  return {
    marginLeft: scaled(props.neume.quantitativeNeumeSpacing),
    color: props.pageSetup.neumeDefaultColor,
    webkitTextStrokeWidth: scaled(props.pageSetup.neumeDefaultStrokeWidth),
  } as StyleValue;
});

const tempoStyle = computed(() => {
  return {
    color: props.pageSetup.tempoDefaultColor,
    webkitTextStrokeWidth: scaled(props.pageSetup.tempoDefaultStrokeWidth),
  } as CSSProperties;
});

const tempoLeftStyle = computed(() => {
  return {
    ...tempoStyle.value,
    left: scaled(props.neume.computedTempoLeftOffsetX),
    marginInlineEnd: scaled(props.neume.tempoLeftSpacing),
  } as StyleValue;
});

const tempoRightStyle = computed(() => {
  return {
    ...tempoStyle.value,
    marginInlineStart: scaled(props.neume.tempoRightSpacing),
  } as StyleValue;
});

const getMeasureBarStyle = () => {
  return {
    color: props.pageSetup.measureBarDefaultColor,
    webkitTextStrokeWidth: scaled(props.pageSetup.measureBarDefaultStrokeWidth),
  };
};

const measureBarStyle = computed(() => getMeasureBarStyle() as StyleValue);

const measureBarLeftStyle = computed(() => {
  return {
    ...getMeasureBarStyle(),
    transform: `translateX(${scaled(
      props.neume.computedMeasureBarLeftOffsetX,
    )})`,
    marginInlineEnd: scaled(props.neume.computedMeasureBarLeftLeadingSpacing),
  } as StyleValue;
});

const measureBarRightStyle = computed(() => {
  // The end-of-line glyph of a bar that starts the next line takes no room in
  // the box, so it is drawn just past it.
  if (props.neume.isMeasureBarRightTransferred) {
    return {
      ...getMeasureBarStyle(),
      position: 'absolute',
      insetInlineStart: `calc(100% + ${scaled(
        props.neume.computedMeasureBarRightTrailingSpacing,
      )})`,
      transform: `translateX(${scaled(
        props.neume.computedMeasureBarRightOffsetX,
      )})`,
    } as StyleValue;
  }

  return {
    ...getMeasureBarStyle(),
    transform: `translateX(${scaled(
      props.neume.computedMeasureBarRightOffsetX,
    )})`,
    marginInlineStart: scaled(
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
