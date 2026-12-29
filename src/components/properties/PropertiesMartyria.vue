<template>
  <PaneAccordion
    :open-sections="openSections"
    @update:open-sections="$emit('update:open-sections', $event)"
  >
    <template #legend>{{
      $t(($) => $.toolbar.main.martyria, { ns: 'toolbar' })
    }}</template>

    <PaneSection
      value="martyria"
      :title="$t(($) => $.toolbar.main.martyria, { ns: 'toolbar' })"
    >
      <MartyriaFields
        :element="element"
        :page-setup="pageSetup"
        id-prefix="properties-martyria"
        @update="$emit('update', $event)"
      />
    </PaneSection>

    <PaneSection
      value="tempo"
      :title="$t(($) => $.toolbar.common.tempoSign, { ns: 'toolbar' })"
    >
      <Field orientation="horizontal">
        <FieldLabel for="properties-martyria-bpm">{{
          $t(($) => $.toolbar.common.bpm, { ns: 'toolbar' })
        }}</FieldLabel>
        <InputBpm
          id="properties-martyria-bpm"
          :disabled="
            element.tempo == null &&
            element.tempoLeft == null &&
            element.tempoRight == null
          "
          :model-value="element.bpm"
          @update:model-value="
            $emit('update', {
              bpm: $event,
            } as Partial<MartyriaElement>)
          "
        />
      </Field>
    </PaneSection>

    <PaneSection
      value="positioning"
      :title="$t(($) => $.toolbar.neume.positioning, { ns: 'toolbar' })"
    >
      <Field orientation="horizontal">
        <FieldLabel for="properties-martyria-vertical-offset">{{
          $t(($) => $.toolbar.common.verticalOffset, { ns: 'toolbar' })
        }}</FieldLabel>
        <InputUnit
          id="properties-martyria-vertical-offset"
          unit="pt"
          :min="-verticalOffsetMax"
          :max="verticalOffsetMax"
          :step="0.5"
          :format-options="fraction2FormatOptions"
          :model-value="element.verticalOffset"
          @update:model-value="
            $emit('update', {
              verticalOffset: $event,
            } as Partial<MartyriaElement>)
          "
        />
      </Field>

      <Field orientation="horizontal">
        <FieldLabel for="properties-martyria-space-after">{{
          $t(($) => $.toolbar.common.spaceAfter, { ns: 'toolbar' })
        }}</FieldLabel>
        <InputUnit
          id="properties-martyria-space-after"
          unit="pt"
          :min="-spaceAfterMax"
          :max="spaceAfterMax"
          :step="0.5"
          :format-options="fraction2FormatOptions"
          :model-value="element.spaceAfter"
          @update:model-value="
            $emit('update', {
              spaceAfter: $event,
            } as Partial<MartyriaElement>)
          "
        />
      </Field>
    </PaneSection>
  </PaneAccordion>
</template>

<script setup lang="ts">
import type { PropType } from 'vue';
import { computed } from 'vue';

import InputBpm from '@/components/InputBpm.vue';
import InputUnit from '@/components/InputUnit.vue';
import PaneAccordion from '@/components/pane/PaneAccordion.vue';
import PaneSection from '@/components/pane/PaneSection.vue';
import MartyriaFields from '@/components/properties/MartyriaFields.vue';
import { Field, FieldLabel } from '@/components/ui/field';
import type { MartyriaElement } from '@/models/Element';
import type { PageSetup } from '@/models/PageSetup';
import { fraction2FormatOptions } from '@/utils/numberFormatOptions';
import { Unit } from '@/utils/Unit';

const props = defineProps({
  element: {
    type: Object as PropType<MartyriaElement>,
    required: true,
  },
  openSections: {
    type: Array as PropType<string[]>,
    required: true,
  },
  pageSetup: {
    type: Object as PropType<PageSetup>,
    required: true,
  },
});

defineEmits(['update', 'update:open-sections']);

const verticalOffsetMax = computed(() =>
  Math.round(Unit.toPt(props.pageSetup.pageHeight)),
);

const spaceAfterMax = computed(() =>
  Math.round(Unit.toPt(props.pageSetup.pageWidth)),
);
</script>
