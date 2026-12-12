<template>
  <Toolbar
    class="bar-types grid h-auto w-auto auto-rows-max grid-cols-3 gap-x-0 gap-y-[3px] p-0"
    loop
  >
    <AppTooltip
      v-for="type in barTypes"
      :key="type.glyph"
      :tooltip="getTooltip(type.glyph)"
    >
      <ToolbarButton
        variant="secondary"
        class="chrome-button"
        :aria-pressed="type.glyph === selectedType"
        @click="$emit('select', type.glyph)"
      >
        <NeumeIcon :name="type.icon" />
      </ToolbarButton>
    </AppTooltip>
  </Toolbar>
</template>

<script setup lang="ts">
import { useTranslation } from 'i18next-vue';

import type { AppTooltipValue } from '@/components/AppTooltip.types';
import AppTooltip from '@/components/AppTooltip.vue';
import NeumeIcon from '@/components/NeumeIcon.vue';
import { Toolbar, ToolbarButton } from '@/components/ui/toolbar';
import { getMeasureBarLabelSelector } from '@/models/NeumeI18nMappings';
import { MeasureBar } from '@/models/Neumes';
import type { NeumeKeyboard } from '@/services/NeumeKeyboard';

const props = defineProps<{
  neumeKeyboard: NeumeKeyboard;
  /** The type of the selected bar. */
  selectedType: MeasureBar | null;
}>();

defineEmits<{ select: [glyph: MeasureBar] }>();

// Full height, then half height.
const barTypes = [
  { glyph: MeasureBar.MeasureBarRight, icon: 'barline-single' },
  { glyph: MeasureBar.MeasureBarDouble, icon: 'barline-double' },
  { glyph: MeasureBar.MeasureBarTheseos, icon: 'barline-theseos' },
  { glyph: MeasureBar.MeasureBarTop, icon: 'barline-short-single' },
  { glyph: MeasureBar.MeasureBarShortDouble, icon: 'barline-short-double' },
  { glyph: MeasureBar.MeasureBarShortTheseos, icon: 'barline-short-theseos' },
] as const;

const { t } = useTranslation();

function getTooltip(glyph: MeasureBar): AppTooltipValue {
  return {
    label: t(getMeasureBarLabelSelector(glyph), { ns: 'model' }),
    shortcut: props.neumeKeyboard.generateTooltipKeys(
      props.neumeKeyboard.findMappingForNeume(glyph)!,
    ),
  };
}
</script>
