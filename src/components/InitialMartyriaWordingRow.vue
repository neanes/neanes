<template>
  <div
    class="relative border-b last:border-b-0"
    :class="
      selected && 'bg-accent/50 outline-2 -outline-offset-2 outline-foreground'
    "
  >
    <RadioGroupItem
      :value="value"
      class="flex min-h-11 w-full flex-col items-stretch gap-1 px-3 py-2 text-left transition-colors hover:bg-muted focus-visible:ring-1 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset"
      :aria-label="accessibleName"
      :aria-describedby="readingId"
      @dblclick="emit('commit')"
      @keydown.enter="emit('commit')"
    >
      <InitialMartyriaSample
        :martyria-style="martyriaStyle"
        :paragraph-styles="paragraphStyles"
        :template-id="sample.templateId"
        :page-setup="pageSetup"
        :max-font-size="18"
        :align="readingDirection === 'rtl' ? 'end' : 'start'"
      />
      <span
        v-if="inUse"
        class="flex"
        :class="readingDirection === 'rtl' && 'justify-end'"
        aria-hidden="true"
      >
        <Badge variant="secondary" class="text-[11px] font-normal">
          {{ inUseLabel }}
        </Badge>
      </span>
    </RadioGroupItem>
    <!--
      The reading, outside the button so that it keeps its language: a
      button's name and contents reach screen readers as plain text in the
      interface language, which cannot switch to the reading's voice.
    -->
    <span
      :id="readingId"
      class="sr-only"
      :lang="structure.languageId"
      :dir="readingDirection"
      :style="languageTextStyle"
      >{{ reading }}</span
    >
  </div>
</template>

<script setup lang="ts">
import { useTranslation } from 'i18next-vue';
import { RadioGroupItem } from 'reka-ui';
import { computed, useId } from 'vue';

import InitialMartyriaSample from '@/components/InitialMartyriaSample.vue';
import { Badge } from '@/components/ui/badge';
import { getInitialMartyriaLexicon } from '@/models/InitialMartyriaLexicon';
import { getInitialMartyriaPronunciation } from '@/models/InitialMartyriaResolver';
import type {
  InitialMartyriaLettering,
  InitialMartyriaStructure,
  InitialMartyriaStyle,
} from '@/models/InitialMartyriaStyle';
import type { PageSetup } from '@/models/PageSetup';
import type { ParagraphStyle } from '@/models/ParagraphStyle';
import { getInitialMartyriaLanguageTextStyle } from '@/utils/initialMartyriaLabels';

import {
  type getSample,
  withInitialMartyriaStyleStructure,
} from './InitialMartyriaStylesDialog.shared';

const ns = 'dialog';

/**
 * One choice in a wording picker list: a wording previewed in one mode, set
 * at the side its language reads from, so the list reads straight down.
 */
const props = defineProps<{
  /** The value the option stands for in its radio group. */
  value: string;
  /** The style whose typography the preview takes. */
  base: InitialMartyriaStyle;
  structure: InitialMartyriaStructure;
  lettering: InitialMartyriaLettering;
  sample: ReturnType<typeof getSample>;
  paragraphStyles: ParagraphStyle[];
  pageSetup: PageSetup;
  /** What the preview prints, in plain text, which names the option. */
  name: string;
  /** Whether this is the chosen option. */
  selected: boolean;
  /** Whether another style of the document already reads this way. */
  inUse: boolean;
}>();

/** Double-click or Enter takes the wording without the confirm button. */
const emit = defineEmits<{ commit: [] }>();

const martyriaStyle = computed(() =>
  withInitialMartyriaStyleStructure(
    props.base,
    props.structure,
    props.lettering,
  ),
);

const reading = computed(() =>
  getInitialMartyriaPronunciation(props.structure, props.sample.readingContext),
);

const languageTextStyle = computed(() =>
  getInitialMartyriaLanguageTextStyle(props.structure.languageId),
);
const readingDirection = computed(
  () => getInitialMartyriaLexicon(props.structure).direction,
);

const { t } = useTranslation();

const readingId = useId();

const inUseLabel = computed(() =>
  t(($) => $.dialog.initialMartyriaStyles.inUse, { ns }),
);

/*
 * The printed words name the option; the reading, in the wording's own
 * language, describes it.
 */
const accessibleName = computed(() =>
  props.inUse ? `${props.name}. ${inUseLabel.value}` : props.name,
);
</script>
