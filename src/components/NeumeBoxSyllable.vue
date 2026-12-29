<template>
  <div
    class="neume"
    :style="style"
    @mousedown.left.exact="$emit('select-single')"
    @mousedown.left.shift.exact="$emit('select-range')"
  >
    <Neume
      v-if="hasMeasureBarLeft && !isMeasureBarAbove"
      :neume="getMeasureBarLeft!"
      :style="measureBarLeftStyle"
      class="measure-bar"
      :class="{ 'selected-bar': isLeftBarSelected }"
      @mousedown.left.exact="onPressBar($event, measureBarLeftSource)"
    />
    <Neume
      v-if="note.vareia && !pageSetup.melkiteRtl"
      :neume="VocalExpressionNeume.Vareia"
      :style="vareiaStyle"
    />
    <!--
      The number is before the neume, so it is placed from the neume's left edge
      and does not split the neume from its marks.
    -->
    <span
      v-if="shownNumber != null"
      class="beat-number"
      :class="{ 'unprinted-number': !hasMeasureNumber }"
      :style="beatNumberPosition"
      ><span :style="beatNumberCss">{{
        getBeatNumberText(shownNumber)
      }}</span></span
    >
    <span v-else-if="needsNumber" class="uncounted-number">?</span>
    <Neume :neume="note.quantitativeNeume" :style="neumeStyle" />
    <Neume
      v-if="note.stavros"
      :neume="VocalExpressionNeume.Cross_Top"
      :style="stavrosStyle"
    />
    <Neume
      v-if="hasVocalExpressionNeume"
      :neume="note.vocalExpressionNeume!"
      :style="vocalExpressionStyle"
    />
    <Neume v-if="hasTimeNeume" :neume="note.timeNeume!" :style="timeStyle" />
    <Neume
      v-if="note.koronis"
      :neume="TimeNeume.Koronis"
      :style="koronisStyle"
    />
    <Neume
      v-if="hasGorgonNeume"
      :neume="note.gorgonNeume!"
      :style="gorgonStyle"
    />
    <Neume
      v-if="hasSecondaryGorgonNeume"
      :neume="note.secondaryGorgonNeume!"
      :style="secondaryGorgonStyle"
    />
    <!-- A bar right after a fthora goes on top of it (see isBarOnFthora). -->
    <Neume
      v-if="isMeasureBarAbove && !isBarOnFthora(note.quantitativeNeume)"
      :neume="getMeasureBarLeft!"
      :style="measureBarLeftStyle"
      :class="{ 'selected-bar': isLeftBarSelected }"
      @mousedown.left.exact="onPressBar($event, measureBarLeftSource)"
    />
    <Neume v-if="hasFthora" :neume="note.fthora!" :style="fthoraStyle" />
    <Neume
      v-if="isMeasureBarAbove && isBarOnFthora(note.quantitativeNeume)"
      :neume="getMeasureBarLeft!"
      :style="measureBarLeftStyle"
      :class="{ 'selected-bar': isLeftBarSelected }"
      @mousedown.left.exact="onPressBar($event, measureBarLeftSource)"
    />
    <Neume
      v-if="hasSecondaryFthora"
      :neume="note.secondaryFthora!"
      :style="secondaryFthoraStyle"
    />
    <Neume
      v-if="hasTertiaryFthora"
      :neume="note.tertiaryFthora!"
      :style="tertiaryFthoraStyle"
    />
    <Neume
      v-if="hasAccidental"
      :neume="note.accidental!"
      :style="accidentalStyle"
    />
    <Neume
      v-if="hasSecondaryAccidental"
      :neume="note.secondaryAccidental!"
      :style="secondaryAccidentalStyle"
    />
    <Neume
      v-if="hasTertiaryAccidental"
      :neume="note.tertiaryAccidental!"
      :style="tertiaryAccidentalStyle"
    />
    <Neume
      v-if="note.noteIndicator && note.noteIndicatorNeume"
      :neume="note.noteIndicatorNeume"
      :style="noteIndicatorStyle"
    />
    <Neume v-if="hasIson" :neume="note.ison!" :style="isonStyle" />
    <Popover v-if="barWarning != null">
      <PopoverTrigger as-child>
        <button
          type="button"
          class="bar-warning"
          :class="{ inside: barWarning.inside }"
          :aria-label="barWarning.message"
          :title="barWarning.message"
          @mousedown.stop
          @click.stop
        >
          <PhWarning weight="fill" size="100%" />
        </button>
      </PopoverTrigger>
      <PopoverContent class="flex w-72 flex-col items-start gap-2 text-sm">
        <p>{{ barWarning.message }}</p>
        <Button
          v-for="(action, i) in barWarning.actions"
          :key="action.change"
          size="sm"
          :variant="i === 0 ? 'default' : 'outline'"
          @click="emit('fit-measure', barWarning.measure, action.change)"
        >
          {{ action.label }}
        </Button>
      </PopoverContent>
    </Popover>
    <Neume
      v-if="hasMeasureBarRight"
      :neume="getMeasureBarRight!"
      :style="measureBarRightStyle"
      class="measure-bar"
      :class="{ 'selected-bar': isRightBarSelected }"
      @mousedown.left.exact="onPressBar($event, measureBarRightSource)"
    />
    <Neume v-if="hasTie" :neume="note.tie!" :style="tieStyle" />
    <Neume
      v-if="note.vareia && pageSetup.melkiteRtl"
      :neume="VocalExpressionNeume.Vareia"
      :style="vareiaStyle"
    />
  </div>
