<template>
  <component
    :is="embedded ? 'span' : 'div'"
    class="mode-key-container"
    :class="{ embedded }"
    :style="style"
    @click="$emit('select-single')"
  >
    <span class="mode-key-main" :style="mainStyle">
      <span class="mode-key-signature" :dir="resolution.flowDirection">
        <template v-for="(run, index) in resolution.runs" :key="index">
          <span
            v-if="runLayouts[index].separatorBefore.kind !== 'none'"
            class="mode-key-separator"
            :style="getSeparatorStyle(run, runLayouts[index].separatorBefore)"
            aria-hidden="true"
            >{{
              runLayouts[index].separatorBefore.kind === 'wordSpace' ? ' ' : ''
            }}</span
          >
          <span
            v-if="run.kind === 'glyph'"
            class="mode-key-run"
            :style="getRunStyle(run, runLayouts[index])"
            aria-hidden="true"
          >
            <template v-for="neume in run.glyphs" :key="neume">
              <Neume :neume="neume" aria-hidden="true" />
            </template>
          </span>
          <span
            v-else-if="run.kind === 'text' && run.content.layout === 'inline'"
            class="mode-key-run"
            :lang="run.languageTag"
            :dir="run.direction"
            :style="getRunStyle(run, runLayouts[index])"
            aria-hidden="true"
            >{{ run.content.text }}</span
          >
          <span
            v-else-if="run.kind === 'startingPitch'"
            class="mode-key-run starting-pitch"
            :style="getRunStyle(run, runLayouts[index])"
            ><template
              v-for="[role, pitchNote] in [
                ['primary', run.cluster.primary],
                ['secondary', run.cluster.secondary],
              ] as const"
              :key="role"
            >
              <span
                v-if="pitchNote != null"
                class="starting-pitch-note"
                :style="getPitchCellStyle(runLayouts[index], role)"
              >
                <!-- The zero-width marks come first so that every placement
                     is measured from the cell's left edge. -->
                <span
                  v-if="pitchNote.fthoraAbove != null"
                  class="pitch-mark"
                  :style="getPitchMarkStyle(runLayouts[index], role, 'fthora')"
                >
                  <Neume
                    :neume="pitchNote.fthoraAbove"
                    :style="getPitchGlyphStyle(run, runLayouts[index])"
                  />
                </span>
                <span
                  v-if="pitchNote.quantitativeNeumeAbove != null"
                  class="pitch-mark"
                  :style="
                    getPitchMarkStyle(runLayouts[index], role, 'quantitative')
                  "
                >
                  <Neume
                    :neume="pitchNote.quantitativeNeumeAbove"
                    :style="getPitchGlyphStyle(run, runLayouts[index])"
                  />
                </span>
                <span
                  v-if="run.noteText != null"
                  :dir="run.noteText.direction"
                  :lang="run.noteText.languageTag"
                  :style="
                    getPitchTextStyle(
                      run.noteText.appearance,
                      runLayouts[index],
                      role,
                    )
                  "
                  >{{ run.noteText.names[pitchNote.note] }}</span
                >
                <Neume
                  v-else
                  :neume="pitchNote.note"
                  :style="
                    getPitchTextStyle(run.appearance, runLayouts[index], role)
                  "
                />
              </span>
              <span
                v-if="
                  role === 'primary' &&
                  run.cluster.primary != null &&
                  run.cluster.secondary != null
                "
                class="pitch-cluster-separator"
                :style="
                  getFixedSeparatorStyle(
                    run,
                    runLayouts[index].pitch!.clusterSeparatorWidth,
                  )
                "
                aria-hidden="true"
              />
            </template>
            <!-- The first spacer stays outside the LTR wrapper so it sits
                 next to the pitch name in RTL runs too. -->
            <span
              v-if="
                hasPitchNote(run.cluster) &&
                run.cluster.trailingGlyphGroups.length > 0
              "
              class="pitch-note-to-trailing"
              :style="
                getFixedSeparatorStyle(
                  run,
                  runLayouts[index].pitch!.noteToTrailingWidth,
                )
              "
              aria-hidden="true"
            />
            <span
              v-if="run.cluster.trailingGlyphGroups.length > 0"
              class="pitch-trailing"
              dir="ltr"
            >
              <template
                v-for="(group, groupIndex) in run.cluster.trailingGlyphGroups"
                :key="groupIndex"
              >
                <span
                  v-if="groupIndex > 0"
                  class="pitch-trailing-glue"
                  :style="getPitchTrailingGlueStyle(runLayouts[index])"
                  aria-hidden="true"
                />
                <span
                  class="pitch-trailing-group"
                  :style="{
                    top: withZoom(
                      runLayouts[index].pitch!.trailingGlyphTopOffsets[
                        groupIndex
                      ],
                    ),
                  }"
                >
                  <Neume v-for="neume in group" :key="neume" :neume="neume" />
                </span>
              </template>
            </span>
          </span>
          <template
            v-else-if="
              run.kind === 'text' && run.content.layout === 'stackedCharacters'
            "
          >
            <span
              class="mode-key-run mode-key-stacked-characters"
              :style="getStackedCharactersStyle(run, runLayouts[index])"
              aria-hidden="true"
            >
              <span
                :style="getStackedCharacterStyle(runLayouts[index], 'top')"
                aria-hidden="true"
                >{{ run.content.topCharacter }}</span
              >
              <span
                :style="getStackedCharacterStyle(runLayouts[index], 'bottom')"
                aria-hidden="true"
                >{{ run.content.bottomCharacter }}</span
              >
            </span>
          </template>
        </template>
        <span
          v-if="layout.trailingSeparator.kind !== 'none'"
          class="mode-key-separator"
          :style="
            getFixedSeparatorStyle(
              resolution.runs[resolution.runs.length - 1],
              layout.trailingSeparator.width,
            )
          "
          aria-hidden="true"
        />
      </span>
      <Neume
        v-if="element.tempo != null && (!element.tempoAlignRight || embedded)"
        :neume="element.tempo"
        :style="tempoStyle"
      />
    </span>
    <span
      ref="rightContainer"
      class="right-container"
      :style="rightContainerStyle"
    >
      <span
        class="mode-key-baseline-strut"
        :style="baselineStrutStyle"
        aria-hidden="true"
      />
      <span
        v-if="element.showAmbitus && !embedded"
        class="ambitus"
        :style="ambitusContainerStyle"
      >
        <span class="ambitus-text">(</span>
        <span class="ambitus-low" :style="ambitusStyleLow">
          <Neume :neume="element.ambitusLowNote" />
          <Neume :neume="element.ambitusLowRootSign" />
        </span>
        <span class="ambitus-text">-</span>
        <span class="ambitus-high" :style="ambitusStyleHigh">
          <Neume :neume="element.ambitusHighNote" />
          <Neume :neume="element.ambitusHighRootSign" />
        </span>
        <span class="ambitus-text">)</span>
      </span>

      <Neume
        v-if="element.tempo != null && element.tempoAlignRight && !embedded"
        :neume="element.tempo"
        :style="tempoStyle"
      />
    </span>
  </component>
