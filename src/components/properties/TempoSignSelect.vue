<template>
  <Select
    :model-value="modelValue ?? NO_TEMPO_VALUE"
    @update:model-value="onChanged"
    @update:open="emit('update:open', $event)"
  >
    <SelectTrigger :id="id" class="w-full" @mousedown.prevent>
      <SelectValue>
        <span class="flex items-center gap-2">
          <NeumeIcon
            v-if="selectedOption != null"
            :name="selectedOption.icon"
            size="1.25rem"
          />
          <span>{{ selectedLabel }}</span>
        </span>
      </SelectValue>
    </SelectTrigger>
    <RichTextSelectContent @close-auto-focus.prevent>
      <SelectItem v-if="nullable" :value="NO_TEMPO_VALUE">
        {{ $t(($) => $.toolbar.common.none, { ns: 'toolbar' }) }}
      </SelectItem>
      <SelectItem
        v-for="option in tempoMenuOptions"
        :key="option.neume"
        :value="option.neume"
        :text-value="
          $t(getTempoSignLabelSelector(option.neume), { ns: 'model' })
        "
      >
        <NeumeIcon :name="option.icon" size="1.25rem" />
        <span>
          {{ $t(getTempoSignLabelSelector(option.neume), { ns: 'model' }) }}
        </span>
      </SelectItem>
    </RichTextSelectContent>
  </Select>
</template>

<script setup lang="ts">
import { useTranslation } from 'i18next-vue';
import type { AcceptableValue } from 'reka-ui';
import { computed } from 'vue';

import NeumeIcon from '@/components/NeumeIcon.vue';
import RichTextSelectContent from '@/components/RichTextSelectContent.vue';
import { tempoMenuOptions } from '@/components/tempoMenuOptions';
import {
  Select,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { getTempoSignLabelSelector } from '@/models/NeumeI18nMappings';
import type { TempoSign } from '@/models/Neumes';

/** Chooses the tempo sign of an object in rich text. */
const props = defineProps<{
  id: string;
  modelValue: TempoSign | null;
  nullable?: boolean;
}>();

const emit = defineEmits<{
  'update:model-value': [value: TempoSign | null];
  'update:open': [isOpen: boolean];
}>();

const NO_TEMPO_VALUE = '__none__';
const { t } = useTranslation();

const selectedOption = computed(() =>
  tempoMenuOptions.find(({ neume }) => neume === props.modelValue),
);
const selectedLabel = computed(() =>
  selectedOption.value === undefined
    ? t(($) => $.toolbar.common.none, { ns: 'toolbar' })
    : t(getTempoSignLabelSelector(selectedOption.value.neume), {
        ns: 'model',
      }),
);

function onChanged(value: AcceptableValue) {
  emit(
    'update:model-value',
    value === NO_TEMPO_VALUE ? null : (value as TempoSign),
  );
}
</script>