</template>

<script setup lang="ts">
import { PhWarning } from '@phosphor-icons/vue';
import type { CSSProperties, PropType, StyleValue } from 'vue';
import { computed, toRaw } from 'vue';

import Neume from '@/components/NeumeGlyph.vue';
import type { BarWarningView } from '@/components/ScorePageContent.types';
import { Button } from '@/components/ui/button';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import type { Bar } from '@/models/Bar';
import type { NoteElement } from '@/models/Element';
import { isBarOnFthora } from '@/models/NeumeReplacements';
import {
  QuantitativeNeume,
  TimeNeume,
  VocalExpressionNeume,
} from '@/models/Neumes';
import type { PageSetup } from '@/models/PageSetup';
import {
  getBeatNumberPosition,
  getBeatNumberText,
} from '@/services/BeatNumbers';
import { fontService } from '@/services/FontService';
import type { Measure } from '@/services/MeasureDerivation';
import { getTypedNumber, numbersAreHidden } from '@/services/MeasureNumbers';
import type { MeasureFix } from '@/services/NumberedMeasures';
import { withZoom } from '@/utils/withZoom';

const props = defineProps({
  note: {
    type: Object as PropType<NoteElement>,
    required: true,
  },
  pageSetup: {
    type: Object as PropType<PageSetup>,
    required: true,
  },
  // Shared by all notes (see useBeatNumberCss).
  beatNumberCss: {
    type: Object as PropType<CSSProperties>,
    required: true,
  },
  alternateLine: {
    type: Boolean,
    default: false,
  },
  selectedBar: {
    type: Object as PropType<Bar | null>,
    default: null,
  },
  // Whether the note is shown for editing, with marks that are not printed.
  editing: {
    type: Boolean,
    default: false,
  },
  // Editor-only measure feedback.
  barWarning: {
    type: Object as PropType<BarWarningView | null>,
    default: null,
  },
});

// Emitted on mouse press, not click: the press blurs an edited lyric, and the
// layout that follows can replace this element, so a click may never arrive.
const emit = defineEmits<{
  'select-single': [];
  'select-range': [];
  'select-bar': [bar: Bar];
  'fit-measure': [measure: Measure, change: MeasureFix];
}>();

// The bars drawn in each slot, for selecting a bar from its glyph. A bar the
// layout draws at a line start for a martyria before it has no source.
const measureBarLeftSource = computed(() => props.note.measureBarLeftSource);
const measureBarRightSource = computed(
  () =>
    props.note.measureBarRightSource ??
    props.note.computedMeasureBarRightSource,
);

function isSameBar(bar: Bar | null) {
  return bar != null && toRaw(bar) === toRaw(props.selectedBar);
}

const isLeftBarSelected = computed(() => isSameBar(measureBarLeftSource.value));
const isRightBarSelected = computed(() =>
  isSameBar(measureBarRightSource.value),
);

function onPressBar(event: MouseEvent, bar: Bar | null) {
  if (bar != null) {
    event.stopPropagation();
    emit('select-bar', bar);
  }
}

