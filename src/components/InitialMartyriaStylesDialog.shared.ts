import { computed } from 'vue';

import { ModeKeyElement } from '@/models/Element';
import { getInitialMartyriaLexicon } from '@/models/InitialMartyriaLexicon';
import {
  getInitialMartyriaContext,
  getSupportedInitialMartyriaLettering,
} from '@/models/InitialMartyriaResolver';
import {
  cloneInitialMartyriaStyle,
  type InitialMartyriaLettering,
  type InitialMartyriaStructure,
  type InitialMartyriaStyle,
  type ModeKeyMode,
} from '@/models/InitialMartyriaStyle';
import { modeKeyTemplates } from '@/models/ModeKeys';
import type { ModelSelector } from '@/models/NeumeI18nMappings';
import { getInitialMartyriaLanguageTextStyle } from '@/utils/initialMartyriaLabels';

const sampleModeLabelSelectors: Record<ModeKeyMode, ModelSelector> = {
  1: ($) => $.model.mode.first,
  2: ($) => $.model.mode.second,
  3: ($) => $.model.mode.third,
  4: ($) => $.model.mode.fourth,
  5: ($) => $.model.mode.plagalFirst,
  6: ($) => $.model.mode.plagalSecond,
  7: ($) => $.model.mode.grave,
  8: ($) => $.model.mode.plagalFourth,
};

/**
 * A mode as previewed: its label, the template standing in for it, and what
 * the preview's reading needs of that template: its mode and its notes.
 */
export function getSample(mode: ModeKeyMode) {
  const template = getSampleTemplate(mode);
  return {
    mode,
    labelSelector: sampleModeLabelSelectors[mode],
    templateId: template.id,
    readingContext: getInitialMartyriaContext(
      ModeKeyElement.createFromTemplate(template),
    ),
  };
}

/** The first template of a mode stands in for the mode in previews. */
function getSampleTemplate(mode: ModeKeyMode) {
  return modeKeyTemplates.find((template) => template.mode === mode)!;
}

/**
 * Carry a style's typography to another wording. The lettering is kept, or
 * the one given is used, wherever the structure supports it.
 */
export function withInitialMartyriaStyleStructure(
  style: InitialMartyriaStyle,
  structure: InitialMartyriaStructure,
  lettering: InitialMartyriaLettering = style.lettering,
) {
  const next = cloneInitialMartyriaStyle(style);
  next.structure = { ...structure };
  next.lettering = getSupportedInitialMartyriaLettering(lettering, structure);
  return next;
}

/**
 * How a wording picker shows a wording: the style it previews in, taking
 * the typography of a base style, and its language's direction and text
 * style for readings.
 */
export function useInitialMartyriaWordingDisplay(props: {
  base: InitialMartyriaStyle;
  structure: InitialMartyriaStructure;
  lettering: InitialMartyriaLettering;
}) {
  return {
    martyriaStyle: computed(() =>
      withInitialMartyriaStyleStructure(
        props.base,
        props.structure,
        props.lettering,
      ),
    ),
    direction: computed(
      () => getInitialMartyriaLexicon(props.structure).direction,
    ),
    languageTextStyle: computed(() =>
      getInitialMartyriaLanguageTextStyle(props.structure.languageId),
    ),
  };
}