</template>

<script setup lang="ts">
import type { CSSProperties, PropType, StyleValue } from 'vue';
import { computed, onMounted, ref } from 'vue';

import Neume from '@/components/NeumeGlyph.vue';
import { useResizeObserver } from '@/composables/useResizeObserver';
import { type ModeKeyElement, TextBoxAlignment } from '@/models/Element';
import type {
  InitialMartyriaRunLayout,
  InitialMartyriaSeparatorLayout,
} from '@/models/InitialMartyriaLayout';
import type {
  InitialMartyriaAppearance,
  InitialMartyriaStartingNoteRun,
  ResolvedInitialMartyriaRun,
} from '@/models/InitialMartyriaStyle';
import type { PageSetup } from '@/models/PageSetup';
import { DEFAULT_FONT_STYLE } from '@/utils/fontConstants';
import { resolveFontStyle } from '@/utils/fontStyle';
import { getFontFamilyWithFallback } from '@/utils/getFontFamilyWithFallback';
import { withZoom } from '@/utils/withZoom';

defineEmits(['select-single']);
const props = defineProps({
  element: {
    type: Object as PropType<ModeKeyElement>,
    required: true,
  },
  pageSetup: {
    type: Object as PropType<PageSetup>,
    required: true,
  },
  embedded: {
    type: Boolean,
    default: false,
  },
});