const hasVocalExpressionNeume = computed(
  () => props.note.vocalExpressionNeume != null,
);
const hasTimeNeume = computed(() => props.note.timeNeume != null);
const hasGorgonNeume = computed(() => props.note.gorgonNeume != null);
const hasSecondaryGorgonNeume = computed(
  () => props.note.secondaryGorgonNeume != null,
);
const hasFthora = computed(() => props.note.fthora != null);
const hasSecondaryFthora = computed(() => props.note.secondaryFthora != null);
const hasTertiaryFthora = computed(() => props.note.tertiaryFthora != null);
const hasAccidental = computed(() => props.note.accidental != null);
const hasSecondaryAccidental = computed(
  () => props.note.secondaryAccidental != null,
);
const hasTertiaryAccidental = computed(
  () => props.note.tertiaryAccidental != null,
);
const hasMeasureBarLeft = computed(
  () => props.note.drawnMeasureBarLeft != null,
);
const hasMeasureBarRight = computed(
  () =>
    props.note.measureBarRight != null ||
    props.note.computedMeasureBarRight != null,
);
const hasTransferredMeasureBarRight = computed(
  () =>
    props.note.measureBarRight == null &&
    props.note.computedMeasureBarRight != null,
);
const getMeasureBarLeft = computed(() => props.note.drawnMeasureBarLeft);
const getMeasureBarRight = computed(() =>
  props.note.measureBarRight
    ? props.note.measureBarRight
    : props.note.computedMeasureBarRight,
);
const isMeasureBarAbove = computed(() =>
  props.note.drawnMeasureBarLeft?.endsWith('Above'),
);
const hasMeasureNumber = computed(() => props.note.drawnMeasureNumber != null);
// Where the style does not print numbers, the editor still shows them.
const unprintedNumber = computed(() =>
  props.editing && numbersAreHidden(props.pageSetup)
    ? getTypedNumber(props.note)
    : null,
);
const shownNumber = computed(
  () => props.note.drawnMeasureNumber ?? unprintedNumber.value,
);
const needsNumber = computed(
  () => props.editing && props.note.needsMeasureNumber,
);
const hasIson = computed(() => props.note.ison != null);
const hasTie = computed(() => props.note.tie != null);

function offsetStyle(
  left: number | null | undefined,
  top: number | null | undefined,
) {
  return {
    left: left != null ? `${left}em` : undefined,
    top: top != null ? `${top}em` : undefined,
  };
}

const style = computed(() => {
  return {
    fontFamily: props.pageSetup.neumeDefaultFontFamily,
    fontSize: props.alternateLine
      ? withZoom(props.pageSetup.alternateLineDefaultFontSize)
      : withZoom(props.pageSetup.neumeDefaultFontSize),
    color: props.alternateLine
      ? props.pageSetup.alternateLineDefaultColor
      : props.pageSetup.neumeDefaultColor,
    webkitTextStrokeWidth: withZoom(props.pageSetup.neumeDefaultStrokeWidth),
  } as StyleValue;
});

const gorgonStyle = computed(() => {
  return {
    color: props.pageSetup.gorgonDefaultColor,
    webkitTextStrokeWidth: withZoom(props.pageSetup.gorgonDefaultStrokeWidth),
    ...offsetStyle(
      props.note.gorgonNeumeOffsetX,
      props.note.gorgonNeumeOffsetY,
    ),
  } as StyleValue;
});

const secondaryGorgonStyle = computed(() => {
  return {
    color: props.pageSetup.gorgonDefaultColor,
    webkitTextStrokeWidth: withZoom(props.pageSetup.gorgonDefaultStrokeWidth),
    ...offsetStyle(
      props.note.secondaryGorgonNeumeOffsetX,
      props.note.secondaryGorgonNeumeOffsetY,
    ),
  } as StyleValue;
});

const fthoraStyle = computed(() => {
  return {
    color: props.pageSetup.fthoraDefaultColor,
    webkitTextStrokeWidth: withZoom(props.pageSetup.fthoraDefaultStrokeWidth),
    ...offsetStyle(props.note.fthoraOffsetX, props.note.fthoraOffsetY),
  } as StyleValue;
});

const secondaryFthoraStyle = computed(() => {
  return {
    color: props.pageSetup.fthoraDefaultColor,
    webkitTextStrokeWidth: withZoom(props.pageSetup.fthoraDefaultStrokeWidth),
    ...offsetStyle(
      props.note.secondaryFthoraOffsetX,
      props.note.secondaryFthoraOffsetY,
    ),
  } as StyleValue;
});

const tertiaryFthoraStyle = computed(() => {
  return {
    color: props.pageSetup.fthoraDefaultColor,
    webkitTextStrokeWidth: withZoom(props.pageSetup.fthoraDefaultStrokeWidth),
    ...offsetStyle(
      props.note.tertiaryFthoraOffsetX,
      props.note.tertiaryFthoraOffsetY,
    ),
  } as StyleValue;
});

const accidentalStyle = computed(() => {
  return {
    color: props.pageSetup.accidentalDefaultColor,
    webkitTextStrokeWidth: withZoom(
      props.pageSetup.accidentalDefaultStrokeWidth,
    ),
    ...offsetStyle(props.note.accidentalOffsetX, props.note.accidentalOffsetY),
  } as StyleValue;
});

