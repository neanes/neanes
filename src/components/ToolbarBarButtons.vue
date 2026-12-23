<template>
  <!-- One above the other at the end of the main toolbar, Bar on the first row
       whether or not Subdivision is there. -->
  <Toolbar
    orientation="vertical"
    class="flex h-auto w-auto flex-col gap-y-[3px] self-start border-0 p-0"
    loop
  >
    <div v-for="button in buttons" :key="button.role" class="flex">
      <AppTooltip
        :tooltip="{ label: button.label, shortcut: button.shortcutAfter }"
      >
        <ToolbarButton
          variant="secondary"
          class="chrome-button"
          :class="{ 'rounded-r-none!': button.hasPositions }"
          @click="$emit('toggle-after', button.role)"
        >
          <NeumeIcon :name="button.icon" />
        </ToolbarButton>
      </AppTooltip>
      <DropdownMenu v-if="button.hasPositions">
        <DropdownMenuTrigger as-child>
          <ToolbarButton
            variant="secondary"
            class="chrome-button w-3.5! rounded-l-none! border-l-0!"
            :aria-label="button.menuLabel"
          >
            <PhCaretDown class="size-2.5" />
          </ToolbarButton>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" class="w-auto">
          <DropdownMenuItem @select="$emit('toggle-after', button.role)">
            {{ $t(($) => $.toolbar.common.after, { ns: 'toolbar' }) }}
            <KbdGroup class="ml-auto pl-4">
              <Kbd v-for="key in button.shortcutAfter" :key="key">{{
                key
              }}</Kbd>
            </KbdGroup>
          </DropdownMenuItem>
          <DropdownMenuItem @select="$emit('toggle-before', button.role)">
            {{ $t(($) => $.toolbar.common.before, { ns: 'toolbar' }) }}
            <KbdGroup class="ml-auto pl-4">
              <Kbd v-for="key in button.shortcutBefore" :key="key">{{
                key
              }}</Kbd>
            </KbdGroup>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  </Toolbar>
</template>

<script setup lang="ts">
import { PhCaretDown } from '@phosphor-icons/vue';
import { useTranslation } from 'i18next-vue';
import { computed } from 'vue';

import AppTooltip from '@/components/AppTooltip.vue';
import NeumeIcon from '@/components/NeumeIcon.vue';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Kbd, KbdGroup } from '@/components/ui/kbd';
import { Toolbar, ToolbarButton } from '@/components/ui/toolbar';
import { useEditorServices } from '@/composables/useEditorServices';
import { BarRole } from '@/models/Bar';

const props = defineProps<{
  // Bar marks the selected neumes as a measure, so it has no position.
  marksMeasures: boolean;
  canInsertSubdivision: boolean;
}>();

defineEmits<{
  'toggle-after': [role: BarRole];
  'toggle-before': [role: BarRole];
}>();

const { t } = useTranslation();
const { platformService } = useEditorServices();

const buttons = computed(() => {
  const modifier = platformService.isMac ? 'Cmd' : 'Ctrl';
  const buttons = [
    {
      role: BarRole.MeasureEdge,
      icon: 'barline-single' as const,
      hasPositions: !props.marksMeasures,
      label: props.marksMeasures
        ? t(($) => $.toolbar.common.markMeasure, { ns: 'toolbar' })
        : t(($) => $.toolbar.common.measureBar, { ns: 'toolbar' }),
      menuLabel: t(($) => $.toolbar.common.barPosition, { ns: 'toolbar' }),
      shortcutAfter: [modifier, 'B'],
      shortcutBefore: [modifier, 'Alt', 'B'],
    },
    {
      role: BarRole.Subdivision,
      icon: 'barline-theseos' as const,
      hasPositions: true,
      label: t(($) => $.toolbar.common.subdivision, { ns: 'toolbar' }),
      menuLabel: t(($) => $.toolbar.common.subdivisionPosition, {
        ns: 'toolbar',
      }),
      shortcutAfter: [modifier, 'Shift', 'B'],
      shortcutBefore: [modifier, 'Alt', 'Shift', 'B'],
    },
  ];
  // Only styles that allow subdivisions have the Subdivision button.
  return props.canInsertSubdivision
    ? buttons
    : buttons.filter(({ role }) => role !== BarRole.Subdivision);
});
</script>
