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

  <PaneSection
    v-if="selected !== null"
    value="style"
    :title="$t(($) => $.dialog.pageSetup.style, { ns: 'dialog' })"
  >
    <Field orientation="horizontal">
      <FieldLabel for="properties-embedded-music-sign-size">{{
        $t(($) => $.toolbar.initialMartyria.size, { ns: 'toolbar' })
      }}</FieldLabel>
      <div class="flex items-center gap-1">
        <InputFontSize
          id="properties-embedded-music-sign-size"
          :disabled="matchesText"
          :nullable="matchesText"
          :model-value="size"
          @update:model-value="update({ size: $event })"
        />
        <ParagraphStyleClearButton
          :disabled="matchesText || selected.sign.size === undefined"
          @clear="update({ size: null })"
        />
      </div>
    </Field>
    <Field orientation="horizontal">
      <Switch
        id="properties-embedded-music-sign-match-text-size"
        :model-value="matchesText"
        @update:model-value="update({ size: $event ? 'text' : null })"
      />
      <FieldLabel for="properties-embedded-music-sign-match-text-size">{{
        $t(($) => $.toolbar.common.matchTextSize, { ns: 'toolbar' })
      }}</FieldLabel>
    </Field>
  </PaneSection>
</template>

<script setup lang="ts">
import { computed } from 'vue';

import { createTempoElementFromSign } from '@/ckeditor-plugins/musicsign/musicsigndata';
import InputBpm from '@/components/InputBpm.vue';
import InputFontSize from '@/components/InputFontSize.vue';
import PaneSection from '@/components/pane/PaneSection.vue';
import MartyriaFields from '@/components/properties/MartyriaFields.vue';
import ParagraphStyleClearButton from '@/components/properties/ParagraphStyleClearButton.vue';
import TempoSignSelect from '@/components/properties/TempoSignSelect.vue';
import { Field, FieldLabel } from '@/components/ui/field';
import { Switch } from '@/components/ui/switch';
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

const matchesText = computed(() => selected.value?.sign.size === 'text');
// Empty while the text sets it.
const size = computed(() => {
  const { size = props.pageSetup.neumeDefaultFontSize } =
    selected.value?.sign ?? {};
  return size === 'text' ? null : size;
});

function setTempoSign(neume: TempoSign) {
  update({ neume, bpm: getDefaultBpm(neume) });
}
</script>
