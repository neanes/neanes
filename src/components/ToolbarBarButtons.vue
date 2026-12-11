<template>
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

<script setup lang="ts">
import { useTranslation } from 'i18next-vue';
import { computed } from 'vue';

import type { AppTooltipValue } from '@/components/AppTooltip.types';
import AppTooltip from '@/components/AppTooltip.vue';
import NeumeIcon from '@/components/NeumeIcon.vue';
import { ToolbarButton } from '@/components/ui/toolbar';
import { useEditorServices } from '@/composables/useEditorServices';
import { BarRole } from '@/models/Bar';

defineEmits<{ 'toggle-bar': [role: BarRole] }>();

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
