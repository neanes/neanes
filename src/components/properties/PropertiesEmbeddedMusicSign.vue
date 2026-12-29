<template>
  <PaneSection
    v-if="martyria !== null"
    value="martyria"
    :title="$t(($) => $.toolbar.main.martyria, { ns: 'toolbar' })"
  >
    <MartyriaFields
      embedded
      :element="martyria"
      :page-setup="pageSetup"
      id-prefix="properties-embedded-martyria"
      @update="update"
      @update:select-open="emit('update:select-open', $event)"
    />
  </PaneSection>

  <PaneSection
    v-if="selected !== null"
    value="tempo"
    :title="$t(($) => $.toolbar.common.tempoSign, { ns: 'toolbar' })"
  >
    <Field v-if="tempo !== null">
      <FieldLabel for="properties-embedded-tempo-sign">{{
        $t(($) => $.toolbar.common.tempoSign, { ns: 'toolbar' })
      }}</FieldLabel>
      <TempoSignSelect
        id="properties-embedded-tempo-sign"
        :model-value="tempo.neume"
        @update:model-value="setTempoSign($event!)"
        @update:open="emit('update:select-open', $event)"
      />
    </Field>
    <Field orientation="horizontal">
      <FieldLabel for="properties-embedded-tempo-bpm">{{
        $t(($) => $.toolbar.common.bpm, { ns: 'toolbar' })
      }}</FieldLabel>
      <InputBpm
        id="properties-embedded-tempo-bpm"
        :disabled="bpm === null"
        :model-value="bpm ?? DEFAULT_BPM"
        @update:model-value="update({ bpm: $event })"
      />
    </Field>
  </PaneSection>
</template>

<script setup lang="ts">
import { computed } from 'vue';

import { createTempoElementFromSign } from '@/ckeditor-plugins/musicsign/musicsigndata';
import InputBpm from '@/components/InputBpm.vue';
import PaneSection from '@/components/pane/PaneSection.vue';
import MartyriaFields from '@/components/properties/MartyriaFields.vue';
import TempoSignSelect from '@/components/properties/TempoSignSelect.vue';
import { Field, FieldLabel } from '@/components/ui/field';
import { useDefaultBpm } from '@/composables/useDefaultBpm';
import { useSelectedMusicSign } from '@/composables/useSelectedMusicSign';
import type { RichTextBoxElement } from '@/models/Element';
import type { TempoSign } from '@/models/Neumes';
import type { PageSetup } from '@/models/PageSetup';

/** The properties of the martyria or tempo selected in a rich text box. */
const props = defineProps<{
  element: RichTextBoxElement;
  pageSetup: PageSetup;
}>();

const emit = defineEmits<{
  'update:select-open': [isOpen: boolean];
}>();

// Shown, disabled, for a martyria without a tempo.
const DEFAULT_BPM = 120;

const getDefaultBpm = useDefaultBpm();
const { selected, martyria, tempo, update } = useSelectedMusicSign(
  () => props.element,
);

const bpm = computed(() => {
  if (tempo.value !== null) {
    return createTempoElementFromSign(tempo.value).bpm;
  }
  const { tempoLeft, tempo: above, tempoRight, bpm } = martyria.value!;
  return (tempoLeft ?? above ?? tempoRight) === null ? null : bpm;
});

function setTempoSign(neume: TempoSign) {
  update({ neume, bpm: getDefaultBpm(neume) });
}
</script>