type TextRun = Extract<ResolvedInitialMartyriaRun, { kind: 'text' }>;
type PitchRole = 'primary' | 'secondary';

// The layout service measures every element before it is rendered; this
// component only applies zoom to what it stored.
const layout = computed(() => props.element.computedInitialMartyriaLayout!);
const resolution = computed(() => layout.value.resolution);
const runLayouts = computed(() => layout.value.runs);
const baseTextAppearance = computed(() => layout.value.primaryAppearance);
const rightContainer = ref<HTMLElement | null>(null);
const rightAccessoryWidth = ref(0);
const { observe: observeRightAccessory } = useResizeObserver();

// Every run, accessory, and pitch style sets the same three face properties
// from the resolved face.
function faceCss(fontFamily: string, fontStyle: string) {
  const font = resolveFontStyle(fontFamily, fontStyle);
  return {
    fontFamily: getFontFamilyWithFallback(font.cssFontFamily),
    fontStyle: font.cssFontStyle,
    fontWeight: font.cssFontWeight,
  };
}

// The OpenType features a text appearance carries; glyph runs never set them.
function fontVariantCss(appearance: InitialMartyriaAppearance) {
  return {
    fontVariantCaps: appearance.fontVariantCaps,
    fontVariantNumeric: appearance.fontVariantNumeric,
    fontVariantLigatures: appearance.fontVariantLigatures,
    fontVariantAlternates: appearance.fontVariantAlternates,
  };
}

const mainStyle = computed(() => {
  const verticalClipMargin = withZoom(
    -Math.max(
      props.element.height,
      props.embedded
        ? 0
        : layout.value.inkBounds.bottom - layout.value.inkBounds.top,
    ),
  );
  return {
    position: 'relative',
    // A standalone mode key is positioned inside a score-layout box whose top
    // is independent of its text baseline. In CKEditor's inline formatting
    // context, the browser already aligns this line box's alphabetic baseline
    // with adjacent text, so applying the score-box offset would lift it twice.
    top: props.embedded
      ? 0
      : withZoom(props.element.computedFlowTop - props.element.computedTop),
    clipPath:
      props.element.alignment === TextBoxAlignment.Right
        ? undefined
        : `inset(${verticalClipMargin} ${rightAccessoryWidth.value}px ${verticalClipMargin} 0)`,
  } as CSSProperties;
});

const rightContainerStyle = computed(() => ({
  top: withZoom(
    props.element.computedFlowTop -
      props.element.computedTop -
      props.element.height,
  ),
}));

// Keep the CSS line box anchored by the explicit baseline strut rather than
// by zoom-dependent font metrics from any visible signature run.
const baselineStrutStyle = computed(() => ({
  height: withZoom(
    Math.max(0, -props.element.computedFlowTop) + props.element.height,
  ),
}));

onMounted(() => {
  if (rightContainer.value == null) {
    return;
  }

  const updateRightAccessoryWidth = () => {
    rightAccessoryWidth.value = rightContainer.value?.offsetWidth ?? 0;
  };

  observeRightAccessory(rightContainer.value, updateRightAccessoryWidth);
  updateRightAccessoryWidth();
});

const style = computed(() => {
  return {
    // Rich text editors zoom their complete editing surface with a transform.
    // Let that transform scale an embedded key exactly once instead of also
    // applying the document zoom to every internal ModeKey measurement.
    '--zoom': props.embedded ? 1 : undefined,
    color: props.element.computedColor,
    fontFamily: props.element.computedFontFamily,
    fontSize: withZoom(props.element.computedFontSize),
    textAlign: props.element.alignment,
    width: withZoom(props.element.width),
    height: withZoom(props.element.height),
    webkitTextStrokeWidth: withZoom(props.element.computedStrokeWidth),
  } as StyleValue;
});

const tempoStyle = computed(() => {
  const style = {
    color: props.pageSetup.tempoDefaultColor,
    fontSize: withZoom(layout.value.accessory.fontSize),
    lineHeight: 'normal',
    webkitTextStrokeWidth: withZoom(props.pageSetup.tempoDefaultStrokeWidth),
    top: withZoom(layout.value.accessory.baselineOffset),
    marginLeft: withZoom(layout.value.accessory.tempoMarginLeft),
  } as StyleValue;

  return style;
});

