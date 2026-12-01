<template>
  <div
    class="grid gap-x-6"
    :class="compact ? 'grid-cols-4 gap-y-2' : 'grid-cols-2 gap-y-3'"
    :dir="direction"
    :lang="structure.languageId"
  >
    <div
      v-for="sample in samples"
      :key="sample.mode"
      class="flex min-w-0 flex-col gap-0.5"
    >
      <InitialMartyriaSample
        :martyria-style="martyriaStyle"
        :paragraph-styles="paragraphStyles"
        :template-id="sample.templateId"
        :page-setup="pageSetup"
        :max-font-size="18"
        :align="direction === 'rtl' ? 'end' : 'start'"
      />
      <span class="text-xs text-muted-foreground" :style="languageTextStyle">
        {{ getInitialMartyriaPronunciation(structure, sample.readingContext) }}
      </span>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';

import InitialMartyriaSample from '@/components/InitialMartyriaSample.vue';
import { getInitialMartyriaLexicon } from '@/models/InitialMartyriaLexicon';
import { getInitialMartyriaPronunciation } from '@/models/InitialMartyriaResolver';
import type {
  InitialMartyriaLettering,
  InitialMartyriaStructure,
  InitialMartyriaStyle,
  ModeKeyMode,
} from '@/models/InitialMartyriaStyle';
import type { PageSetup } from '@/models/PageSetup';
import type { ParagraphStyle } from '@/models/ParagraphStyle';
import { getInitialMartyriaLanguageTextStyle } from '@/utils/initialMartyriaLabels';

import {
  getSample,
  withInitialMartyriaStyleStructure,
} from './InitialMartyriaStylesDialog.shared';

/**
 * A wording in all eight modes with their readings, each authentic mode
 * paired with its plagal: 1 and 5, 2 and 6, 3 and 7, 4 and 8. Each pair
 * shares a row, or when compact a column, so the four authentic modes
 * share the first row and the preview takes half the height.
 */
const props = defineProps<{
  /** The style whose typography the previews take. */
  base: InitialMartyriaStyle;
  structure: InitialMartyriaStructure;
  lettering: InitialMartyriaLettering;
  paragraphStyles: ParagraphStyle[];
  pageSetup: PageSetup;
  /** Whether to set each pair in a column rather than a row. */
  compact?: boolean;
}>();

// In reading order: pairs by row, or, in four columns, by column.
const pairsByRow: ModeKeyMode[] = [1, 5, 2, 6, 3, 7, 4, 8];
const pairsByColumn: ModeKeyMode[] = [1, 2, 3, 4, 5, 6, 7, 8];
const samples = computed(() =>
  (props.compact ? pairsByColumn : pairsByRow).map(getSample),
);

const martyriaStyle = computed(() =>
  withInitialMartyriaStyleStructure(
    props.base,
    props.structure,
    props.lettering,
  ),
);

const direction = computed(
  () => getInitialMartyriaLexicon(props.structure).direction,
);

const languageTextStyle = computed(() =>
  getInitialMartyriaLanguageTextStyle(props.structure.languageId),
);
</script>
