<template>
  <Toolbar class="chrome-toolbar" loop>
    <InitialMartyriaStyleSelect
      trigger-class="w-48"
      :model-value="element.initialMartyriaStyleId"
      :initial-martyria-styles="initialMartyriaStyles"
      :default-style-id="defaultInitialMartyriaStyleId"
      @update:model-value="
        $emit('update', {
          initialMartyriaStyleId: $event,
        } as Partial<ModeKeyElement>)
      "
    />
    <InputFontSize
      id="toolbar-mode-key-font-size"
      :aria-label="$t(($) => $.toolbar.initialMartyria.size, { ns: 'toolbar' })"
      :model-value="primaryAppearance.fontSize"
      @update:model-value="
        $emit('update', { fontSize: $event } as Partial<ModeKeyElement>)
      "
    />
    <ToolbarSeparator />
    <ToggleGroup
      type="single"
      variant="outline"
      :model-value="element.alignment"
      @update:model-value="onAlignmentChanged"
    >
      <AppTooltip
        :tooltip="$t(($) => $.toolbar.common.alignLeft, { ns: 'toolbar' })"
      >
        <ToggleGroupItem
          :value="TextBoxAlignment.Left"
          class="chrome-button"
          :class="{ selected: element.alignment === TextBoxAlignment.Left }"
        >
          <PhTextAlignLeft class="size-4" />
        </ToggleGroupItem>
      </AppTooltip>
      <AppTooltip
        :tooltip="$t(($) => $.toolbar.common.alignCenter, { ns: 'toolbar' })"
      >
        <ToggleGroupItem
          :value="TextBoxAlignment.Center"
          class="chrome-button"
          :class="{ selected: element.alignment === TextBoxAlignment.Center }"
        >
          <PhTextAlignCenter class="size-4" />
        </ToggleGroupItem>
      </AppTooltip>
      <AppTooltip
        :tooltip="$t(($) => $.toolbar.common.alignRight, { ns: 'toolbar' })"
      >
        <ToggleGroupItem
          :value="TextBoxAlignment.Right"
          class="chrome-button"
          :class="{ selected: element.alignment === TextBoxAlignment.Right }"
        >
          <PhTextAlignRight class="size-4" />
        </ToggleGroupItem>
      </AppTooltip>
    </ToggleGroup>
    <ToolbarSeparator />
    <ButtonWithMenu
      :options="tempoMenuOptions"
      :tooltip="$t(($) => $.toolbar.common.tempoSign, { ns: 'toolbar' })"
      @select="$emit('update:tempo', $event)"
    />
    <AppTooltip
      :tooltip="
        $t(($) => $.toolbar.initialMartyria.rightAlignTempo, { ns: 'toolbar' })
      "
    >
      <ToolbarButton
        variant="secondary"
        class="chrome-button"
        :class="{ selected: element.tempoAlignRight }"
        @click="
          $emit('update', {
            tempoAlignRight: !element.tempoAlignRight,
          } as Partial<ModeKeyElement>)
        "
      >
        <PhAlignRight class="size-4" weight="duotone" />
      </ToolbarButton>
    </AppTooltip>
    <ToolbarSeparator />
    <AppTooltip
      :tooltip="
        $t(($) => $.toolbar.initialMartyria.changeInitialMartyria, {
          ns: 'toolbar',
        })
      "
    >
      <ToolbarButton
        variant="secondary"
        class="chrome-button"
        @click="$emit('open-mode-key-dialog')"
      >
        <span
          class="inline-grid size-4 place-items-center font-['Source_Serif'] text-sm leading-none text-destructive"
          aria-hidden="true"
        >
          Ηχ
        </span>
      </ToolbarButton>
    </AppTooltip>
    <AppTooltip
      :tooltip="
        $t(($) => $.toolbar.initialMartyria.editText, { ns: 'toolbar' })
      "
    >
      <ToolbarButton
        variant="secondary"
        class="chrome-button"
        @click="$emit('open-mode-key-text-dialog')"
      >
        <PhTextT class="size-4" />
      </ToolbarButton>
    </AppTooltip>
  </Toolbar>
</template>

<script setup lang="ts">
import {
  PhAlignRight,
  PhTextAlignCenter,
  PhTextAlignLeft,
  PhTextAlignRight,
  PhTextT,
} from '@phosphor-icons/vue';
import type { PropType } from 'vue';

import AppTooltip from '@/components/AppTooltip.vue';
import InitialMartyriaStyleSelect from '@/components/InitialMartyriaStyleSelect.vue';
import InputFontSize from '@/components/InputFontSize.vue';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import {
  Toolbar,
  ToolbarButton,
  ToolbarSeparator,
} from '@/components/ui/toolbar';
import { useResolvedInitialMartyriaStyle } from '@/composables/useResolvedInitialMartyriaStyle';
import type { ModeKeyElement } from '@/models/Element';
import { TextBoxAlignment } from '@/models/Element';
import type { InitialMartyriaStyle } from '@/models/InitialMartyriaStyle';
import { TempoSign } from '@/models/Neumes';
import type { PageSetup } from '@/models/PageSetup';
import type { ParagraphStyle } from '@/models/ParagraphStyle';

import type { ButtonWithMenuOption } from './ButtonWithMenu.types';
import ButtonWithMenu from './ButtonWithMenu.vue';

const tempoMenuOptions: ButtonWithMenuOption[] = [
  {
    neume: TempoSign.VeryQuick,
    icon: 'agogi-poli-gorgi',
  },
  {
    neume: TempoSign.Quicker,
    icon: 'agogi-gorgoteri',
  },
  {
    neume: TempoSign.Quick,
    icon: 'agogi-gorgi',
  },
  {
    neume: TempoSign.Medium,
    icon: 'agogi-mesi',
  },
  {
    neume: TempoSign.Moderate,
    icon: 'agogi-metria',
  },
  {
    neume: TempoSign.Slow,
    icon: 'agogi-argi',
  },
  {
    neume: TempoSign.Slower,
    icon: 'agogi-argoteri',
  },
  {
    neume: TempoSign.VerySlow,
    icon: 'agogi-poli-argi',
  },
];

const props = defineProps({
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

const emit = defineEmits([
  'open-mode-key-dialog',
  'open-mode-key-text-dialog',
  'update',
  'update:tempo',
]);

const { primaryAppearance } = useResolvedInitialMartyriaStyle({
  element: () => props.element,
  paragraphStyles: () => props.paragraphStyles,
  initialMartyriaStyles: () => props.initialMartyriaStyles,
  defaultInitialMartyriaStyleId: () => props.defaultInitialMartyriaStyleId,
});

function onAlignmentChanged(value: unknown) {
  if (isTextBoxAlignment(value)) {
    emit('update', {
      alignment: value,
    } as Partial<ModeKeyElement>);
  }
}

function isTextBoxAlignment(value: unknown): value is TextBoxAlignment {
  return Object.values(TextBoxAlignment).includes(value as TextBoxAlignment);
}
</script>
