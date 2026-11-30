<template>
  <WorkspaceTextBoxMeasurement
    v-if="request"
    :key="request.id"
    :workspace="workspace"
    :template-pages="request.templatePages"
    :measurement-boxes="request.measurementBoxes"
    :measurement-variants="request.measurementVariants"
    :fonts="fonts"
    :editor-language="editorLanguage"
    :background="background"
    @complete="measurement.complete"
    @failed="measurement.fail"
    @progress="emit('progress')"
  />
</template>
<script setup lang="ts">
import { onBeforeUnmount, onMounted } from 'vue';

import WorkspaceTextBoxMeasurement from '@/automation/components/WorkspaceTextBoxMeasurement.vue';
import { useTextBoxMeasurement } from '@/automation/renderer/useWorkspaceMeasurements';
import type { ScoreOverlaySettings } from '@/models/EditorPreferences';
import type { Page } from '@/models/Page';
import type { Workspace } from '@/models/Workspace';
import {
  getBundledFontLoadDescriptors,
  getScoreFontLoadDescriptors,
} from '@/services/rendering/fontReadiness';
import { settleWorkspace } from '@/services/rendering/settleWorkspace';
import { getResizableTextBoxes } from '@/services/rendering/textBoxMeasurement';
import { TextBoxMeasurementCache } from '@/services/rendering/textBoxMeasurementCache';
import { assertVisualExportFits } from '@/services/rendering/visualExportValidation';
import { SaveService } from '@/services/SaveService';

// Settles text box heights and pagination without rendering the pages.
// Rich text is measured one box at a time in a reused editor set, so memory
// does not grow with the number of boxes.
const props = defineProps<{
  workspace: Workspace;
  fonts: string[];
  editorLanguage: string;
  overlays: ScoreOverlaySettings;
  // Measure in a hidden renderer with no UI to keep responsive.
  background?: boolean;
}>();
const emit = defineEmits<{
  ready: [pages: Page[]];
  failed: [error: Error];
  // Measurement is still advancing; used to restart stall deadlines.
  progress: [];
}>();
let stopped = false;
onBeforeUnmount(() => {
  stopped = true;
});
// Rejects a pending measurement on unmount.
const measurement = useTextBoxMeasurement();
const request = measurement.pending;
function failed(error: Error) {
  if (!stopped) {
    stopped = true;
    emit('failed', error);
  }
}
onMounted(async () => {
  try {
    const { workspace } = props;
    const { score, contentRevision } = workspace;
    await Promise.all(
      [
        ...getBundledFontLoadDescriptors(),
        ...getScoreFontLoadDescriptors(SaveService.SaveScoreToJson(score)),
      ].map((descriptor) => document.fonts.load(descriptor)),
    );
    await document.fonts.ready;
    if (stopped) {
      return;
    }
    // Later passes measure only boxes whose content or geometry changed.
    const cache = new TextBoxMeasurementCache();
    const originals = new Map(
      getResizableTextBoxes(score).map((box) => [box, box]),
    );
    const { pages } = await settleWorkspace(
      workspace,
      // Measure in page context, as printed: tokens follow each page and
      // rich text overflow matches print.
      (_templatePages, pages) => {
        emit('progress');
        return cache.measure(
          workspace,
          pages,
          originals,
          { fonts: props.fonts, language: props.editorLanguage },
          (boxes, variants) =>
            measurement.start(workspace, pages, boxes, variants),
          () =>
            !stopped &&
            workspace.score === score &&
            workspace.contentRevision === contentRevision,
        );
      },
      { collectDiagnostics: props.overlays.showDeveloperPanels },
    );
    if (!stopped) {
      assertVisualExportFits(pages);
      stopped = true;
      emit('ready', pages);
    }
  } catch (error) {
    failed(error instanceof Error ? error : new Error(String(error)));
  }
});
</script>