const secondaryAccidentalStyle = computed(() => {
  return {
    color: props.pageSetup.accidentalDefaultColor,
    webkitTextStrokeWidth: withZoom(
      props.pageSetup.accidentalDefaultStrokeWidth,
    ),
    ...offsetStyle(
      props.note.secondaryAccidentalOffsetX,
      props.note.secondaryAccidentalOffsetY,
    ),
  } as StyleValue;
});

const tertiaryAccidentalStyle = computed(() => {
  return {
    color: props.pageSetup.accidentalDefaultColor,
    webkitTextStrokeWidth: withZoom(
      props.pageSetup.accidentalDefaultStrokeWidth,
    ),
    ...offsetStyle(
      props.note.tertiaryAccidentalOffsetX,
      props.note.tertiaryAccidentalOffsetY,
    ),
  } as StyleValue;
});

// Layout sets the space between a neume and its bars, but it does not lay out
// alternate lines: there it is the gap that AlternateLine puts between neumes,
// so that a bar is centered between them.
const alternateLineBarSpacing = computed(
  () =>
    fontService.getStandardGlue(props.pageSetup.neumeDefaultFontFamily).width *
    props.pageSetup.alternateLineDefaultFontSize,
);

const measureBarLeftStyle = computed(() => {
  return {
    color: props.pageSetup.measureBarDefaultColor,
    webkitTextStrokeWidth: withZoom(
      props.pageSetup.measureBarDefaultStrokeWidth,
    ),
    transform: `translateX(${withZoom(
      props.note.computedMeasureBarLeftOffsetX,
    )})`,
    marginInlineEnd: withZoom(
      props.alternateLine && !isMeasureBarAbove.value
        ? alternateLineBarSpacing.value
        : props.note.computedMeasureBarLeftLeadingSpacing,
    ),
    ...offsetStyle(
      props.note.measureBarLeftOffsetX,
      props.note.measureBarLeftOffsetY,
    ),
  } as StyleValue;
});

const measureBarRightStyle = computed(() => {
  const offsetX =
    props.note.measureBarRightOffsetX != null
      ? `${props.note.measureBarRightOffsetX}em`
      : '0em';
  const offsetY =
    props.note.measureBarRightOffsetY != null
      ? `${props.note.measureBarRightOffsetY}em`
      : undefined;

  if (hasTransferredMeasureBarRight.value) {
    return {
      color: props.pageSetup.measureBarDefaultColor,
      webkitTextStrokeWidth: withZoom(
        props.pageSetup.measureBarDefaultStrokeWidth,
      ),
      position: 'absolute',
      insetInlineStart: `calc(100% + ${withZoom(
        props.note.computedMeasureBarRightTrailingSpacing,
      )})`,
      top: offsetY,
      transform: `translateX(calc(${withZoom(
        props.note.computedMeasureBarRightOffsetX,
      )} + ${offsetX}))`,
    } as StyleValue;
  }

  return {
    color: props.pageSetup.measureBarDefaultColor,
    webkitTextStrokeWidth: withZoom(
      props.pageSetup.measureBarDefaultStrokeWidth,
    ),
    transform: `translateX(${withZoom(
      props.note.computedMeasureBarRightOffsetX,
    )})`,
    marginInlineStart: withZoom(
      props.alternateLine
        ? alternateLineBarSpacing.value
        : props.note.computedMeasureBarRightTrailingSpacing,
    ),
    ...offsetStyle(
      props.note.measureBarRightOffsetX,
      props.note.measureBarRightOffsetY,
    ),
  } as StyleValue;
});

const beatNumberPosition = computed(() => {
  const { x, y } = getBeatNumberPosition(
    props.note,
    props.pageSetup.neumeDefaultFontFamily,
  );
  return offsetStyle(x, y);
});

const noteIndicatorStyle = computed(() => {
  return {
    color: props.pageSetup.noteIndicatorDefaultColor,
    webkitTextStrokeWidth: withZoom(
      props.pageSetup.noteIndicatorDefaultStrokeWidth,
    ),
    ...offsetStyle(
      props.note.noteIndicatorOffsetX,
      props.note.noteIndicatorOffsetY,
    ),
  } as StyleValue;
});

const isonStyle = computed(() => {
  return {
    color: props.pageSetup.isonDefaultColor,
    webkitTextStrokeWidth: withZoom(props.pageSetup.isonDefaultStrokeWidth),
    ...offsetStyle(props.note.isonOffsetX, props.note.computedIsonOffsetY),
  } as StyleValue;
});

const timeStyle = computed(() => {
  return offsetStyle(
    props.note.timeNeumeOffsetX,
    props.note.timeNeumeOffsetY,
  ) as StyleValue;
});

