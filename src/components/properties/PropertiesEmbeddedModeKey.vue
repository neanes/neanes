<template>
  <PaneSection
    value="embedded-initial-martyria"
    :title="$t(($) => $.menu.insert.initialMartyria, { ns: 'menu' })"
  >
    <Button
      type="button"
      class="w-full"
      variant="outline"
      @click="emit('open-selector')"
    >
      {{
        $t(($) => $.toolbar.initialMartyria.changeInitialMartyria, {
          ns: 'toolbar',
        })
      }}
    </Button>
    <Button
      type="button"
      class="w-full"
      variant="outline"
      @click="emit('open-text-dialog')"
    >
      {{ $t(($) => $.toolbar.initialMartyria.editText, { ns: 'toolbar' }) }}
    </Button>

    <InitialMartyriaStyleFields
      :element="element"
      :paragraph-styles="paragraphStyles"
      :initial-martyria-styles="initialMartyriaStyles"
      :default-initial-martyria-style-id="defaultInitialMartyriaStyleId"
      id-prefix="properties-embedded-mode-key"
      embedded
      @update="update"
      @open-style-dialog="emit('open-style-dialog')"
      @update:style-selector-open="emit('update:style-selector-open', $event)"
      @update:color-picker-open="emit('update:color-picker-open', $event)"
    />

    <Field orientation="horizontal">
      <FieldLabel for="properties-embedded-mode-key-bpm">{{
        $t(($) => $.toolbar.common.bpm, { ns: 'toolbar' })
      }}</FieldLabel>
      <InputBpm
        id="properties-embedded-mode-key-bpm"
        :model-value="element.bpm"
        @update:model-value="update({ bpm: $event })"
      />
    </Field>

    <Field>
      <FieldLabel for="properties-embedded-mode-key-tempo">{{
        $t(($) => $.toolbar.common.tempoSign, { ns: 'toolbar' })
      }}</FieldLabel>
      <TempoSignSelect
        id="properties-embedded-mode-key-tempo"
        nullable
        :model-value="element.tempo"
        @update:model-value="update({ tempo: $event })"
        @update:open="emit('update:tempo-selector-open', $event)"
      />
    </Field>

    <Field orientation="horizontal">
      <Switch
        id="properties-embedded-mode-key-ignore-attractions"
        :model-value="element.ignoreAttractions"
        @update:model-value="update({ ignoreAttractions: $event === true })"
      />
      <FieldLabel for="properties-embedded-mode-key-ignore-attractions">{{
        $t(($) => $.toolbar.common.ignoreAttractions, { ns: 'toolbar' })
      }}</FieldLabel>
    </Field>

    <Field
      v-if="element.mode === 3 || element.mode === 7"
      orientation="horizontal"
    >
      <Switch
        id="properties-embedded-mode-key-permanent-enharmonic-zo"
        :model-value="element.permanentEnharmonicZo"
        @update:model-value="update({ permanentEnharmonicZo: $event === true })"
      />
      <FieldLabel for="properties-embedded-mode-key-permanent-enharmonic-zo">{{
        $t(($) => $.toolbar.initialMartyria.permanentEnharmonicZo, {
          ns: 'toolbar',
        })
      }}</FieldLabel>
    </Field>
  </PaneSection>
</template>

<script setup lang="ts">
import type { PropType } from 'vue';

import InputBpm from '@/components/InputBpm.vue';
import PaneSection from '@/components/pane/PaneSection.vue';
import InitialMartyriaStyleFields from '@/components/properties/InitialMartyriaStyleFields.vue';
import TempoSignSelect from '@/components/properties/TempoSignSelect.vue';
import { Button } from '@/components/ui/button';
import { Field, FieldLabel } from '@/components/ui/field';
import { Switch } from '@/components/ui/switch';
import type { ModeKeyElement } from '@/models/Element';
import type { InitialMartyriaStyle } from '@/models/InitialMartyriaStyle';
import type { PageSetup } from '@/models/PageSetup';
import type { ParagraphStyle } from '@/models/ParagraphStyle';

defineProps({
  element: {
    type: Object as PropType<ModeKeyElement>,
    required: true,
  },
  pageSetup: {
    type: Object as PropType<PageSetup>,
    required: true,
  },
  paragraphStyles: {
    type: Array as PropType<ParagraphStyle[]>,
    required: true,
  },
  initialMartyriaStyles: {
    type: Array as PropType<InitialMartyriaStyle[]>,
    required: true,
  },
  /** The score's default style, which a mode key without a style follows. */
  defaultInitialMartyriaStyleId: {
    type: String,
    required: true,
  },
});

const emit = defineEmits<{
  update: [values: Partial<ModeKeyElement>];
  'open-selector': [];
  'open-text-dialog': [];
  'open-style-dialog': [];
  'update:style-selector-open': [value: boolean];
  'update:color-picker-open': [value: boolean];
  'update:tempo-selector-open': [value: boolean];
}>();

function update(values: Partial<ModeKeyElement>) {
  emit('update', values);
}
</script>
