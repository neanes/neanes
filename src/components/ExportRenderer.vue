<template>
  <ScorePrintPages
    v-if="printBatch"
    :key="printBatch.offset"
    ref="printPages"
    :workspace="workspace"
    :pages="printBatch.pages"
    :fonts="fonts"
    :editor-language="snapshot.editorLanguage"
    :overlays="snapshot.overlays"
    :page-offset="printBatch.offset"
    :metadata="printBatch.metadata"
    render-only
    @ready="printBatchReady"
    @failed="failed"
  />
  <SettledScorePages
    v-else
    :workspace="workspace"
    :fonts="fonts"
    :editor-language="snapshot.editorLanguage"
    :overlays="snapshot.overlays"
    background
    @ready="complete"
    @failed="failed"
    @progress="reportProgress"
  />
</template>
<script setup lang="ts">
import { getFontEmbedCSS, toPng } from 'html-to-image';
import { throttle } from 'throttle-debounce';
import { provide, shallowRef, useTemplateRef } from 'vue';

import ScorePrintPages from '@/components/ScorePrintPages.vue';
import SettledScorePages from '@/components/SettledScorePages.vue';
import { IpcRendererChannels } from '@/ipc/ipcChannels';
import type { Page } from '@/models/Page';
import { Workspace } from '@/models/Workspace';
import { fontCatalog } from '@/services/FontCatalog';
import {
  collectPdfElementLinkTargets,
  preparePdfElementLinks,
} from '@/services/rendering/pdfElementLinks';
import { getPrintPageMetadata } from '@/services/rendering/printPageMetadata';
import type {
  PdfRenderOptions,
  PngRenderOptions,
  ScoreRenderSnapshot,
} from '@/services/rendering/scoreRenderSnapshot';
import {
  staticRichTextKey,
  StaticRichTextStore,
} from '@/services/rendering/staticRichText';
import { SaveService } from '@/services/SaveService';

const props = defineProps<{
  snapshot: ScoreRenderSnapshot;
  png?: PngRenderOptions;
  pdf?: PdfRenderOptions;
  printRichTextFromEditors?: boolean;
}>();
const workspace = new Workspace();
fontCatalog.restoreSystemFonts(props.snapshot.systemFonts);
workspace.score = SaveService.LoadScoreFromJson(props.snapshot.score);
workspace.filePath = props.snapshot.filePath;
workspace.tempFileName = props.snapshot.fileName;
document.title = props.snapshot.title;
const fonts = [
  ...fontCatalog.bundledFamilies(),
  ...fontCatalog.systemFamilies(),
];
// Measurement captures rich text renderings that printing reuses.
if (!props.printRichTextFromEditors) {
  provide(staticRichTextKey, new StaticRichTextStore());
}
let finished = false;
function failed(error: Error) {
  if (!finished) {
    finished = true;
    window.ipcRenderer.send(IpcRendererChannels.ExportRendererResult, {
      success: false,
      message: error.message,
    });
  }
}
const printPages =
  useTemplateRef<InstanceType<typeof ScorePrintPages>>('printPages');
const pdfLinkTargets = props.pdf
  ? collectPdfElementLinkTargets(props.snapshot.score)
  : [];
// Settlement renders no pages. PDF pages then render in batches, and PNG
// pages all at once.
let settledPages: Page[] = [];
let pageMetadata: ReturnType<typeof getPrintPageMetadata> = [];
const printBatch = shallowRef<{
  offset: number;
  pages: Page[];
  metadata: ReturnType<typeof getPrintPageMetadata>;
}>();

// Main restarts its stall deadline on progress; a few reports suffice.
const reportProgress = throttle(
  1000,
  () => window.ipcRenderer.send(IpcRendererChannels.ExportRendererProgress),
  { noTrailing: true },
);

function showPrintBatch(offset: number) {
  const end = offset + (props.pdf?.batchSize ?? settledPages.length);
  printBatch.value = {
    offset,
    pages: settledPages.slice(offset, end),
    metadata: pageMetadata.slice(offset, end),
  };
}

function printBatchReady() {
  if (props.pdf) {
    void printPdfBatch();
  } else if (props.png) {
    void exportPng();
  } else {
    ready(settledPages.length);
  }
}

async function printPdfBatch() {
  try {
    const batch = printBatch.value!;
    preparePdfElementLinks(
      printPages.value!.getPages(),
      pdfLinkTargets,
      props.pdf!.elementLinkBaseUrl,
    );
    await window.ipcRenderer.invoke(IpcRendererChannels.ExportRendererPdfBatch);
    const nextOffset = batch.offset + batch.pages.length;
    if (nextOffset < settledPages.length) {
      showPrintBatch(nextOffset);
    } else {
      ready(settledPages.length);
    }
  } catch (error) {
    failed(error instanceof Error ? error : new Error(String(error)));
  }
}

function complete(pages: Page[]) {
  settledPages = pages;
  pageMetadata = getPrintPageMetadata(workspace, pages);
  showPrintBatch(0);
}

async function exportPng() {
  const png = props.png!;
  try {
    const selected = printPages
      .value!.getPages()
      .map((page, index) => ({ page, pageNumber: index + 1 }))
      .filter(
        ({ pageNumber }) =>
          png.pageNumbers == null || png.pageNumbers.includes(pageNumber),
      );
    if (selected.length) {
      const fontEmbedCSS =
        (await getFontEmbedCSS(selected[0].page)) +
        fontCatalog.getExportFontFeatureValuesCss();
      for (const { page, pageNumber } of selected) {
        const data = (
          await toPng(page, {
            fontEmbedCSS,
            pixelRatio:
              png.maxEdge === undefined
                ? png.dpi / 96
                : Math.min(
                    png.dpi / 96,
                    png.maxEdge / Math.max(page.scrollWidth, page.scrollHeight),
                  ),
            skipAutoScale: png.maxEdge !== undefined,
            style: {
              margin: '0',
              ...(png.transparentBackground
                ? { backgroundColor: 'transparent' }
                : {}),
            },
          })
        ).replace(/^data:image\/png;base64,/, '');
        if (
          !(await window.ipcRenderer.invoke(
            IpcRendererChannels.ExportRendererImage,
            pageNumber,
            data,
          ))
        ) {
          break;
        }
      }
    }
  } catch (error) {
    failed(error instanceof Error ? error : new Error(String(error)));
    return;
  }
  ready(settledPages.length);
}

function ready(pageCount: number) {
  if (!finished) {
    finished = true;
    window.ipcRenderer.send(IpcRendererChannels.ExportRendererResult, {
      success: true,
      pageCount,
    });
  }
}
</script>