const ambitusStyle = computed(
  () =>
    ({
      color: props.pageSetup.martyriaDefaultColor,
      ...faceCss(props.element.computedFontFamily, DEFAULT_FONT_STYLE),
      fontSize: withZoom(layout.value.accessory.fontSize),
      webkitTextStrokeWidth: withZoom(
        props.pageSetup.martyriaDefaultStrokeWidth,
      ),
      position: 'relative',
      top: withZoom(layout.value.accessory.baselineOffset),
    }) as CSSProperties,
);

const ambitusContainerStyle = computed(() => {
  const appearance = baseTextAppearance.value;

  return {
    color: appearance.color,
    ...faceCss(appearance.fontFamily, appearance.fontStyle),
    fontSize: withZoom(appearance.fontSize),
    ...fontVariantCss(appearance),
    lineHeight: 'normal',
    webkitTextStrokeColor: appearance.strokeColor,
    webkitTextStrokeWidth: withZoom(appearance.strokeWidth),
  } as CSSProperties;
});

// The ambitus layout is only stored when the ambitus is drawn.
const ambitusStyleLow = computed(
  () =>
    ({
      ...ambitusStyle.value,
      marginLeft: withZoom(layout.value.ambitus!.lowMarginLeft),
      marginRight: withZoom(10),
    }) as CSSProperties,
);

const ambitusStyleHigh = computed(
  () =>
    ({
      ...ambitusStyle.value,
      marginLeft: withZoom(10),
      marginRight: withZoom(layout.value.ambitus!.highMarginRight),
    }) as CSSProperties,
);

function getRunStyle(
  run: ResolvedInitialMartyriaRun,
  runLayout: InitialMartyriaRunLayout,
) {
  const appearance = run.appearance;
  const isGlyph = run.kind === 'glyph';
  const isText = run.kind === 'text';
  return {
    color: isGlyph ? undefined : appearance.color,
    ...faceCss(appearance.fontFamily, appearance.fontStyle),
    fontSize: withZoom(runLayout.fontSize),
    ...(isText ? fontVariantCss(appearance) : undefined),
    webkitTextStrokeColor: isGlyph ? undefined : appearance.strokeColor,
    webkitTextStrokeWidth: isGlyph
      ? undefined
      : withZoom(appearance.strokeWidth),
    top:
      runLayout.baselineShift === 0
        ? undefined
        : withZoom(-runLayout.baselineShift),
    direction: run.direction,
    unicodeBidi: 'isolate',
  } as CSSProperties;
}

function getSeparatorStyle(
  run: ResolvedInitialMartyriaRun,
  separator: InitialMartyriaSeparatorLayout,
) {
  if (separator.kind === 'wordSpace') {
    const wordSpaceFont = separator.wordSpaceFont!;
    return {
      ...faceCss(wordSpaceFont.fontFamily, wordSpaceFont.fontStyle),
      fontSize: withZoom(wordSpaceFont.fontSize),
      direction: run.direction,
    } as CSSProperties;
  }
  return getFixedSeparatorStyle(run, separator.width);
}

function getFixedSeparatorStyle(
  run: ResolvedInitialMartyriaRun,
  width: number,
) {
  return {
    display: 'inline-block',
    width: withZoom(width),
    direction: run.direction,
  } as CSSProperties;
}

function getStackedCharactersStyle(
  run: TextRun,
  runLayout: InitialMartyriaRunLayout,
) {
  const { geometry } = runLayout.stackedCharacters!;
  const style = getRunStyle(run, runLayout);
  const height = geometry.bottom - geometry.top;

  return {
    ...style,
    display: 'inline-block',
    height: withZoom(height),
    position: 'relative',
    verticalAlign: withZoom(-geometry.bottom),
    width: withZoom(geometry.width),
  } as CSSProperties;
}

