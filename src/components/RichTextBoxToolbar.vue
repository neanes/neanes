<template>
  <div
    ref="toolbarRoot"
    class="flex flex-col chrome-toolbar-surface"
    :style="{ minHeight: reservedHeight }"
  >
    <!-- Keeps the focus in the text, so that undo and typing stay there. -->
    <div v-if="martyria !== null" @mousedown.prevent>
      <ToolbarMartyria
        embedded
        :element="martyria"
        :page-setup="pageSetup"
        :neume-keyboard="neumeKeyboard"
        :inner-neume="innerNeume"
        :layout-revision="0"
        @update:inner-neume="innerNeume = $event"
        @update:fthora="
          update(getMartyriaFthoraToggle(martyria, $event, innerNeume))
        "
        @update:tempo-left="setTempo('tempoLeft', $event)"
        @update:tempo="setTempo('tempo', $event)"
        @update:tempo-right="setTempo('tempoRight', $event)"
        @update:quantitative-neume="setQuantitativeNeume"
      />
    </div>
    <RichTextToolbar
      v-else
      :element="element"
      :page-setup="pageSetup"
      :fonts="fonts"
      :paragraph-styles="paragraphStyles"
      :fallback-paragraph-style="fallbackParagraphStyle"
      :music-signs="musicSigns"
      @open-mode-key-dialog="
        (editor, fontSize) => emit('open-mode-key-dialog', editor, fontSize)
      "
    />
  </div>
</template>

<script setup lang="ts">
import type { Editor } from 'ckeditor5';
import { ref, useTemplateRef, watch } from 'vue';

import RichTextToolbar from '@/components/RichTextToolbar.vue';
import ToolbarMartyria from '@/components/ToolbarMartyria.vue';
import { useDefaultBpm } from '@/composables/useDefaultBpm';
import { attachFocusZone } from '@/composables/useRichTextSelectionGuard';
import { useSelectedMusicSign } from '@/composables/useSelectedMusicSign';
import type { RichTextBoxElement } from '@/models/Element';
import type { QuantitativeNeume, TempoSign } from '@/models/Neumes';
import { NeumeSelection } from '@/models/Neumes';
import type { PageSetup } from '@/models/PageSetup';
import type {
  ParagraphStyle,
  ResolvedParagraphStyle,
} from '@/models/ParagraphStyle';
import {
  getMartyriaFthoraToggle,
  getMartyriaQuantitativeNeumeToggle,
  getMartyriaTempoToggle,
  type MartyriaTempoPosition,
} from '@/services/elementEditing';
import type { NeumeKeyboard } from '@/services/NeumeKeyboard';

/**
 * The toolbar of a rich text box: the text one, or the score's martyria one
 * while a martyria in the text is selected.
 */
const props = defineProps<{
  element: RichTextBoxElement;
  pageSetup: PageSetup;
  fonts: string[];
  paragraphStyles: ParagraphStyle[];
  fallbackParagraphStyle: ResolvedParagraphStyle;
  neumeKeyboard: NeumeKeyboard;
  /** Whether the box has a place in the music, where signs can act. */
  musicSigns: boolean;
}>();

const emit = defineEmits<{
  'open-mode-key-dialog': [editor: Editor, fontSize: number];
}>();

const toolbarRoot = useTemplateRef<HTMLElement>('toolbarRoot');
attachFocusZone(() => props.element, toolbarRoot);

const getDefaultBpm = useDefaultBpm();
const { editor, selected, martyria, update } = useSelectedMusicSign(
  () => props.element,
);

const innerNeume = ref(NeumeSelection.Primary);
watch([editor, () => selected.value?.path], () => {
  innerNeume.value = NeumeSelection.Primary;
});

// The text toolbar is the taller one. Holding on to its height keeps the score
// from jumping when a martyria is selected.
const reservedHeight = ref<string>();
watch(
  () => martyria.value !== null,
  (isSelected) => {
    reservedHeight.value = isSelected
      ? `${toolbarRoot.value!.offsetHeight}px`
      : undefined;
  },
  { flush: 'pre' },
);

function setTempo(position: MartyriaTempoPosition, tempo: TempoSign) {
  update(
    getMartyriaTempoToggle(martyria.value!, position, tempo, getDefaultBpm),
  );
}

function setQuantitativeNeume(neume: QuantitativeNeume) {
  const change = getMartyriaQuantitativeNeumeToggle(martyria.value!, neume);
  if (change.quantitativeNeume == null) {
    innerNeume.value = NeumeSelection.Primary;
  }
  update(change);
}
</script>
