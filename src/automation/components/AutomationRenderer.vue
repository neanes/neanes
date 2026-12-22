<template>
  <WorkspaceTextBoxMeasurement
    v-if="measurement"
    :key="measurement.id"
    :workspace="measurement.workspace"
    :template-pages="measurement.templatePages"
    :fonts="fonts"
    :editor-language="language"
    @complete="textBoxes.complete"
    @failed="textBoxes.fail"
  />
  <WorkspacePageMeasurement
    v-if="pageMeasurement"
    :workspace="pageMeasurement.workspace"
    :fonts="fonts"
    :editor-language="language"
    @ready="pages.complete"
    @failed="pages.fail"
  />
</template>
<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, shallowRef, watch } from 'vue';

import WorkspacePageMeasurement from '@/automation/components/WorkspacePageMeasurement.vue';
import WorkspaceTextBoxMeasurement from '@/automation/components/WorkspaceTextBoxMeasurement.vue';
import { PrivateDocumentStore } from '@/automation/documents/privateDocumentStore';
import { useEditorAutomation } from '@/automation/renderer/useEditorAutomation';
import { useWorkspaceMeasurements } from '@/automation/renderer/useWorkspaceMeasurements';
import { WorkerSettlement } from '@/automation/renderer/workerSettlement';
import { EditorPreferences } from '@/models/EditorPreferences';
import { Score } from '@/models/Score';
import type { Workspace } from '@/models/Workspace';
import { fontCatalog } from '@/services/FontCatalog';
import { LyricService } from '@/services/LyricService';
import {
  getBundledFontLoadDescriptors,
  loadFontFamilies,
  loadScoreFonts,
} from '@/services/rendering/fontReadiness';
import { settleWorkspace } from '@/services/rendering/settleWorkspace';
import { SaveService } from '@/services/SaveService';
import { TextMeasurementService } from '@/services/TextMeasurementService';

const language = 'en';
const fonts = shallowRef<string[]>([]);
const overlays = new EditorPreferences();
const lyrics = new LyricService();
const settlements = new WorkerSettlement();
// Language and measurement CSS are fixed for this worker's lifetime. Font
// availability can change even without content edits (including a late load).
const invalidateSettlement = () => {
  TextMeasurementService.clearInkBounds();
  settlements.invalidate();
};
watch(fonts, invalidateSettlement, { flush: 'sync' });
document.fonts.addEventListener('loading', invalidateSettlement);
document.fonts.addEventListener('loadingdone', invalidateSettlement);
document.fonts.addEventListener('loadingerror', invalidateSettlement);
onBeforeUnmount(() => {
  document.fonts.removeEventListener('loading', invalidateSettlement);
  document.fonts.removeEventListener('loadingdone', invalidateSettlement);
  document.fonts.removeEventListener('loadingerror', invalidateSettlement);
  settlements.invalidate();
});
const { textBoxes, pages } = useWorkspaceMeasurements();
const measurement = textBoxes.pending;
const pageMeasurement = pages.pending;
function prepare(workspace: Workspace) {
  for (const staff of workspace.score.staves) {
    if (!staff.lyrics.locked) {
      staff.lyrics.text = lyrics.extractLyrics(
        staff.elements,
        workspace.score.pageSetup.disableGreekMelismata,
      );
    }
  }
}
async function settle(workspace: Workspace) {
  if (document.fonts.status === 'loaded' && settlements.has(workspace)) {
    return;
  }
  const complete = settlements.begin(workspace);
  await loadScoreFonts(SaveService.SaveScoreToJson(workspace.score));
  await document.fonts.ready;
  await settleWorkspace(workspace, async (templatePages) => {
    await nextTick();
    return textBoxes.start(workspace, templatePages);
  });
  complete();
}
const hooks = {
  createScore: () => new Score(),
  prepare,
  dispose(workspace: Workspace) {
    settlements.dispose(workspace);
    textBoxes.cancel(workspace);
    pages.cancel(workspace);
  },
  settle,
};
// One private store lives until the worker shuts down or access is revoked.
const privateStore = new PrivateDocumentStore({
  ...hooks,
  fonts: () => fonts.value,
  ensureFonts: loadFontFamilies,
});
const automation = useEditorAutomation({
  enabled: true,
  documents: privateStore.documents,
  privateStore,
  busyState: () => null,
  hooks,
  snapshot: (workspace) => ({
    score: SaveService.SaveScoreToJson(workspace.score),
    filePath: workspace.filePath,
    fileName: workspace.tempFileName,
    title: workspace.score.documentProperties.title,
    editorLanguage: language,
    systemFonts: fontCatalog.snapshotSystemFonts(),
    overlays,
  }),
  renderPages: pages.start,
});
onMounted(async () => {
  await fontCatalog.init();
  fonts.value = [
    ...fontCatalog.bundledFamilies(),
    ...fontCatalog.systemFamilies(),
  ];
  await Promise.all(
    getBundledFontLoadDescriptors().map((d) => document.fonts.load(d)),
  );
  await document.fonts.ready;
  automation.ready();
});
</script>
