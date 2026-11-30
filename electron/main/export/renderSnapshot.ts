import { BrowserWindow, ipcMain, type IpcMainEvent } from 'electron';

import {
  IpcMainChannels,
  IpcRendererChannels,
} from '../../../src/ipc/ipcChannels';
import type {
  PdfRenderOptions,
  PngRenderOptions,
  ScoreRenderSnapshot,
  SnapshotRenderResult,
} from '../../../src/services/rendering/scoreRenderSnapshot';

// One disposable renderer per snapshot. It has no editor/workspace lifecycle.
export async function renderSnapshot<T>(options: {
  snapshot: ScoreRenderSnapshot;
  png?: PngRenderOptions;
  printRichTextFromEditors?: boolean;
  pdf?: PdfRenderOptions & {
    printBatch: (window: BrowserWindow, signal: AbortSignal) => Promise<void>;
  };
  parent?: BrowserWindow;
  completeHasDialog?: boolean;
  writeImage?: (
    pageNumber: number,
    data: string,
    signal: AbortSignal,
  ) => Promise<boolean>;
  complete: (
    window: BrowserWindow,
    result: Extract<SnapshotRenderResult, { success: true }>,
  ) => Promise<T>;
  preload: string;
  entry: string;
  devServerUrl?: string;
  signal: AbortSignal;
}): Promise<T> {
  options.signal.throwIfAborted();
  const window = new BrowserWindow({
    show: false,
    parent: options.parent,
    webPreferences: {
      preload: options.preload,
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
      // PNG rasterization waits for animation frames, which hidden Wayland
      // windows may not receive.
      offscreen: options.png !== undefined,
      spellcheck: false,
    },
  });
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  const outcome = Promise.withResolvers<T>();
  const rendering = new AbortController();
  let started = false;
  let disposed = false;
  let completing = false;
  let printingPdfBatch = false;
  const fail = (message: string) => {
    const error = new Error(`EXPORT_RENDER_FAILED: ${message}`);
    rendering.abort(error);
    outcome.reject(error);
  };
  const onReady = (event: IpcMainEvent) => {
    if (event.sender === window.webContents && !started) {
      started = true;
      event.sender.send(IpcMainChannels.ExportRendererSnapshot, {
        snapshot: options.snapshot,
        png: options.png,
        printRichTextFromEditors: options.printRichTextFromEditors,
        pdf: options.pdf && {
          batchSize: options.pdf.batchSize,
          elementLinkBaseUrl: options.pdf.elementLinkBaseUrl,
        },
      });
    }
  };
  const onResult = (event: IpcMainEvent, result: SnapshotRenderResult) => {
    if (event.sender !== window.webContents || !started || completing) {
      return;
    }
    completing = true;
    if (!result.success) {
      fail(result.message ?? 'Renderer failed');
      return;
    }
    // Rendering is ready; a native dialog can remain open without a deadline.
    if (options.completeHasDialog) {
      clearTimeout(timer);
    }
    void Promise.resolve()
      .then(() => options.complete(window, result))
      .then(outcome.resolve, (error: unknown) => fail(String(error)));
  };
  const onAbort = () => {
    rendering.abort(options.signal.reason);
    outcome.reject(options.signal.reason);
  };
  const onGone = () => fail('Renderer disconnected');
  const onNavigation = (event: Electron.Event) => event.preventDefault();
  const onOwnerNavigation = (
    _event: Electron.Event,
    _url: string,
    isInPlace: boolean,
    isMainFrame: boolean,
  ) => {
    if (isMainFrame && !isInPlace) {
      onGone();
    }
  };
  const owner = options.parent?.webContents;
  const startDeadline = () =>
    setTimeout(() => fail('Renderer timed out'), 45_000);
  let timer = startDeadline();
  const pdf = options.pdf;
  if (pdf) {
    window.webContents.ipc.handle(
      IpcRendererChannels.ExportRendererPdfBatch,
      async () => {
        if (!started || completing || printingPdfBatch) {
          throw new Error('Unexpected PDF batch');
        }
        printingPdfBatch = true;
        try {
          await pdf.printBatch(window, rendering.signal);
          clearTimeout(timer);
          if (!disposed) {
            timer = startDeadline();
          }
        } catch (error) {
          fail(String(error));
          throw error;
        } finally {
          printingPdfBatch = false;
        }
      },
    );
  }
  window.webContents.ipc.handle(
    IpcRendererChannels.ExportRendererImage,
    async (_event, pageNumber: number, data: string) => {
      if (!started || !options.writeImage) {
        throw new Error('Unexpected export image');
      }
      clearTimeout(timer);
      try {
        return await options.writeImage(pageNumber, data, rendering.signal);
      } catch (error) {
        fail(String(error));
        throw error;
      } finally {
        if (!disposed) {
          timer = startDeadline();
        }
      }
    },
  );
  // The deadline detects a stalled renderer, so settling progress restarts it.
  const onProgress = () => {
    if (started && !completing && !printingPdfBatch && !disposed) {
      clearTimeout(timer);
      timer = startDeadline();
    }
  };
  window.webContents.ipc.on(
    IpcRendererChannels.ExportRendererProgress,
    onProgress,
  );
  ipcMain.on(IpcRendererChannels.ExportRendererReady, onReady);
  ipcMain.on(IpcRendererChannels.ExportRendererResult, onResult);
  options.signal.addEventListener('abort', onAbort, { once: true });
  window.webContents.on('render-process-gone', onGone);
  window.webContents.on('will-navigate', onNavigation);
  window.on('closed', onGone);
  owner?.on('destroyed', onGone);
  owner?.on('render-process-gone', onGone);
  owner?.on('did-start-navigation', onOwnerNavigation);
  try {
    // Start loading without delaying observation of crashes or cancellation.
    void (
      options.devServerUrl
        ? window.loadURL(new URL('export.html', options.devServerUrl).href)
        : window.loadFile(options.entry)
    ).catch((error: unknown) => fail(String(error)));
    return await outcome.promise;
  } finally {
    disposed = true;
    clearTimeout(timer);
    ipcMain.removeListener(IpcRendererChannels.ExportRendererReady, onReady);
    ipcMain.removeListener(IpcRendererChannels.ExportRendererResult, onResult);
    options.signal.removeEventListener('abort', onAbort);
    if (!window.isDestroyed()) {
      if (pdf) {
        window.webContents.ipc.removeHandler(
          IpcRendererChannels.ExportRendererPdfBatch,
        );
      }
      window.webContents.ipc.removeHandler(
        IpcRendererChannels.ExportRendererImage,
      );
      window.webContents.ipc.removeListener(
        IpcRendererChannels.ExportRendererProgress,
        onProgress,
      );
    }
    window.removeListener('closed', onGone);
    owner?.removeListener('destroyed', onGone);
    owner?.removeListener('render-process-gone', onGone);
    owner?.removeListener('did-start-navigation', onOwnerNavigation);
    if (!window.isDestroyed()) {
      window.destroy();
    }
  }
}