function getStackedCharacterStyle(
  runLayout: InitialMartyriaRunLayout,
  position: 'top' | 'bottom',
) {
  const { geometry, lineHeight } = runLayout.stackedCharacters!;
  const row = position === 'top' ? geometry.topRow : geometry.bottomRow;

  return {
    display: 'block',
    left: 0,
    lineHeight: withZoom(lineHeight),
    position: 'absolute',
    textAlign: 'center',
    top: withZoom(row.top),
    whiteSpace: 'nowrap',
    width: '100%',
  } as CSSProperties;
}

function getPitchCellStyle(
  runLayout: InitialMartyriaRunLayout,
  role: PitchRole,
) {
  const pitch = runLayout.pitch!;
  return {
    top:
      pitch.noteBaselineShift === 0
        ? undefined
        : withZoom(-pitch.noteBaselineShift),
    width: withZoom(pitch[role]!.width),
  } as CSSProperties;
}

/** The note name, or the note glyph, set at the run's note size. */
function getPitchTextStyle(
  appearance: InitialMartyriaAppearance,
  runLayout: InitialMartyriaRunLayout,
  role: PitchRole,
) {
  const pitch = runLayout.pitch!;
  const geometry = pitch[role]!;

  return {
    color: appearance.color,
    left: withZoom(geometry.text.left),
    position: 'relative',
    ...faceCss(appearance.fontFamily, appearance.fontStyle),
    fontSize: withZoom(pitch.textFontSize),
    ...fontVariantCss(appearance),
    webkitTextStrokeColor: appearance.strokeColor,
    webkitTextStrokeWidth: withZoom(appearance.strokeWidth),
    whiteSpace: 'nowrap',
  } as CSSProperties;
}

function getPitchMarkStyle(
  runLayout: InitialMartyriaRunLayout,
  role: PitchRole,
  kind: 'fthora' | 'quantitative',
) {
  const placement = runLayout.pitch![role]![kind]!;
  return {
    left: withZoom(placement.left),
    top: withZoom(placement.baseline),
  } as CSSProperties;
}

function getPitchGlyphStyle(
  run: InitialMartyriaStartingNoteRun,
  runLayout: InitialMartyriaRunLayout,
) {
  const appearance = run.appearance;

  return {
    color: appearance.color,
    ...faceCss(appearance.fontFamily, appearance.fontStyle),
    fontSize: withZoom(runLayout.fontSize),
    webkitTextStrokeColor: appearance.strokeColor,
    webkitTextStrokeWidth: withZoom(appearance.strokeWidth),
  } as CSSProperties;
}

function hasPitchNote(cluster: InitialMartyriaStartingNoteRun['cluster']) {
  return cluster.primary != null || cluster.secondary != null;
}

function getPitchTrailingGlueStyle(runLayout: InitialMartyriaRunLayout) {
  return {
    display: 'inline-block',
    width: withZoom(runLayout.pitch!.trailingGlueWidth),
  } as CSSProperties;
}
</script>

<style scoped>
.mode-key-container {
  outline: 1px dotted black;
  box-sizing: border-box;
  line-height: normal;
  user-select: none;

  position: relative;
}

.mode-key-container.embedded {
  outline: none;
}

/* The line boxes inside can be taller than the mode key. Only its own box takes
   clicks, so that they do not cover the element above. */
.mode-key-container:not(.embedded) > * {
  pointer-events: none;
}

.right-container {
  line-height: 0;
  position: absolute;
  top: 0;
  right: 0;
  white-space: nowrap;
}

.mode-key-main {
  display: block;
  overflow-x: clip;
  overflow-y: visible;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.mode-key-baseline-strut {
  display: inline-block;
  width: 0;
  vertical-align: baseline;
}

.mode-key-run {
  position: relative;
}

.mode-key-signature {
  unicode-bidi: isolate;
}

/* The note name and its marks sit in flow on the line baseline, so they align
   with the neighboring runs exactly at every zoom. Marks are shifted by
   relative offsets, which never depend on font metrics. */
.starting-pitch-note {
  display: inline-block;
  position: relative;
  direction: ltr;
  text-align: left;
}

.pitch-mark {
  display: inline-block;
  position: relative;
  width: 0;
}

.pitch-trailing,
.pitch-trailing-group {
  display: inline-block;
}

.pitch-trailing-group {
  position: relative;
}

.ambitus {
  position: relative;
}
</style>