const neumeStyle = computed(() => {
  if (props.note.quantitativeNeume == QuantitativeNeume.Cross) {
    return {
      color: props.pageSetup.crossDefaultColor,
      webkitTextStrokeWidth: withZoom(props.pageSetup.crossDefaultStrokeWidth),
    } as StyleValue;
  } else if (props.note.quantitativeNeume == QuantitativeNeume.Breath) {
    return {
      color: props.pageSetup.breathDefaultColor,
      webkitTextStrokeWidth: withZoom(props.pageSetup.breathDefaultStrokeWidth),
    } as StyleValue;
  }

  return {};
});

const koronisStyle = computed(() => {
  return {
    color: props.pageSetup.koronisDefaultColor,
    webkitTextStrokeWidth: withZoom(props.pageSetup.koronisDefaultStrokeWidth),
    ...offsetStyle(props.note.koronisOffsetX, props.note.koronisOffsetY),
  } as StyleValue;
});

const stavrosStyle = computed(() => {
  return {
    color: props.pageSetup.crossDefaultColor,
    webkitTextStrokeWidth: withZoom(props.pageSetup.crossDefaultStrokeWidth),
    ...offsetStyle(props.note.stavrosOffsetX, props.note.stavrosOffsetY),
  } as StyleValue;
});

const vareiaStyle = computed(() => {
  const style = offsetStyle(
    props.note.vareiaOffsetX,
    props.note.vareiaOffsetY,
  ) as Partial<CSSStyleDeclaration>;

  return {
    ...style,
    marginRight: !props.pageSetup.melkiteRtl
      ? withZoom(props.note.vareiaInternalSpacing)
      : undefined,
    marginLeft: props.pageSetup.melkiteRtl
      ? withZoom(props.note.vareiaInternalSpacing)
      : undefined,
  } as StyleValue;
});

const vocalExpressionStyle = computed(() => {
  const style = offsetStyle(
    props.note.vocalExpressionNeumeOffsetX,
    props.note.vocalExpressionNeumeOffsetY,
  ) as Partial<CSSStyleDeclaration>;

  if (
    props.note.vocalExpressionNeume === VocalExpressionNeume.Heteron ||
    props.note.vocalExpressionNeume ===
      VocalExpressionNeume.HeteronConnecting ||
    props.note.vocalExpressionNeume ===
      VocalExpressionNeume.HeteronConnectingLong ||
    props.note.vocalExpressionNeume === VocalExpressionNeume.Endofonon
  ) {
    style.color = props.pageSetup.heteronDefaultColor;
    style.webkitTextStrokeWidth = withZoom(
      props.pageSetup.heteronDefaultStrokeWidth,
    );
  }

  return style;
});

const tieStyle = computed(() => {
  return offsetStyle(
    props.note.tieOffsetX,
    props.note.tieOffsetY,
  ) as StyleValue;
});
</script>

<!-- Add "scoped" attribute to limit CSS to this component only -->
<style scoped>
/*
 * A beat number: a point at the start of the neume's baseline, moved to the anchor in em of
 * the neume size, with the text centered on it. It takes no space, and a line
 * height of zero keeps it from changing the height of the line.
 */
.beat-number {
  position: relative;
  display: inline-block;
  width: 0;
  line-height: 0;
  white-space: nowrap;
  -webkit-text-stroke-width: 0;
}

.beat-number > span {
  display: inline-block;
  transform: translateX(-50%);
}

/* A beat number that is not printed. */
.unprinted-number {
  opacity: 0.35;
}

/* A measure without a number: its beats are not a whole 2 to 12. */
.uncounted-number {
  position: absolute;
  inset-inline-start: 0;
  top: 0;
  font-family: var(--font-sans);
  font-size: calc(14px * var(--zoom, 1));
  line-height: 1;
  opacity: 0.6;
}

/* A measure warning: an amber triangle above the bar or the last neume. */
.bar-warning {
  position: absolute;
  z-index: 1;
  inset-inline-start: 100%;
  top: calc(-6px * var(--zoom, 1));
  width: calc(12px * var(--zoom, 1));
  height: calc(12px * var(--zoom, 1));
  padding: 0;
  border: none;
  background: none;
  color: var(--chrome-paper-warning);
  cursor: pointer;
  transform: translateX(-50%);
}

.bar-warning.inside {
  inset-inline-start: 50%;
}

.selected-bar {
  background-color: var(--chrome-paper-selection);
}

.neume {
  cursor: default;
  position: relative;
  user-select: none;
}

.measure-bar {
  display: inline-block;
}
</style>
