<template>
  <ButtonWithMenu
    v-if="typesOffered"
    :options="barTypeMenuOptions"
    :tooltip="typeTooltip"
    @select="$emit('select-bar-type', $event as MeasureBar)"
  />
  <template v-else>
    <AppTooltip :tooltip="barTooltip">
      <ToolbarButton
        variant="secondary"
        class="chrome-button"
        @click="$emit('toggle-bar', BarRole.MeasureEdge)"
      >
        <NeumeIcon name="barline-single" />
      </ToolbarButton>
    </AppTooltip>
    <AppTooltip :tooltip="subdivisionTooltip">
      <ToolbarButton
        variant="secondary"
        class="chrome-button"
        @click="$emit('toggle-bar', BarRole.Subdivision)"
      >
        <NeumeIcon name="barline-theseos" />
      </ToolbarButton>
    </AppTooltip>
  </template>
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
import type { BarStylePreset } from '@/models/Bar';
import { BarRole, barTypesAreChosen } from '@/models/Bar';
import { MeasureBar } from '@/models/Neumes';
import type { NeumeKeyboard } from '@/services/NeumeKeyboard';

const props = defineProps<{
  barStylePreset: BarStylePreset;
  neumeKeyboard: NeumeKeyboard;
}>();

defineEmits<{
  'toggle-bar': [role: BarRole];
  'select-bar-type': [glyph: MeasureBar];
}>();

const typesOffered = computed(() => barTypesAreChosen(props.barStylePreset));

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

const typeTooltip = computed((): AppTooltipValue => ({
  label: t(($) => $.toolbar.common.measureBar, { ns: 'toolbar' }),
  shortcut: props.neumeKeyboard.generateTooltipKeys(
    props.neumeKeyboard.findMappingForNeume(MeasureBar.MeasureBarRight)!,
  ),
}));

const subdivisionTooltip = computed((): AppTooltipValue => ({
  label: t(($) => $.toolbar.common.subdivision, { ns: 'toolbar' }),
  shortcut: [modifier.value, 'Shift', 'B'],
}));
</script>
