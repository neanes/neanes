<template>
  <div class="workspace-page-measurement" inert aria-hidden="true">
    <SettledScorePages
      :workspace="workspace"
      :fonts="fonts"
      :editor-language="editorLanguage"
      :overlays="overlays"
      @ready="ready"
      @failed="failed"
      @progress="restartTimeout"
    />
  </div>
</template>
<script setup lang="ts">
import { onBeforeUnmount, onErrorCaptured } from 'vue';

import SettledScorePages from '@/components/SettledScorePages.vue';
import { EditorPreferences } from '@/models/EditorPreferences';
import { ElementType } from '@/models/Element';
import type { Page } from '@/models/Page';
import type { Workspace } from '@/models/Workspace';
import {
  decodeImages,
  getImageSources,
  getPageElements,
} from '@/services/rendering/imageLoading';

// The supplied workspace is a detached copy, never an editor tab or private draft.
const props = defineProps<{
  workspace: Workspace;
  fonts: string[];
  editorLanguage: string;
}>();
const emit = defineEmits<{ ready: [pages: Page[]]; failed: [error: Error] }>();
const overlays = new EditorPreferences();
let finished = false;
// Stops image decoding once the measurement fails or is disposed.
const decoding = new AbortController();
let timer: ReturnType<typeof setTimeout> | undefined;
// The timeout detects stalled measurement, so progress restarts it.
function restartTimeout() {
  if (!finished) {
    clearTimeout(timer);
    timer = setTimeout(
      () => failed(new Error('Layout measurement timed out.')),
      45_000,
    );
  }
}
restartTimeout();
function failed(error: Error) {
  if (!finished) {
    finished = true;
    clearTimeout(timer);
    decoding.abort(error);
    emit('failed', error);
  }
}
// Settlement renders no pages, so decode the images they print to report a
// score that would fail to render. Every main-staff element is printed, so
// its images decode alongside settlement. Headers, footers and footnote
// bodies depend on the settled pages.
// Staff elements print without tokens, except plain text boxes, which take
// each page's; those are checked with the pages.
const staffSources = getImageSources(
  props.workspace.score.staff.elements
    .filter((element) => element.elementType !== ElementType.TextBox)
    .map((element) => [element, undefined]),
);
// Each decoded image is progress, so slow images do not time out.
const decodeOptions = {
  signal: decoding.signal,
  onDecoded: restartTimeout,
};
const staffImages = decodeImages(staffSources, decodeOptions);
// A broken staff image fails without waiting for settlement.
staffImages.catch((error: unknown) =>
  failed(error instanceof Error ? error : new Error(String(error))),
);
async function ready(pages: Page[]) {
  try {
    await staffImages;
    const pageSources = getImageSources(
      getPageElements(props.workspace, pages),
    );
    restartTimeout();
    await decodeImages(
      [...pageSources].filter((source) => !staffSources.has(source)),
      decodeOptions,
    );
  } catch (error) {
    failed(error instanceof Error ? error : new Error(String(error)));
    return;
  }
  if (!finished) {
    finished = true;
    clearTimeout(timer);
    emit('ready', pages);
  }
}
onErrorCaptured((error) => {
  failed(error);
  return false;
});
onBeforeUnmount(() => {
  clearTimeout(timer);
  if (!finished) {
    failed(new Error('Layout measurement was disposed.'));
  }
});
</script>
<style scoped>
.workspace-page-measurement {
  position: absolute;
  left: -99999999px;
  top: 0;
  visibility: hidden;
}
</style>
