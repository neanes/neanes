<template>
  <ButtonWithMenu
    v-if="typesOffered"
    :options="barTypeMenuOptions"
    :tooltip="typeTooltip"
    @select="$emit('select-bar-type', $event as MeasureBar)"
  />
  <AppTooltip v-if="!typesOffered" :tooltip="barTooltip">
    <ToolbarButton
      variant="secondary"
      class="chrome-button"
      @click="$emit('toggle-bar', BarRole.MeasureEdge)"
    >
      <NeumeIcon name="barline-single" />
    </ToolbarButton>
  </AppTooltip>
  <AppTooltip v-if="!typesOffered" :tooltip="subdivisionTooltip">
    <ToolbarButton
      variant="secondary"
      class="chrome-button"
      @click="$emit('toggle-bar', BarRole.Subdivision)"
    >
      <NeumeIcon name="barline-theseos" />
    </ToolbarButton>
  </AppTooltip>
</template>

<script setup lang="ts">
import { useTranslation } from 'i18next-vue';
import { computed } from 'vue';

import type { AppTooltipValue } from '@/components/AppTooltip.types';
import AppTooltip from '@/components/AppTooltip.vue';
import type { ButtonWithMenuOption } from '@/components/ButtonWithMenu.types';
import ButtonWithMenu from '@/components/ButtonWithMenu.vue';
import NeumeIcon from '@/components/NeumeIcon.vue';
import { ToolbarButton } from '@/components/ui/toolbar';
import { useEditorServices } from '@/composables/useEditorServices';
import { BarRole, BarStylePreset } from '@/models/Bar';
import { MeasureBar } from '@/models/Neumes';

const props = defineProps<{
  barStylePreset: BarStylePreset;
  typeTooltip: AppTooltipValue;
}>();

defineEmits<{
  'toggle-bar': [role: BarRole];
  'select-bar-type': [glyph: MeasureBar];
}>();

// The bar type can be chosen only in Bars Only; elsewhere the style decides.
const typesOffered = computed(
  () => props.barStylePreset === BarStylePreset.None,
);

const barTypeMenuOptions: ButtonWithMenuOption[] = [
  { neume: MeasureBar.MeasureBarShortTheseos, icon: 'barline-short-theseos' },
  { neume: MeasureBar.MeasureBarShortDouble, icon: 'barline-short-double' },
  { neume: MeasureBar.MeasureBarTop, icon: 'barline-short-single' },
  { neume: MeasureBar.MeasureBarTheseos, icon: 'barline-theseos' },
  { neume: MeasureBar.MeasureBarDouble, icon: 'barline-double' },
  { neume: MeasureBar.MeasureBarRight, icon: 'barline-single' },
];

const { t } = useTranslation();
const { platformService } = useEditorServices();

const modifier = computed(() => (platformService.isMac ? 'Cmd' : 'Ctrl'));

const barTooltip = computed((): AppTooltipValue => ({
  label: t(($) => $.toolbar.common.measureBar, { ns: 'toolbar' }),
  shortcut: [modifier.value, 'B'],
}));

const subdivisionTooltip = computed((): AppTooltipValue => ({
  label: t(($) => $.toolbar.common.subdivision, { ns: 'toolbar' }),
  shortcut: [modifier.value, 'Shift', 'B'],
}));
</script>
