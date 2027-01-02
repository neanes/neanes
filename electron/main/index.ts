'use strict';

import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';

import type { Input, MenuItemConstructorOptions } from 'electron';
import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  Menu,
  protocol,
  screen,
  shell,
} from 'electron';
import { autoUpdater } from 'electron-updater';
import { mkdtempSync, promises as fs } from 'fs';
import i18next from 'i18next';
import { imageSizeFromFile } from 'image-size/fromFile';
import mimetypes from 'mime-types';
import path from 'path';
import { debounce } from 'throttle-debounce';

import { editorBusyError } from '../../src/automation/contracts/editorBusy';
import { initializeI18n, resolveLanguagePreference } from '../../src/i18n';
import type {
  ClipboardReplyArgs,
  CloseWorkspacesArgs,
  DiscardRecoverySnapshotsReplyArgs,
  ExportPageAsImageArgs,
  ExportPageAsImageReplyArgs,
  ExportSnapshotAsPngArgs,
  ExportSnapshotAsPngReplyArgs,
  ExportWorkspaceAsHtmlArgs,
  ExportWorkspaceAsImageArgs,
  ExportWorkspaceAsImageReplyArgs,
  ExportWorkspaceAsLatexArgs,
  ExportWorkspaceAsMusicXmlArgs,
  ExportWorkspaceAsPdfArgs,
  ExportWorkspaceReplyArgs,
  FileMenuImportOcrArgs,
  FileMenuInsertTextboxArgs,
  FileMenuOpenImageArgs,
  FileMenuOpenScoreArgs,
  FileMenuViewMeasureDisplayArgs,
  FileMenuViewPaneVisibilityArgs,
  FileMenuViewStatusBarVisibilityArgs,
  FileMenuViewZoomArgs,
  ListRecoveryCandidatesReplyArgs,
  OpenWorkspaceFromArgvArgs,
  PrintWorkspaceArgs,
  RecoverySnapshotArgs,
  SaveWorkspaceArgs,
  SaveWorkspaceAsArgs,
  SaveWorkspaceAsReplyArgs,
  SaveWorkspaceReplyArgs,
  ShowMessageBoxArgs,
  SilentOpenFailure,
  WorkspaceZoomState,
} from '../../src/ipc/ipcChannels';
import {
  CloseWorkspacesDisposition,
  IpcMainChannels,
  IpcRendererChannels,
} from '../../src/ipc/ipcChannels';
import type {
  MeasureDisplay,
  MeasureDisplayOption,
} from '../../src/models/MeasureDisplay';
import {
  DEFAULT_MEASURE_DISPLAY,
  measureDisplayOptions,
} from '../../src/models/MeasureDisplay';
import type { ZoomFitMode } from '../../src/models/Workspace';
import {
  createDefaultPaneVisibility,
  type WorkspacePaneId,
  type WorkspacePaneVisibility,
} from '../../src/models/WorkspacePane';
import type { PdfExportOptions } from '../../src/services/documents/fileTypes';
import { OperationQueue } from '../../src/utils/OperationQueue';
import { TestFileType } from '../../src/utils/TestFileType';
import { installAutomation } from './automation/lifecycle';
import { getNativePrintPageSize, getPageSize } from './export/pageSize';
import { printPdf } from './export/printPdf';
import { renderPdf } from './export/renderPdf';
import { renderSnapshot } from './export/renderSnapshot';
import { readScoreFile, writeScoreFile } from './files/scoreFiles';
import { RecoveryStore } from './recovery';

// The built directory structure
//
// +-+ dist-electron
// | +-+ main
// | | +-- index.js    > Electron-Main
// | +-+ preload
// |   +-- index.js    > Preload-Scripts
// +-+ dist
// | +-- index.html    > Electron-Renderer
//
process.env.DIST_ELECTRON = path.join(__dirname, '..');
process.env.DIST = path.join(process.env.DIST_ELECTRON, '../dist');
process.env.PUBLIC = process.env.VITE_DEV_SERVER_URL
  ? path.join(process.env.DIST_ELECTRON, '../public')
  : process.env.DIST;

const preload = path.join(__dirname, '../preload/index.js');
const url = process.env.VITE_DEV_SERVER_URL;
const indexHtml = path.join(process.env.DIST, 'index.html');

// Remove electron security warnings
// This warning only shows in development mode
// Read more on https://www.electronjs.org/docs/latest/tutorial/security
process.env['ELECTRON_DISABLE_SECURITY_WARNINGS'] = 'true';

const isDevelopment = import.meta.env.DEV;
const headless = process.argv.includes('--mcp');
const normalUserData =
  ((isDevelopment || process.env.IS_TEST === '1') &&
    process.env.NEANES_DEV_USER_DATA_DIR) ||
  app.getPath('userData');
const launcherProfile = headless
  ? process.env.NEANES_MCP_USER_DATA_DIR
  : undefined;
const privateProfile = headless
  ? launcherProfile || mkdtempSync(path.join(tmpdir(), 'neanes-mcp-'))
  : null;
if (privateProfile) {
  // stdout belongs exclusively to the MCP transport.
  console.log = console.info = console.debug = console.error;
  app.setPath('userData', privateProfile);
  app.setPath('sessionData', privateProfile);
}

if ((isDevelopment || process.env.IS_TEST === '1') && !headless) {
  const devUserDataDir = process.env.NEANES_DEV_USER_DATA_DIR;

  if (devUserDataDir) {
    app.setPath('userData', path.resolve(devUserDataDir));
  }
}

const userDataPath = app.getPath('userData');
const recoveryStore = new RecoveryStore(
  path.join(userDataPath, 'recovery'),
  () => app.getVersion(),
);

const maxRecentFiles = 20;
const storeFilePath = path.join(userDataPath, 'settings.json');

const isMac = process.platform === 'darwin';
const silentPdf = process.argv.includes('--silent-pdf');
const silentHtml = process.argv.includes('--silent-html');
const silentLatex = process.argv.includes('--silent-latex');
const silentLatexIncludeModeKeys = process.argv.includes(
  '--latex-include-mode-keys',
);
const silentLatexIncludeTextBoxes = process.argv.includes(
  '--latex-include-text-boxes',
);

function getErrorMessage(error: unknown) {
  if (error instanceof Error) {
    return error.message;
  }

  if (typeof error === 'string') {
    return error;
  }

  return undefined;
}
const silent = silentPdf || silentLatex || silentHtml;

if (silent && isMac) {
  // Nobody interacts with a silent export, so keep it out of the Dock.
  app.dock!.hide();
}

const disableUpdates = process.argv.includes('--no-update');
const fakeUpdateMode = process.env.FAKE_UPDATE_AVAILABLE === '1';

const editorOperationQueue = new OperationQueue();

let win: BrowserWindow | null = null;
let readyToExit = false;
let pendingUpdateInstall = false;
let creatingWindow = false;
let quitting = false;
let developerPaneEnabled = false;
let copyElementLinkMenuEnabled = false;
let insertBarMenuEnabled = true;
let insertBarBeforeMenuEnabled = true;
let insertSubdivisionMenuEnabled = false;
let paneMenuVisibility = createDefaultPaneVisibility();
let statusBarMenuVisible = true;
let measureDisplayMenuState: MeasureDisplay = { ...DEFAULT_MEASURE_DISPLAY };
let workspaceTabNavigationMenuEnabled = false;
let zoomMenuState: WorkspaceZoomState = {
  zoom: 1,
  zoomFitMode: null,
};

const paneMenuItemIds: Record<WorkspacePaneId, string> = {
  'common-combos': 'view-pane-common-combos',
  developer: 'view-pane-developer',
  'neume-selector': 'view-pane-neume-selector',
  lyrics: 'view-pane-lyrics',
  properties: 'view-pane-properties',
};
const zoomMenuItemIds = {
  actualSize: 'view-zoom-actual-size',
} as const;
const zoomFitMenuItemIds: Record<ZoomFitMode, string> = {
  'page-width': 'view-zoom-page-width',
  'text-width': 'view-zoom-text-width',
  'whole-page': 'view-zoom-whole-page',
};
const copyElementLinkMenuItemId = 'edit-copy-element-link';
const insertBarMenuItemId = 'insert-bar';
const insertSubdivisionMenuItemId = 'insert-subdivision';
const insertSubdivisionBeforeMenuItemId = 'insert-subdivision-before';
const insertBarBeforeMenuItemId = 'insert-bar-before';
const statusBarMenuItemId = 'view-status-bar';
const measureDisplayMenuItemIds: Record<MeasureDisplayOption, string> = {
  highlightCurrent: 'view-measures-highlight-current',
  highlightAll: 'view-measures-highlight-all',
  showWarnings: 'view-measures-show-warnings',
};
const workspaceTabNavigationMenuItemIds = [
  'window-previous-tab',
  'window-next-tab',
];
let updateAvailable = false;
let updateDownloaded = false;
let updateDownloadInProgress = false;
let pendingUpdateVersion: string | undefined;
let didReportUpdateError = false;
let fakeDownloadProgressTimer: NodeJS.Timeout | null = null;

const minWidth = 800;
const minHeight = 600;

interface WindowState {
  width: number;
  height: number;
  x: number;
  y: number;
  maximized: boolean;
}

interface Store {
  recentFiles: string[];
  windowState: WindowState;
  lastDirectory?: string;
  language?: string;
}

const defaultWindowState: WindowState = {
  width: 800,
  height: 600,
  x: 0,
  y: 0,
  maximized: true,
};

const defaultStore = {
  recentFiles: [],
  windowState: defaultWindowState,
};

const store: Store = defaultStore;

interface SecondInstanceData {
  argv: string[];
}

enum OnConflictChoice {
  Replace = 0,
  ReplaceAll = 1,
  Skip = 2,
  SkipAll = 3,
}

let saving = false;
let loaded = false;

const imageExportConflict = { choice: null as OnConflictChoice | null };

const pendingWindowFiles = filesFromArgs(process.argv);
let autoUpdaterInitialized = false;

// Scheme must be registered before the app is ready
protocol.registerSchemesAsPrivileged([
  {
    scheme: 'app',
    privileges: { secure: true, standard: true, supportFetchAPI: true },
  },
]);

if (
  !headless &&
  !app.requestSingleInstanceLock({ argv: process.argv } as SecondInstanceData)
) {
  app.exit();
}

const debouncedSaveWindowState = debounce(500, saveStore);

async function generateFilePath(filename: string) {
  let targetDirectory = app.getPath('home');

  if (store.lastDirectory != null) {
    try {
      const stat = await fs.stat(store.lastDirectory);

      if (stat.isDirectory()) {
        targetDirectory = store.lastDirectory;
      }
    } catch {
      // ignore
    }
  }

  return path.join(targetDirectory, filename);
}

// Returns the source path with its extension swapped for the given one,
// keeping the same directory and base name (e.g. /scores/song.byz -> /scores/song.pdf).
function replaceExtension(filePath: string, extension: string) {
  const directory = path.dirname(filePath);
  const baseName = path.basename(filePath, path.extname(filePath));
  return path.join(directory, `${baseName}.${extension}`);
}

// Computes the default path for an export save dialog. When the score has been
// saved, the export defaults to the score's own folder and base name with the
// export's extension. Otherwise it falls back to the last-used directory.
async function getExportDefaultPath(
  sourceFilePath: string | null,
  tempFileName: string,
  extension: string,
) {
  return sourceFilePath != null
    ? replaceExtension(sourceFilePath, extension)
    : await generateFilePath(`${tempFileName}.${extension}`);
}

function sendToRenderer(channel: IpcMainChannels, payload?: unknown) {
  if (win == null || !loaded) {
    return;
  }

  win.webContents.send(channel, payload);
}

function sendPendingUpdateState() {
  if (updateDownloaded) {
    sendToRenderer(IpcMainChannels.UpdateDownloaded, {
      version: pendingUpdateVersion,
    });
    return;
  }

  if (updateDownloadInProgress) {
    sendToRenderer(IpcMainChannels.UpdateDownloadStarted);
    return;
  }

  if (updateAvailable) {
    sendToRenderer(IpcMainChannels.UpdateAvailable, {
      version: pendingUpdateVersion,
    });
  }
}

function clearFakeDownloadProgressTimer() {
  if (fakeDownloadProgressTimer != null) {
    clearInterval(fakeDownloadProgressTimer);
    fakeDownloadProgressTimer = null;
  }
}

function simulateFakeUpdateDownload() {
  const progressSteps = [18, 42, 69, 91, 100];
  const total = 100;
  let stepIndex = 0;

  clearFakeDownloadProgressTimer();

  fakeDownloadProgressTimer = setInterval(() => {
    if (win == null || !loaded || !updateDownloadInProgress) {
      clearFakeDownloadProgressTimer();
      return;
    }

    const percent = progressSteps[stepIndex] ?? 100;
    const transferred = percent;

    sendToRenderer(IpcMainChannels.UpdateDownloadProgress, {
      percent,
      transferred,
      total,
    });

    stepIndex += 1;

    if (percent >= 100) {
      clearFakeDownloadProgressTimer();
      updateDownloaded = true;
      updateDownloadInProgress = false;
      sendToRenderer(IpcMainChannels.UpdateDownloaded, {
        version: pendingUpdateVersion,
      });
    }
  }, 250);
}

function setupAutoUpdater() {
  if (autoUpdaterInitialized) {
    return;
  }

  autoUpdaterInitialized = true;

  if (fakeUpdateMode) {
    updateAvailable = true;
    updateDownloaded = false;
    updateDownloadInProgress = false;
    pendingUpdateVersion = undefined;
    didReportUpdateError = false;
    return;
  }

  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = false;

  autoUpdater.on('update-available', (info) => {
    updateAvailable = true;
    updateDownloaded = false;
    updateDownloadInProgress = false;
    pendingUpdateVersion = info.version;
    didReportUpdateError = false;

    sendToRenderer(IpcMainChannels.UpdateAvailable, {
      version: info.version,
    });
  });

  autoUpdater.on('update-downloaded', (info) => {
    updateDownloaded = true;
    updateDownloadInProgress = false;
    pendingUpdateVersion = info.version;
    didReportUpdateError = false;

    sendToRenderer(IpcMainChannels.UpdateDownloaded, {
      version: info.version,
    });
  });

  autoUpdater.on('download-progress', (info) => {
    sendToRenderer(IpcMainChannels.UpdateDownloadProgress, {
      percent: info.percent,
      transferred: info.transferred,
      total: info.total,
    });
  });

  autoUpdater.on('error', (error) => {
    const shouldReportError =
      updateDownloadInProgress || updateAvailable || updateDownloaded;

    updateDownloadInProgress = false;

    if (!shouldReportError || didReportUpdateError) {
      return;
    }

    didReportUpdateError = true;

    sendToRenderer(IpcMainChannels.UpdateError, {
      message: error == null ? 'Unable to update.' : error.message,
    });
  });
}

async function loadStore() {
  try {
    Object.assign(store, JSON.parse(await fs.readFile(storeFilePath, 'utf8')));
  } catch {
    // Return default file
    return defaultStore;
  }
}

async function saveStore() {
  try {
    // The hidden window of a silent export says nothing about the user's choice.
    if (win != null && !silent) {
      if (!win.isMinimized() && !win.isMaximized()) {
        Object.assign(store.windowState, getCurrentPosition());
      }

      store.windowState.maximized = win.isMaximized();
    }

    await fs.writeFile(storeFilePath, JSON.stringify(store));
  } catch (error) {
    console.error(error);
  }
}

async function showReplaceFileDialog(filePath: string) {
  try {
    await fs.stat(filePath);

    const replaceFileResult = await dialog.showMessageBox(win!, {
      type: 'question',
      title: 'Replace file?',
      message: `A file named "${path.basename(
        filePath,
      )}" already exists. Do you want to replace it?`,
      buttons: ['Cancel', 'Replace'],
      defaultId: 0,
      cancelId: 0,
    });

    return replaceFileResult.response === 1;
  } catch {
    // ignore
  }

  return true;
}

async function showReplaceOrSkipFileDialog(filePath: string) {
  try {
    await fs.stat(filePath);

    const replaceFileResult = await dialog.showMessageBox(win!, {
      type: 'question',
      title: 'Replace file?',
      message: `A file named "${path.basename(
        filePath,
      )}" already exists. Do you want to replace it?`,
      buttons: ['Replace', 'Replace all', 'Skip', 'Skip all'],
      defaultId: 0,
      cancelId: 2,
    });

    return replaceFileResult.response as OnConflictChoice;
  } catch {
    // ignore
  }

  return OnConflictChoice.Replace;
}

async function addToRecentFiles(filePath: string) {
  // This is probably overkill, but we'll load the store first
  // to get the most recent store, just in case there are multiple
  // instances of the app running. This will keep the recent files
  // in sync across all the apps.
  // Concurrency should probably be handled better, but it's
  // an edge case.
  await loadStore();

  // Remove the file from the list if it already exists
  store.recentFiles = store.recentFiles.filter((x) => x !== filePath);
  // Add the file to the beginning of the list
  store.recentFiles.unshift(filePath);
  // Trim off files at the end if there are too many
  store.recentFiles = store.recentFiles.slice(0, maxRecentFiles);

  await saveStore();
}

async function openFile(filePath: string) {
  const data = await readScoreFile(filePath);
  const stats = await fs.stat(filePath);

  if (!silent) {
    await addToRecentFiles(filePath);

    createMenu();
  }

  return {
    data,
    sourceMtimeMs: stats.mtimeMs,
    sourceSize: stats.size,
  };
}

function filesFromArgs(argv: string[]) {
  // Check whether a file was passed to the app.
  // See https://github.com/electron/electron/issues/4690#issuecomment-422617581
  // for why the special case for isPackaged is needed.
  return argv
    .slice(app.isPackaged ? 1 : 2)
    .filter((argument) => !argument.startsWith('--'));
}

let silentOpenFailCount = 0;

function reportSilentOpenFailure(failure: SilentOpenFailure) {
  silentOpenFailCount++;
  console.error(`FAIL ${failure.filePath} | ${failure.errorMessage}`);
}

async function openFiles(filePaths: string[]) {
  const result: FileMenuOpenScoreArgs[] = [];

  for (const filePath of filePaths) {
    try {
      const openedFile = await openFile(filePath);

      result.push({
        data: openedFile.data,
        filePath,
        sourceMtimeMs: openedFile.sourceMtimeMs,
        sourceSize: openedFile.sourceSize,
        success: true,
      });
    } catch (error) {
      if (silent) {
        reportSilentOpenFailure({
          filePath,
          errorMessage: getErrorMessage(error),
        });
        continue;
      }

      console.error(error);

      if (error instanceof Error) {
        dialog.showMessageBox(win!, {
          type: 'error',
          title: 'Open failed',
          message: error.message,
        });
      }
    }
  }

  return {
    files: result,
    silentPdf,
    silentHtml,
    silentLatex,
    silentLatexIncludeModeKeys,
    silentLatexIncludeTextBoxes,
  } as OpenWorkspaceFromArgvArgs;
}

async function saveWorkspace(args: SaveWorkspaceArgs) {
  const result: SaveWorkspaceReplyArgs = { success: false };

  if (saving) {
    result.canceled = true;
    return result;
  }

  try {
    saving = true;

    await writeScoreFile(args.filePath, args.data);
    const stats = await fs.stat(args.filePath);

    result.sourceMtimeMs = stats.mtimeMs;
    result.sourceSize = stats.size;
    result.success = true;
  } catch (error) {
    console.error(error);
    result.errorMessage = getErrorMessage(error);
  } finally {
    saving = false;
  }

  return result;
}

async function saveWorkspaceAs(args: SaveWorkspaceAsArgs) {
  const result: SaveWorkspaceAsReplyArgs = { success: false, filePath: '' };

  if (saving) {
    result.canceled = true;
    return result;
  }

  try {
    saving = true;

    const dialogResult = await dialog.showSaveDialog(win!, {
      title: 'Save Score',
      defaultPath: args.filePath || (await generateFilePath(args.tempFileName)),
      properties: ['showOverwriteConfirmation'],
      filters: [
        {
          name: `${app.name} File`,
          extensions: ['byz'],
        },
        {
          name: `Uncompressed ${app.name} File`,
          extensions: ['byzx'],
        },
      ],
    });

    if (!dialogResult.canceled) {
      result.filePath = dialogResult.filePath!;

      // Hack for Linux: if the filepath doesn't end with the proper extension,
      // then add it
      // See https://github.com/electron/electron/issues/21935
      let doWrite = true;

      if (
        !result.filePath.endsWith('.byz') &&
        !result.filePath.endsWith('.byzx')
      ) {
        result.filePath += '.byz';

        doWrite = await showReplaceFileDialog(result.filePath);
      }

      if (doWrite) {
        await writeScoreFile(result.filePath, args.data);
        const stats = await fs.stat(result.filePath);

        await addToRecentFiles(result.filePath);
        createMenu();

        result.success = true;
        result.sourceMtimeMs = stats.mtimeMs;
        result.sourceSize = stats.size;

        store.lastDirectory = path.dirname(result.filePath);
        await saveStore();
      } else {
        result.canceled = true;
      }
    } else {
      result.canceled = true;
    }
  } catch (error) {
    console.error(error);
    result.errorMessage = getErrorMessage(error);
  } finally {
    saving = false;
  }

  return result;
}

async function openImage() {
  const result: FileMenuOpenImageArgs = {
    filePath: '',
    data: '',
    imageHeight: 0,
    imageWidth: 0,
    success: false,
  };

  try {
    const dialogResult = await dialog.showOpenDialog(win!, {
      properties: ['openFile'],
      title: 'Insert Image',
      defaultPath: await generateFilePath(''),
      filters: [
        {
          name: `All image types`,
          extensions: [
            'bmp',
            'jpg',
            'jpeg',
            'jpe',
            'png',
            'gif',
            'svg',
            'webp',
            'ico',
          ],
        },
      ],
    });

    if (!dialogResult.canceled) {
      const filePath = dialogResult.filePaths[0];
      store.lastDirectory = path.dirname(filePath);
      await saveStore();

      const mimeType = mimetypes.lookup(filePath);
      const base64 = await fs.readFile(filePath, { encoding: 'base64' });

      result.data = `data:${mimeType};base64,${base64}`;

      result.filePath = filePath;
      result.success = true;

      try {
        const dimensions = await imageSizeFromFile(filePath);

        result.imageHeight = dimensions?.height ?? 0;
        result.imageWidth = dimensions?.width ?? 0;
      } catch {
        console.error(
          'Could not read dimensions of image. Defaulting to 100x100.',
        );
        result.imageHeight = 100;
        result.imageWidth = 100;
      }
    }
  } catch (error) {
    console.error(error);

    if (error instanceof Error) {
      dialog.showMessageBox(win!, {
        type: 'error',
        title: 'Open image failed',
        message: error.message,
      });
    }
  }

  return result;
}

async function insertImageFromDialog() {
  await editorOperationQueue.run(async () => {
    const data = await openImage();

    if (data.success) {
      win?.webContents.send(IpcMainChannels.FileMenuInsertImage, data);
    }
  });
}

async function openOcrFile() {
  const result: FileMenuImportOcrArgs = {
    filePath: '',
    data: '',
    success: false,
  };

  try {
    const dialogResult = await dialog.showOpenDialog(win!, {
      properties: ['openFile'],
      title: 'Import OCR Result',
      defaultPath: await generateFilePath(''),
      filters: [
        {
          name: `OCR File`,
          extensions: ['byzocr'],
        },
      ],
    });

    if (!dialogResult.canceled) {
      const filePath = dialogResult.filePaths[0];
      store.lastDirectory = path.dirname(filePath);
      await saveStore();

      result.data = await fs.readFile(filePath, { encoding: 'utf8' });

      result.filePath = filePath;
      result.success = true;
    }
  } catch (error) {
    console.error(error);

    if (error instanceof Error) {
      await dialog.showMessageBox(win!, {
        type: 'error',
        title: 'Open OCR file failed',
        message: error.message,
      });
    }
  }

  return result;
}

let silentPdfSuccessCount = 0;
let silentPdfFailCount = 0;

function renderWorkspacePdfSnapshot(
  args: ExportWorkspaceAsPdfArgs | PdfExportOptions | PrintWorkspaceArgs,
  owner: BrowserWindow = win!,
  signal = new AbortController().signal,
) {
  return renderPdf({
    args,
    parent: owner,
    signal,
    preload,
    entry: path.join(process.env.DIST!, 'export.html'),
    devServerUrl: url,
    pageSize: getPageSize(
      args.pageSize,
      args.pageWidthInches,
      args.pageHeightInches,
    ),
  });
}

async function exportWorkspaceAsPdf(
  args: ExportWorkspaceAsPdfArgs,
): Promise<ExportWorkspaceReplyArgs> {
  const result: ExportWorkspaceReplyArgs = { success: false };

  if (saving) {
    result.canceled = true;
    return result;
  }

  if (!win) {
    return result;
  }

  const owner = win;

  try {
    saving = true;

    if (silentPdf) {
      try {
        const data = await renderWorkspacePdfSnapshot(args, owner);
        const newPath = replaceExtension(args.filePath!, 'pdf');

        await fs.writeFile(newPath, data);
        result.success = true;
        result.filePath = newPath;
        silentPdfSuccessCount++;
        console.log(`DONE ${args.filePath} => ${newPath}`);
      } catch (error) {
        result.errorMessage = getErrorMessage(error);
        silentPdfFailCount++;
        console.error(`FAIL ${args.filePath} | ${error}`);
      }

      return result;
    }

    const dialogResult = await dialog.showSaveDialog(win, {
      title: 'Export Score as PDF',
      filters: [{ name: 'PDF File', extensions: ['pdf'] }],
      properties: ['showOverwriteConfirmation'],
      defaultPath: await getExportDefaultPath(
        args.filePath,
        args.tempFileName,
        'pdf',
      ),
    });

    if (!dialogResult.canceled) {
      let filePath = dialogResult.filePath;

      // Hack for Linux: if the filepath doesn't end with the proper extension,
      // then add it
      // See https://github.com/electron/electron/issues/21935
      let doWrite = true;

      if (!filePath.endsWith('.pdf')) {
        filePath += '.pdf';

        doWrite = await showReplaceFileDialog(filePath);
      }

      if (doWrite) {
        const data = await renderWorkspacePdfSnapshot(args, owner);
        await fs.writeFile(filePath, data);

        // On Linux, shell.openPath() may not resolve until the external viewer
        // exits. Opening the written export is a non-critical side effect, so
        // do not let it hold the shared `saving` lock.
        void shell
          .openPath(filePath)
          .then((openError) => {
            if (openError) {
              console.error(`Failed to open ${filePath}: ${openError}`);
            }
          })
          .catch((error) => {
            console.error(
              `Failed to open ${filePath}: ${getErrorMessage(error)}`,
            );
          });

        store.lastDirectory = path.dirname(filePath);
        await saveStore();

        result.success = true;
        result.filePath = filePath;
      } else {
        result.canceled = true;
      }
    } else {
      result.canceled = true;
    }
  } catch (error) {
    console.error(error);
    result.errorMessage = getErrorMessage(error);
  } finally {
    saving = false;
  }

  return result;
}

let silentHtmlSuccessCount = 0;
let silentHtmlFailCount = 0;

async function exportWorkspaceAsHtml(
  args: ExportWorkspaceAsHtmlArgs,
): Promise<ExportWorkspaceReplyArgs> {
  const result: ExportWorkspaceReplyArgs = { success: false };

  if (saving) {
    result.canceled = true;
    return result;
  }

  if (!win) {
    return result;
  }

  try {
    if (silentHtml) {
      try {
        const newPath = replaceExtension(args.filePath!, 'html');

        await fs.writeFile(newPath, args.data);
        result.success = true;
        result.filePath = newPath;
        silentHtmlSuccessCount++;
        console.log(`DONE ${args.filePath} => ${newPath}`);
      } catch (error) {
        result.errorMessage = getErrorMessage(error);
        silentHtmlFailCount++;
        console.error(`FAIL ${args.filePath} | ${error}`);
      }

      return result;
    }

    saving = true;

    const dialogResult = await dialog.showSaveDialog(win!, {
      title: 'Export Score as HTML',
      defaultPath: await getExportDefaultPath(
        args.filePath,
        args.tempFileName,
        'html',
      ),
      properties: ['showOverwriteConfirmation'],
      filters: [
        {
          name: `HTML File`,
          extensions: ['html'],
        },
      ],
    });

    if (!dialogResult.canceled) {
      let filePath = dialogResult.filePath;

      // Hack for Linux: if the filepath doesn't end with the proper extension,
      // then add it
      // See https://github.com/electron/electron/issues/21935
      let doWrite = true;

      if (!filePath.endsWith('.html')) {
        filePath += '.html';

        doWrite = await showReplaceFileDialog(filePath);
      }

      if (doWrite) {
        await fs.writeFile(filePath, args.data);

        // On Linux, shell.openPath() may not resolve until the external viewer
        // exits. Opening the written export is a non-critical side effect, so
        // do not let it hold the shared `saving` lock.
        void shell
          .openPath(filePath)
          .then((openError) => {
            if (openError) {
              console.error(`Failed to open ${filePath}: ${openError}`);
            }
          })
          .catch((error) => {
            console.error(
              `Failed to open ${filePath}: ${getErrorMessage(error)}`,
            );
          });

        store.lastDirectory = path.dirname(filePath);
        await saveStore();

        result.success = true;
        result.filePath = filePath;
      } else {
        result.canceled = true;
      }
    } else {
      result.canceled = true;
    }
  } catch (error) {
    console.error(error);
    result.errorMessage = getErrorMessage(error);
  } finally {
    saving = false;
  }

  return result;
}

async function exportWorkspaceAsMusicXml(
  args: ExportWorkspaceAsMusicXmlArgs,
): Promise<ExportWorkspaceReplyArgs> {
  const result: ExportWorkspaceReplyArgs = { success: false };

  if (saving) {
    result.canceled = true;
    return result;
  }

  if (!win) {
    return result;
  }

  try {
    saving = true;

    const extension = args.compressed ? 'mxl' : 'musicxml';

    const dialogResult = await dialog.showSaveDialog(win!, {
      title: 'Export Score as MusicXML',
      defaultPath: await getExportDefaultPath(
        args.filePath,
        args.tempFileName,
        extension,
      ),
      properties: ['showOverwriteConfirmation'],
      filters: [
        {
          name: args.compressed
            ? 'Compressed MusicXML File'
            : 'Uncompressed MusicXML File',
          extensions: [extension],
        },
      ],
    });

    if (!dialogResult.canceled) {
      let filePath = dialogResult.filePath;

      // Hack for Linux: if the filepath doesn't end with the proper extension,
      // then add it
      // See https://github.com/electron/electron/issues/21935
      let doWrite = true;

      if (!filePath.endsWith(`.${extension}`)) {
        filePath += `.${extension}`;

        doWrite = await showReplaceFileDialog(filePath);
      }

      if (doWrite) {
        await fs.writeFile(filePath, args.data);

        if (args.openFolder) {
          shell.showItemInFolder(filePath);
        }

        store.lastDirectory = path.dirname(filePath);
        await saveStore();

        result.success = true;
        result.filePath = filePath;
      } else {
        result.canceled = true;
      }
    } else {
      result.canceled = true;
    }
  } catch (error) {
    console.error(error);
    result.errorMessage = getErrorMessage(error);
  } finally {
    saving = false;
  }

  return result;
}

let silentLatexSuccessCount = 0;
let silentLatexFailCount = 0;

async function exportWorkspaceAsLatex(
  args: ExportWorkspaceAsLatexArgs,
): Promise<ExportWorkspaceReplyArgs> {
  const result: ExportWorkspaceReplyArgs = { success: false };

  if (args.data === null) {
    result.errorMessage = i18next.t(($) => $.menu.footnotes.unsupportedExport, {
      ns: 'menu',
    });
    if (silentLatex) {
      silentLatexFailCount++;
      console.error(`FAIL ${args.filePath} | ${result.errorMessage}`);
    }
    return result;
  }

  if (saving) {
    result.canceled = true;
    return result;
  }

  if (!win) {
    return result;
  }

  try {
    if (silentLatex) {
      try {
        const newPath = replaceExtension(args.filePath!, 'byztex');

        await fs.writeFile(newPath, args.data);
        result.success = true;
        result.filePath = newPath;
        silentLatexSuccessCount++;
        console.log(`DONE ${args.filePath} => ${newPath}`);
      } catch (error) {
        result.errorMessage = getErrorMessage(error);
        silentLatexFailCount++;
        console.error(`FAIL ${args.filePath} | ${error}`);
      }

      return result;
    }

    saving = true;

    const dialogResult = await dialog.showSaveDialog(win!, {
      title: 'Export Score as Latex',
      defaultPath: await getExportDefaultPath(
        args.filePath,
        args.tempFileName,
        'byztex',
      ),
      properties: ['showOverwriteConfirmation'],
      filters: [
        {
          name: 'neanestex File',
          extensions: ['byztex'],
        },
      ],
    });

    if (!dialogResult.canceled) {
      let filePath = dialogResult.filePath;

      // Hack for Linux: if the filepath doesn't end with the proper extension,
      // then add it
      // See https://github.com/electron/electron/issues/21935
      let doWrite = true;

      if (!filePath.endsWith('.byztex')) {
        filePath += '.byztex';

        doWrite = await showReplaceFileDialog(filePath);
      }

      if (doWrite) {
        await fs.writeFile(filePath, args.data);

        store.lastDirectory = path.dirname(filePath);
        await saveStore();

        result.success = true;
        result.filePath = filePath;
      } else {
        result.canceled = true;
      }
    } else {
      result.canceled = true;
    }
  } catch (error) {
    console.error(error);
    result.errorMessage = getErrorMessage(error);
  } finally {
    saving = false;
  }

  return result;
}

async function exportWorkspaceAsImage(args: ExportWorkspaceAsImageArgs) {
  const result = {
    filePath: '',
    success: false,
  } as ExportWorkspaceAsImageReplyArgs;

  if (saving) {
    result.canceled = true;
    return result;
  }

  if (!win) {
    return result;
  }

  try {
    saving = true;

    const dialogResult = await dialog.showSaveDialog(win!, {
      title: 'Export Score as Images',
      defaultPath: await getExportDefaultPath(
        args.filePath,
        args.tempFileName,
        args.imageFormat,
      ),
      filters: [
        {
          name: args.imageFormat === 'png' ? `PNG File` : `SVG File`,
          extensions: [args.imageFormat],
        },
      ],
    });

    if (!dialogResult.canceled) {
      let filePath = dialogResult.filePath;
      if (!filePath.endsWith(`.${args.imageFormat}`)) {
        filePath += `.${args.imageFormat}`;
      }

      result.filePath = filePath;
      result.success = true;
      imageExportConflict.choice = null;

      store.lastDirectory = path.dirname(filePath);
      await saveStore();
    } else {
      result.canceled = true;
    }

    return result;
  } catch (error) {
    console.error(error);
    result.errorMessage = getErrorMessage(error);

    return result;
  } finally {
    saving = false;
  }
}

async function exportPageAsImage(
  args: ExportPageAsImageArgs,
  conflict = imageExportConflict,
  signal?: AbortSignal,
): Promise<ExportPageAsImageReplyArgs> {
  const result: ExportPageAsImageReplyArgs = { success: false };

  if (saving) {
    result.canceled = true;
    return result;
  }

  if (conflict.choice === OnConflictChoice.SkipAll) {
    result.canceled = true;
    return result;
  }

  try {
    saving = true;

    if (conflict.choice !== OnConflictChoice.ReplaceAll) {
      conflict.choice = await showReplaceOrSkipFileDialog(args.filePath);

      if (conflict.choice === OnConflictChoice.SkipAll) {
        result.canceled = true;
        return result;
      }

      if (conflict.choice === OnConflictChoice.Skip) {
        result.skipped = true;
        return result;
      }
    }

    if (
      conflict.choice === OnConflictChoice.ReplaceAll ||
      conflict.choice === OnConflictChoice.Replace
    ) {
      signal?.throwIfAborted();
      await fs.writeFile(args.filePath, args.data, 'base64');
    }

    result.success = true;
    return result;
  } catch (error) {
    console.error(error);
    result.errorMessage = getErrorMessage(error);
    return result;
  } finally {
    saving = false;
  }
}

async function printWorkspace(args: PrintWorkspaceArgs) {
  try {
    if (!win) {
      return { success: false };
    }
    const owner = win;
    // Print the batched PDF export rather than the score HTML: printing the
    // whole score as one HTML document exhausts the renderer heap for long
    // scores, while the PDF viewer prints pages incrementally.
    const data = await renderWorkspacePdfSnapshot(args, owner);
    const result = await printPdf({
      data,
      fileName: args.snapshot.title,
      parent: owner,
      print: (window) =>
        new Promise<{ success: boolean; failureReason: string }>((resolve) => {
          owner.webContents.send(IpcMainChannels.PrintWorkspacePrepared);
          window.webContents.print(
            {
              pageSize: getNativePrintPageSize(args),
              landscape: args.landscape,
            },
            (success, failureReason) => resolve({ success, failureReason }),
          );
        }),
    });
    if (
      !result.success &&
      result.failureReason !== 'cancelled' &&
      result.failureReason !== 'Print job canceled'
    ) {
      void dialog.showMessageBox(owner, {
        type: 'error',
        title: 'Print failed',
        message: result.failureReason,
      });
    }
    return result;
  } catch (error) {
    console.error(error);
    if (win && error instanceof Error) {
      void dialog.showMessageBox(win, {
        type: 'error',
        title: 'Print failed',
        message: error.message,
      });
    }
    return { success: false };
  }
}

async function exportSnapshotAsPng(
  args: ExportSnapshotAsPngArgs,
): Promise<ExportSnapshotAsPngReplyArgs> {
  const result = { exportedPageCount: 0, firstExportedPagePath: '' };
  const conflict = { choice: null as OnConflictChoice | null };
  await renderSnapshot({
    snapshot: args.snapshot,
    png: args.options,
    parent: win ?? undefined,
    signal: new AbortController().signal,
    preload,
    entry: path.join(process.env.DIST!, 'export.html'),
    devServerUrl: url,
    writeImage: async (pageNumber, data, signal) => {
      const filePath = args.filePath.replace(/\.png$/i, `-${pageNumber}.png`);
      const reply = await exportPageAsImage(
        { filePath, data },
        conflict,
        signal,
      );
      if (reply.skipped) {
        return true;
      }
      if (reply.canceled) {
        return false;
      }
      if (!reply.success) {
        throw new Error(reply.errorMessage);
      }
      result.exportedPageCount++;
      result.firstExportedPagePath ||= filePath;
      return true;
    },
    complete: async () => result,
  });
  return result;
}

async function openWorkspaces() {
  const workspaces: FileMenuOpenScoreArgs[] = [];

  try {
    const dialogResult = await dialog.showOpenDialog(win!, {
      properties: ['openFile', 'multiSelections'],
      title: 'Open Score',
      defaultPath: await generateFilePath(''),
      filters: [
        {
          name: `${app.name} Files`,
          extensions: ['byz', 'byzx'],
        },
      ],
    });

    if (!dialogResult.canceled) {
      if (dialogResult.filePaths.length > 0) {
        store.lastDirectory = path.dirname(dialogResult.filePaths[0]);
        await saveStore();
      }

      for (const filePath of dialogResult.filePaths) {
        const openedFile = await openFile(filePath);

        workspaces.push({
          data: openedFile.data,
          filePath: filePath,
          sourceMtimeMs: openedFile.sourceMtimeMs,
          sourceSize: openedFile.sourceSize,
          success: true,
        });
      }
    }
  } catch (error) {
    console.error(error);

    if (error instanceof Error) {
      dialog.showMessageBox(win!, {
        type: 'error',
        title: 'Open failed',
        message: error.message,
      });
    }
  }

  return workspaces;
}

async function openScoresFromDialog() {
  // Keep the dialog and result delivery together so an export cannot overtake them.
  await editorOperationQueue.run(async () => {
    const workspaces = await openWorkspaces();
    for (const workspace of workspaces) {
      if (!workspace.success) {
        continue;
      }
      if (!win) {
        pendingWindowFiles.push(workspace.filePath);
        createWindow();
      } else {
        win.webContents.send(IpcMainChannels.FileMenuOpenScore, workspace);
      }
    }
  });
}

const getCurrentPosition = () => {
  const position = win!.getPosition();
  const size = win!.getSize();
  return {
    x: position[0],
    y: position[1],
    width: size[0],
    height: size[1],
  };
};

function windowWithinBounds(
  windowState: WindowState,
  bounds: Electron.Rectangle,
) {
  return (
    windowState.x >= bounds.x &&
    windowState.y >= bounds.y &&
    windowState.x + windowState.width <= bounds.x + bounds.width &&
    windowState.y + windowState.height <= bounds.y + bounds.height
  );
}

function resetToDefaults() {
  const bounds = screen.getPrimaryDisplay().bounds;
  return Object.assign({}, defaultWindowState, {
    x: Math.max(0, (bounds.width - defaultWindowState.width) / 2),
    y: Math.max(0, (bounds.height - defaultWindowState.height) / 2),
  });
}

function ensureVisibleOnSomeDisplay(windowState: WindowState) {
  const visible = screen.getAllDisplays().some((display) => {
    return windowWithinBounds(windowState, display.bounds);
  });
  if (!visible) {
    // Window is partially or fully not visible now.
    // Reset it to safe defaults.
    return resetToDefaults();
  }
  return windowState;
}

function syncPaneMenuItems(visibility: WorkspacePaneVisibility) {
  paneMenuVisibility = {
    ...paneMenuVisibility,
    ...visibility,
  };

  const menu = Menu.getApplicationMenu();

  if (menu == null) {
    return;
  }

  (Object.entries(visibility) as Array<[WorkspacePaneId, boolean]>).forEach(
    ([paneId, isVisible]) => {
      const item = menu.getMenuItemById(paneMenuItemIds[paneId]);

      if (item != null) {
        item.checked = isVisible;
      }
    },
  );
}

function syncStatusBarMenuItem(isVisible: boolean) {
  statusBarMenuVisible = isVisible;

  const menu = Menu.getApplicationMenu();

  if (menu == null) {
    return;
  }

  const item = menu.getMenuItemById(statusBarMenuItemId);

  if (item != null) {
    item.checked = isVisible;
  }
}

function syncMeasureDisplayMenuItems(display: MeasureDisplay) {
  measureDisplayMenuState = display;

  const menu = Menu.getApplicationMenu();

  for (const option of measureDisplayOptions) {
    const item = menu?.getMenuItemById(measureDisplayMenuItemIds[option]);

    if (item != null) {
      item.checked = display[option];
    }
  }
}

function setMenuItemsEnabled(ids: readonly string[], isEnabled: boolean) {
  const menu = Menu.getApplicationMenu();

  if (menu == null) {
    return;
  }

  for (const id of ids) {
    const item = menu.getMenuItemById(id);

    if (item != null) {
      item.enabled = isEnabled;
    }
  }
}

function syncCopyElementLinkMenuItemEnabled(isEnabled: boolean) {
  copyElementLinkMenuEnabled = isEnabled;
  setMenuItemsEnabled([copyElementLinkMenuItemId], isEnabled);
}

function syncInsertBarMenuItemEnabled(isEnabled: boolean) {
  insertBarMenuEnabled = isEnabled;
  setMenuItemsEnabled([insertBarMenuItemId], isEnabled);
}

function syncInsertBarBeforeMenuItemEnabled(isEnabled: boolean) {
  insertBarBeforeMenuEnabled = isEnabled;
  setMenuItemsEnabled([insertBarBeforeMenuItemId], isEnabled);
}

function syncInsertSubdivisionMenuItemsEnabled(isEnabled: boolean) {
  insertSubdivisionMenuEnabled = isEnabled;
  setMenuItemsEnabled(
    [insertSubdivisionMenuItemId, insertSubdivisionBeforeMenuItemId],
    isEnabled,
  );
}

function syncWorkspaceTabNavigationMenuItemsEnabled(isEnabled: boolean) {
  workspaceTabNavigationMenuEnabled = isEnabled;
  setMenuItemsEnabled(workspaceTabNavigationMenuItemIds, isEnabled);
}

const ZOOM_COMPARISON_EPSILON = 0.000001;

function zoomMenuStateIsActualSize() {
  return (
    zoomMenuState.zoomFitMode == null &&
    Math.abs(zoomMenuState.zoom - 1) <= ZOOM_COMPARISON_EPSILON
  );
}

function sendViewZoomCommand(args: FileMenuViewZoomArgs) {
  win?.webContents.send(IpcMainChannels.FileMenuViewZoom, args);
}

type WorkspaceTabNavigationDirection = 'previous' | 'next';

function sendWindowTabNavigationCommand(
  direction: WorkspaceTabNavigationDirection,
) {
  win?.webContents.send(
    direction === 'previous'
      ? IpcMainChannels.FileMenuWindowPreviousTab
      : IpcMainChannels.FileMenuWindowNextTab,
  );
}

function getWindowTabNavigationInput(
  input: Input,
): WorkspaceTabNavigationDirection | null {
  if (input.type !== 'keyDown') {
    return null;
  }

  const isCtrlOnly = input.control && !input.alt && !input.meta;

  if (isCtrlOnly && input.shift && input.code === 'Tab') {
    return 'previous';
  }

  if (isCtrlOnly && !input.shift && input.code === 'Tab') {
    return 'next';
  }

  if (isMac && input.meta && input.shift && !input.control && !input.alt) {
    if (input.code === 'BracketLeft') {
      return 'previous';
    }

    if (input.code === 'BracketRight') {
      return 'next';
    }
  }

  if (!isMac && isCtrlOnly) {
    if (!input.shift && input.code === 'PageUp') {
      return 'previous';
    }

    if (!input.shift && input.code === 'PageDown') {
      return 'next';
    }
  }

  return null;
}

function syncZoomMenuItems(state: WorkspaceZoomState) {
  zoomMenuState = {
    ...state,
  };

  const menu = Menu.getApplicationMenu();

  if (menu == null) {
    return;
  }

  const actualSizeItem = menu.getMenuItemById(zoomMenuItemIds.actualSize);

  if (actualSizeItem != null) {
    actualSizeItem.checked = zoomMenuStateIsActualSize();
  }

  (Object.entries(zoomFitMenuItemIds) as Array<[ZoomFitMode, string]>).forEach(
    ([mode, id]) => {
      const item = menu.getMenuItemById(id);

      if (item != null) {
        item.checked = zoomMenuState.zoomFitMode === mode;
      }
    },
  );
}

function createZoomFitMenuItem(
  mode: ZoomFitMode,
  label: string,
): MenuItemConstructorOptions {
  return {
    checked: zoomMenuState.zoomFitMode === mode,
    id: zoomFitMenuItemIds[mode],
    label,
    type: 'checkbox',
    click(menuItem) {
      menuItem.checked = zoomMenuState.zoomFitMode === mode;
      sendViewZoomCommand({ type: 'fit', mode });
    },
  };
}

function createPaneMenuItem(
  paneId: WorkspacePaneId,
  label: string,
  accelerator?: string,
): MenuItemConstructorOptions {
  return {
    accelerator,
    checked: paneMenuVisibility[paneId],
    id: paneMenuItemIds[paneId],
    label,
    visible: paneId !== 'developer' || developerPaneEnabled,
    type: 'checkbox',
    click(menuItem) {
      const requestedVisibility = menuItem.checked;

      menuItem.checked = paneMenuVisibility[paneId];
      win?.webContents.send(IpcMainChannels.FileMenuViewPaneVisibility, {
        paneId,
        visible: requestedVisibility,
      } as FileMenuViewPaneVisibilityArgs);
    },
  };
}

function createStatusBarMenuItem(label: string): MenuItemConstructorOptions {
  return {
    checked: statusBarMenuVisible,
    id: statusBarMenuItemId,
    label,
    type: 'checkbox',
    click(menuItem) {
      const requestedVisibility = menuItem.checked;

      menuItem.checked = statusBarMenuVisible;
      win?.webContents.send(IpcMainChannels.FileMenuViewStatusBarVisibility, {
        visible: requestedVisibility,
      } as FileMenuViewStatusBarVisibilityArgs);
    },
  };
}

function createMeasureDisplayMenuItem(
  option: MeasureDisplayOption,
): MenuItemConstructorOptions {
  return {
    checked: measureDisplayMenuState[option],
    id: measureDisplayMenuItemIds[option],
    label: i18next.t(($) => $.menu.view.measures[option]),
    type: 'checkbox',
    click(menuItem) {
      const requestedVisibility = menuItem.checked;

      menuItem.checked = measureDisplayMenuState[option];
      win?.webContents.send(IpcMainChannels.FileMenuViewMeasureDisplay, {
        option,
        visible: requestedVisibility,
      } as FileMenuViewMeasureDisplayArgs);
    },
  };
}

function createWindowTabNavigationMenuItem(
  direction: WorkspaceTabNavigationDirection,
  label: string,
  accelerator: string,
  id = `window-${direction}-tab`,
): MenuItemConstructorOptions {
  return {
    accelerator,
    enabled: workspaceTabNavigationMenuEnabled,
    id,
    label,
    click(menuItem, browserWindow, event) {
      // The accelerator is handled by before-input-event so aliases share one
      // path. Mouse menu selection still dispatches.
      if (!event.triggeredByAccelerator) {
        sendWindowTabNavigationCommand(direction);
      }
    },
  };
}

function syncDeveloperPaneMenuItemEnabled(isEnabled: boolean) {
  developerPaneEnabled = isEnabled;

  const menu = Menu.getApplicationMenu();

  if (menu == null) {
    return;
  }

  const item = menu.getMenuItemById(paneMenuItemIds.developer);

  if (item != null) {
    item.visible = isEnabled;
  }
}

function createMenu() {
  const menu = Menu.buildFromTemplate([
    ...(isMac
      ? ([
          {
            label: app.name,
            submenu: [
              {
                label: `About ${app.name}`,
                click() {
                  void openAboutDialog();
                },
              },
              { type: 'separator' },
              { role: 'services' },
              { type: 'separator' },
              { role: 'hide' },
              { role: 'hideOthers' },
              { role: 'unhide' },
              { type: 'separator' },
              { role: 'quit' },
            ],
          },
        ] as MenuItemConstructorOptions[])
      : []),
    {
      label: i18next.t(($) => $.menu.file.root),
      submenu: [
        {
          label: i18next.t(($) => $.menu.file.new),
          accelerator: 'CmdOrCtrl+N',
          click() {
            if (!win) {
              createWindow();
            }

            win?.webContents.send(IpcMainChannels.FileMenuNewScore);
          },
        },
        {
          label: i18next.t(($) => $.menu.file.open),
          accelerator: 'CmdOrCtrl+O',
          async click() {
            await openScoresFromDialog();
          },
        },
        {
          id: 'recentfiles',
          label: i18next.t(($) => $.menu.file.openRecent),
          submenu: store.recentFiles.map((x, index) => ({
            label: `${index + 1}: ${x}`,
            async click() {
              await editorOperationQueue.run(async () => {
                try {
                  const openedFile = await openFile(x);

                  if (!win) {
                    pendingWindowFiles.push(x);
                    createWindow();
                  } else {
                    win?.webContents.send(IpcMainChannels.FileMenuOpenScore, {
                      filePath: x,
                      data: openedFile.data,
                      sourceMtimeMs: openedFile.sourceMtimeMs,
                      sourceSize: openedFile.sourceSize,
                      success: true,
                    } as FileMenuOpenScoreArgs);
                  }
                } catch (error) {
                  console.error(error);

                  if (error instanceof Error) {
                    dialog.showMessageBox(win!, {
                      type: 'error',
                      title: 'Open failed',
                      message: error.message,
                    });
                  }
                }
              });
            },
          })),
        },
        {
          label: i18next.t(($) => $.menu.file.import),
          submenu: [
            {
              label: i18next.t(($) => $.menu.file.importFromOcr),
              async click() {
                await editorOperationQueue.run(async () => {
                  const data = await openOcrFile();

                  if (data.success) {
                    win?.webContents.send(
                      IpcMainChannels.FileMenuImportOcr,
                      data,
                    );
                  }
                });
              },
            },
          ],
        },
        {
          label: i18next.t(($) => $.menu.file.save),
          accelerator: 'CmdOrCtrl+S',
          click() {
            win?.webContents.send(IpcMainChannels.FileMenuSave);
          },
        },
        {
          label: i18next.t(($) => $.menu.file.saveAs),
          accelerator: 'CmdOrCtrl+Shift+S',
          click() {
            win?.webContents.send(IpcMainChannels.FileMenuSaveAs);
          },
        },
        { type: 'separator' },
        {
          label: i18next.t(($) => $.menu.file.pageSetup),
          accelerator: 'CmdOrCtrl+Shift+P',
          click() {
            win?.webContents.send(IpcMainChannels.FileMenuPageSetup);
          },
        },
        {
          label: i18next.t(($) => $.menu.file.documentProperties),
          click() {
            win?.webContents.send(IpcMainChannels.FileMenuDocumentProperties);
          },
        },
        {
          label: i18next.t(($) => $.menu.file.exportAs),
          submenu: [
            {
              label: i18next.t(($) => $.menu.file.exportAsPdf),
              accelerator: 'CmdOrCtrl+E',
              click() {
                win?.webContents.send(IpcMainChannels.FileMenuExportAsPdf);
              },
            },
            {
              label: i18next.t(($) => $.menu.file.exportAsHtml),
              accelerator: 'CmdOrCtrl+Shift+E',
              click() {
                win?.webContents.send(IpcMainChannels.FileMenuExportAsHtml);
              },
            },
            {
              label: i18next.t(($) => $.menu.file.exportAsMusicXml),
              click() {
                win?.webContents.send(IpcMainChannels.FileMenuExportAsMusicXml);
              },
            },
            {
              label: i18next.t(($) => $.menu.file.exportAsLatex),
              click() {
                win?.webContents.send(IpcMainChannels.FileMenuExportAsLatex);
              },
            },
            {
              label: i18next.t(($) => $.menu.file.exportAsImage),
              click() {
                win?.webContents.send(IpcMainChannels.FileMenuExportAsImage);
              },
            },
          ],
        },
        {
          label: i18next.t(($) => $.menu.file.print),
          accelerator: 'CmdOrCtrl+P',
          click() {
            win?.webContents.send(IpcMainChannels.FileMenuPrint);
          },
        },
        { type: 'separator' },
        {
          label: i18next.t(($) => $.menu.file.close),
          accelerator: 'CmdOrCtrl+W',
          click() {
            win?.webContents.send(IpcMainChannels.CloseWorkspaces, {
              disposition: CloseWorkspacesDisposition.SELF,
            } as CloseWorkspacesArgs);
          },
        },
        {
          label: i18next.t(($) => $.menu.file.closeOthers),
          click() {
            win?.webContents.send(IpcMainChannels.CloseWorkspaces, {
              disposition: CloseWorkspacesDisposition.OTHERS,
            } as CloseWorkspacesArgs);
          },
        },
        { type: 'separator' },
        { role: isMac ? 'close' : 'quit' },
      ],
    },
    {
      label: i18next.t(($) => $.menu.edit.root),
      submenu: [
        {
          id: 'undo',
          label: i18next.t(($) => $.menu.edit.undo),
          accelerator: 'CmdOrCtrl+Z',
          click(menuItem, browserWindow, event) {
            // The accelerator is handled in the renderer process because of
            // https://github.com/electron/electron/issues/3682.
            if (!event.triggeredByAccelerator) {
              win?.webContents.send(IpcMainChannels.FileMenuUndo);
            }
          },
        },
        {
          id: 'redo',
          label: i18next.t(($) => $.menu.edit.redo),
          accelerator: isMac ? 'CmdOrCtrl+Shift+Z' : 'CmdOrCtrl+Y',
          click(menuItem, browserWindow, event) {
            // The accelerator is handled in the renderer process because of
            // https://github.com/electron/electron/issues/3682.
            if (!event.triggeredByAccelerator) {
              win?.webContents.send(IpcMainChannels.FileMenuRedo);
            }
          },
        },
        { type: 'separator' },
        {
          label: i18next.t(($) => $.menu.edit.cut),
          accelerator: 'CmdOrCtrl+X',
          click(menuItem, browserWindow, event) {
            if (win?.webContents?.isDevToolsFocused()) {
              win.webContents.devToolsWebContents?.cut();
            }

            // The accelerator is handled in the renderer process because of
            // https://github.com/electron/electron/issues/3682.
            if (!event.triggeredByAccelerator) {
              win?.webContents.send(IpcMainChannels.FileMenuCut);
            }
          },
        },
        {
          label: i18next.t(($) => $.menu.edit.copy),
          accelerator: 'CmdOrCtrl+C',
          click(menuItem, browserWindow, event) {
            if (win?.webContents?.isDevToolsFocused()) {
              win.webContents.devToolsWebContents?.copy();
            }
            // The accelerator is handled in the renderer process because of
            // https://github.com/electron/electron/issues/3682.
            if (!event.triggeredByAccelerator) {
              win?.webContents.send(IpcMainChannels.FileMenuCopy);
            }
          },
        },
        {
          label: i18next.t(($) => $.menu.edit.copyAsHtml),
          accelerator: 'CmdOrCtrl+Shift+C',
          click(menuItem, browserWindow, event) {
            // The accelerator is handled in the renderer process because of
            // https://github.com/electron/electron/issues/3682.
            if (!event.triggeredByAccelerator) {
              win?.webContents.send(IpcMainChannels.FileMenuCopyAsHtml);
            }
          },
        },
        {
          id: copyElementLinkMenuItemId,
          enabled: copyElementLinkMenuEnabled,
          label: i18next.t(($) => $.menu.edit.copyElementLink),
          click() {
            win?.webContents.send(IpcMainChannels.FileMenuEditCopyElementLink);
          },
        },
        {
          label: i18next.t(($) => $.menu.edit.paste),
          accelerator: 'CmdOrCtrl+V',
          click(menuItem, browserWindow, event) {
            if (win?.webContents?.isDevToolsFocused()) {
              win.webContents.devToolsWebContents?.paste();
            }

            // The accelerator is handled in the renderer process because of
            // https://github.com/electron/electron/issues/3682.
            if (!event.triggeredByAccelerator) {
              win?.webContents.send(IpcMainChannels.FileMenuPaste);
            }
          },
        },
        {
          label: i18next.t(($) => $.menu.edit.pasteWithLyrics),
          accelerator: 'CmdOrCtrl+Shift+V',
          click(menuItem, browserWindow, event) {
            // The accelerator is handled in the renderer process because of
            // https://github.com/electron/electron/issues/3682.
            if (!event.triggeredByAccelerator) {
              win?.webContents.send(IpcMainChannels.FileMenuPasteWithLyrics);
            }
          },
        },
        {
          label: i18next.t(($) => $.menu.edit.selectAll),
          accelerator: 'CmdOrCtrl+A',
          click(menuItem, browserWindow, event) {
            if (win?.webContents?.isDevToolsFocused()) {
              win.webContents.devToolsWebContents?.selectAll();
            }

            // The accelerator is handled in the renderer process because of
            // https://github.com/electron/electron/issues/3682.
            if (!event.triggeredByAccelerator) {
              win?.webContents.send(IpcMainChannels.FileMenuSelectAll);
            }
          },
        },
        { type: 'separator' },
        {
          label: i18next.t(($) => $.menu.edit.find),
          accelerator: 'CmdOrCtrl+F',
          click() {
            win?.webContents.send(IpcMainChannels.FileMenuFind);
          },
        },
        {
          label: i18next.t(($) => $.menu.edit.goToStart),
          accelerator: 'CmdOrCtrl+Home',
          click(menuItem, browserWindow, event) {
            // The renderer handles the accelerator so that text fields keep
            // their own Ctrl/Cmd+Home behavior.
            if (!event.triggeredByAccelerator) {
              win?.webContents.send(IpcMainChannels.FileMenuGoToStart);
            }
          },
        },
        {
          label: i18next.t(($) => $.menu.edit.goToEnd),
          accelerator: 'CmdOrCtrl+End',
          click(menuItem, browserWindow, event) {
            // The renderer handles the accelerator so that text fields keep
            // their own Ctrl/Cmd+End behavior.
            if (!event.triggeredByAccelerator) {
              win?.webContents.send(IpcMainChannels.FileMenuGoToEnd);
            }
          },
        },
        {
          label: i18next.t(($) => $.menu.edit.goToNextMeasureWarning),
          click() {
            win?.webContents.send(
              IpcMainChannels.FileMenuGoToNextMeasureWarning,
            );
          },
        },
        { type: 'separator' },
        {
          label: i18next.t(($) => $.menu.edit.copyFormat),
          accelerator: 'CmdOrCtrl+Shift+R',
          click() {
            win?.webContents.send(IpcMainChannels.FileMenuCopyFormat);
          },
        },
        {
          label: i18next.t(($) => $.menu.edit.pasteFormat),
          accelerator: 'CmdOrCtrl+R',
          click() {
            win?.webContents.send(IpcMainChannels.FileMenuPasteFormat);
          },
        },
        { type: 'separator' },
        {
          label: i18next.t(($) => $.menu.edit.preferences),
          accelerator: 'CmdOrCtrl+,',
          click() {
            win?.webContents.send(IpcMainChannels.FileMenuPreferences);
          },
        },
      ],
    },
    {
      label: i18next.t(($) => $.menu.insert.root),
      submenu: [
        {
          label: i18next.t(($) => $.menu.insert.alternateLine),
          click() {
            win?.webContents.send(IpcMainChannels.FileMenuInsertAlternateLine);
          },
        },
        {
          label: i18next.t(($) => $.menu.insert.annotation),
          click() {
            win?.webContents.send(IpcMainChannels.FileMenuInsertAnnotation);
          },
        },
        {
          id: insertBarMenuItemId,
          enabled: insertBarMenuEnabled,
          label: i18next.t(($) => $.menu.insert.bar),
          accelerator: 'CmdOrCtrl+B',
          click(menuItem, browserWindow, event) {
            // The renderer handles the accelerator so that text fields keep
            // their own Ctrl/Cmd+B (bold) behavior.
            if (!event.triggeredByAccelerator) {
              win?.webContents.send(IpcMainChannels.FileMenuInsertBar);
            }
          },
        },
        {
          id: insertSubdivisionMenuItemId,
          enabled: insertSubdivisionMenuEnabled,
          label: i18next.t(($) => $.menu.insert.subdivision),
          accelerator: 'CmdOrCtrl+Shift+B',
          click(menuItem, browserWindow, event) {
            if (!event.triggeredByAccelerator) {
              win?.webContents.send(IpcMainChannels.FileMenuInsertSubdivision);
            }
          },
        },
        {
          id: insertBarBeforeMenuItemId,
          enabled: insertBarBeforeMenuEnabled,
          label: i18next.t(($) => $.menu.insert.barBefore),
          accelerator: 'CmdOrCtrl+Alt+B',
          click(menuItem, browserWindow, event) {
            if (!event.triggeredByAccelerator) {
              win?.webContents.send(IpcMainChannels.FileMenuInsertBarBefore);
            }
          },
        },
        {
          id: insertSubdivisionBeforeMenuItemId,
          enabled: insertSubdivisionMenuEnabled,
          label: i18next.t(($) => $.menu.insert.subdivisionBefore),
          accelerator: 'CmdOrCtrl+Alt+Shift+B',
          click(menuItem, browserWindow, event) {
            if (!event.triggeredByAccelerator) {
              win?.webContents.send(
                IpcMainChannels.FileMenuInsertSubdivisionBefore,
              );
            }
          },
        },
        { type: 'separator' },
        {
          label: i18next.t(($) => $.menu.insert.dropCapBefore),
          accelerator: 'CmdOrCtrl+D',
          click() {
            win?.webContents.send(IpcMainChannels.FileMenuInsertDropCapBefore);
          },
        },
        {
          label: i18next.t(($) => $.menu.insert.dropCapAfter),
          accelerator: 'CmdOrCtrl+Shift+D',
          click() {
            win?.webContents.send(IpcMainChannels.FileMenuInsertDropCapAfter);
          },
        },
        {
          label: i18next.t(($) => $.menu.insert.textBox),
          click() {
            win?.webContents.send(IpcMainChannels.FileMenuInsertTextBox, {
              inline: false,
            } as FileMenuInsertTextboxArgs);
          },
        },
        {
          label: i18next.t(($) => $.menu.insert.richTextBox),
          click() {
            win?.webContents.send(IpcMainChannels.FileMenuInsertRichTextBox);
          },
        },
        {
          label: i18next.t(($) => $.menu.insert.inlineTextBox),
          click() {
            win?.webContents.send(IpcMainChannels.FileMenuInsertTextBox, {
              inline: true,
            } as FileMenuInsertTextboxArgs);
          },
        },
        {
          label: i18next.t(($) => $.menu.insert.initialMartyria),
          click() {
            win?.webContents.send(IpcMainChannels.FileMenuInsertModeKey);
          },
        },
        {
          label: i18next.t(($) => $.menu.insert.image),
          async click() {
            await insertImageFromDialog();
          },
        },
        { type: 'separator' },
        {
          label: i18next.t(($) => $.menu.insert.headersAndFooters),
          submenu: [
            {
              label: i18next.t(($) => $.menu.insert.header),
              click() {
                win?.webContents.send(IpcMainChannels.FileMenuInsertHeader);
              },
            },
            {
              label: i18next.t(($) => $.menu.insert.footer),
              click() {
                win?.webContents.send(IpcMainChannels.FileMenuInsertFooter);
              },
            },
          ],
        },
      ],
    },
    {
      label: i18next.t(($) => $.menu.format.root),
      submenu: [
        {
          label: i18next.t(($) => $.menu.format.paragraphStyles),
          click() {
            win?.webContents.send(IpcMainChannels.FileMenuParagraphStyles);
          },
        },
        {
          label: i18next.t(($) => $.menu.format.initialMartyriaStyles),
          click() {
            win?.webContents.send(
              IpcMainChannels.FileMenuInitialMartyriaStyles,
            );
          },
        },
      ],
    },
    {
      label: i18next.t(($) => $.menu.view.root),
      submenu: [
        {
          label: i18next.t(($) => $.menu.view.zoom.root),
          submenu: [
            {
              label: i18next.t(($) => $.menu.view.zoom.zoomIn),
              accelerator: 'CmdOrCtrl+Plus',
              click() {
                sendViewZoomCommand({ type: 'zoom-in' });
              },
            },
            {
              label: i18next.t(($) => $.menu.view.zoom.zoomIn),
              accelerator: 'CmdOrCtrl+=',
              visible: false,
              click() {
                sendViewZoomCommand({ type: 'zoom-in' });
              },
            },
            {
              label: i18next.t(($) => $.menu.view.zoom.zoomOut),
              accelerator: 'CmdOrCtrl+-',
              click() {
                sendViewZoomCommand({ type: 'zoom-out' });
              },
            },
            { type: 'separator' },
            {
              checked: zoomMenuStateIsActualSize(),
              id: zoomMenuItemIds.actualSize,
              label: i18next.t(($) => $.menu.view.zoom.actualSize),
              accelerator: 'CmdOrCtrl+0',
              type: 'checkbox',
              click(menuItem) {
                menuItem.checked = zoomMenuStateIsActualSize();
                sendViewZoomCommand({ type: 'actual-size' });
              },
            },
            { type: 'separator' },
            createZoomFitMenuItem(
              'page-width',
              i18next.t(($) => $.menu.view.zoom.pageWidth),
            ),
            createZoomFitMenuItem(
              'text-width',
              i18next.t(($) => $.menu.view.zoom.textWidth),
            ),
            createZoomFitMenuItem(
              'whole-page',
              i18next.t(($) => $.menu.view.zoom.wholePage),
            ),
          ],
        },
        { type: 'separator' },
        createPaneMenuItem(
          'neume-selector',
          i18next.t(($) => $.menu.view.neumeSelector),
        ),
        createPaneMenuItem(
          'common-combos',
          i18next.t(($) => $.menu.view.commonCombos),
        ),
        createPaneMenuItem(
          'properties',
          i18next.t(($) => $.menu.view.properties),
        ),
        createPaneMenuItem(
          'lyrics',
          i18next.t(($) => $.menu.view.lyrics),
          'CmdOrCtrl+L',
        ),
        createPaneMenuItem(
          'developer',
          i18next.t(($) => $.menu.view.developer),
        ),
        { type: 'separator' },
        createStatusBarMenuItem(i18next.t(($) => $.menu.view.statusBar)),
        {
          label: i18next.t(($) => $.menu.view.measures.root),
          submenu: measureDisplayOptions.map(createMeasureDisplayMenuItem),
        },
        { type: 'separator' },
        {
          label: i18next.t(($) => $.menu.view.resetLayout),
          click() {
            win?.webContents.send(IpcMainChannels.FileMenuViewResetLayout);
          },
        },
        ...(isDevelopment
          ? ([
              { type: 'separator' },
              { role: 'reload' },
              { role: 'forceReload' },
              { role: 'toggleDevTools' },
              { type: 'separator' },
              { role: 'togglefullscreen' },
            ] as MenuItemConstructorOptions[])
          : []),
      ],
    },
    {
      label: i18next.t(($) => $.menu.window.root),
      role: 'windowMenu',
      submenu: [
        createWindowTabNavigationMenuItem(
          'previous',
          i18next.t(($) => $.menu.window.previousTab),
          isMac ? 'Command+Shift+[' : 'Ctrl+PageUp',
        ),
        createWindowTabNavigationMenuItem(
          'next',
          i18next.t(($) => $.menu.window.nextTab),
          isMac ? 'Command+Shift+]' : 'Ctrl+PageDown',
        ),
      ],
    },
    ...(isDevelopment
      ? [
          {
            label: i18next.t(($) => $.menu.view.generateTestFiles),
            submenu: Object.values(TestFileType).map((testFileType) => ({
              label: testFileType,
              click() {
                if (!win) {
                  createWindow();
                }

                win?.webContents.send(
                  IpcMainChannels.FileMenuGenerateTestFile,
                  testFileType,
                );
              },
            })),
          },
        ]
      : []),
    {
      role: 'help',
      submenu: [
        {
          label: i18next.t(($) => $.menu.help.connectAiTools),
          click() {
            void openApplicationDialog(IpcMainChannels.OpenMcpSetupDialog);
          },
        },
        { type: 'separator' },
        {
          label: i18next.t(($) => $.menu.help.guide),
          click() {
            shell.openExternal(import.meta.env.VITE_GUIDE_URL);
          },
        },
        { type: 'separator' },
        {
          label: i18next.t(($) => $.menu.help.requestAFeature),
          click() {
            shell.openExternal(import.meta.env.VITE_ISSUES_URL);
          },
        },
        {
          label: i18next.t(($) => $.menu.help.reportAnIssue),
          click() {
            shell.openExternal(import.meta.env.VITE_ISSUES_URL);
          },
        },
        { type: 'separator' },
        { role: 'toggleDevTools' },
        { type: 'separator' },
        ...(!isMac
          ? ([
              {
                label: i18next.t(($) => $.menu.help.about),
                click() {
                  void openAboutDialog();
                },
              },
            ] as MenuItemConstructorOptions[])
          : []),
      ],
    },
  ]);

  Menu.setApplicationMenu(menu);
}

async function openAboutDialog() {
  await openApplicationDialog(IpcMainChannels.OpenAboutDialog);
}

async function openApplicationDialog(channel: IpcMainChannels) {
  if (!win) {
    await createWindow();
  }

  if (!win) {
    return;
  }

  if (loaded) {
    win.webContents.send(channel);
  } else {
    win.webContents.once('did-finish-load', () => {
      win?.webContents.send(channel);
    });
  }

  if (win.isMinimized()) {
    win.restore();
  }

  win.show();
  win.focus();
}

async function createWindow() {
  // Guard against race conditions
  if (creatingWindow) {
    return;
  }

  creatingWindow = true;

  readyToExit = false;

  await loadStore();

  store.windowState = ensureVisibleOnSomeDisplay(store.windowState);

  store.windowState.height = Math.max(minHeight, store.windowState.height);
  store.windowState.width = Math.max(minWidth, store.windowState.width);

  // Create the browser window.
  win = new BrowserWindow({
    ...store.windowState,
    minWidth,
    minHeight,
    webPreferences: {
      // Otherwise macOS pauses a silent export while other windows cover this one.
      backgroundThrottling: !silent,
      preload,
      spellcheck: false,
    },
    icon: path.join(process.env.PUBLIC!, 'favicon-32.png'),
    show: false,
  });

  // Maximizing a hidden window also shows it.
  if (store.windowState.maximized && !silent) {
    win.maximize();
  }

  automation.attach(win);

  win.on('resize', debouncedSaveWindowState);
  win.on('move', debouncedSaveWindowState);
  win.webContents.setWindowOpenHandler((details) => {
    shell.openExternal(details.url);
    return { action: 'deny' };
  });
  win.webContents.on('before-input-event', (event, input) => {
    const direction = getWindowTabNavigationInput(input);

    if (direction != null && workspaceTabNavigationMenuEnabled) {
      event.preventDefault();
      sendWindowTabNavigationCommand(direction);
    }
  });

  if (!silent) {
    win.once('ready-to-show', () => {
      win?.show();
    });
  }

  win.webContents.once('did-finish-load', () => {
    loaded = true;
    sendPendingUpdateState();
  });

  // Prevent the user from accidentally
  // closing the app with unsaved changes
  win.on('close', (event) => {
    if (!readyToExit) {
      win?.webContents.send(IpcMainChannels.CloseApplication);
      event.preventDefault();
    }
  });

  win.on('closed', () => {
    automation.detach();

    win = null;
    loaded = false;
    pendingWindowFiles.length = 0;
    clearFakeDownloadProgressTimer();
  });

  createMenu();

  if (process.env.VITE_DEV_SERVER_URL) {
    // Load the url of the dev server if in development mode
    await win.loadURL(url!);
    if (!process.env.IS_TEST) {
      win.webContents.openDevTools();
    }
  } else {
    // Load the index.html when not in development
    if (!silent && !disableUpdates && !fakeUpdateMode) {
      autoUpdater.checkForUpdates();
    }

    await win.loadFile(indexHtml);
  }

  creatingWindow = false;
}

ipcMain.on(IpcRendererChannels.SetLanguage, async (event, language: string) => {
  store.language = language || undefined;
  await saveStore();
  await i18next.changeLanguage(
    resolveLanguagePreference(store.language, app.getLocale()),
  );
  createMenu();
});

ipcMain.on(IpcRendererChannels.SetCanUndo, async (event, data) => {
  Menu.getApplicationMenu()!.getMenuItemById('undo')!.enabled = data;
});

ipcMain.on(IpcRendererChannels.SetCanRedo, async (event, data) => {
  Menu.getApplicationMenu()!.getMenuItemById('redo')!.enabled = data;
});

ipcMain.on(
  IpcRendererChannels.SetDeveloperPaneEnabled,
  (event, isEnabled: boolean) => {
    syncDeveloperPaneMenuItemEnabled(isEnabled);
  },
);

ipcMain.on(
  IpcRendererChannels.SetCopyElementLinkEnabled,
  (event, isEnabled: boolean) => {
    syncCopyElementLinkMenuItemEnabled(isEnabled);
  },
);

ipcMain.on(
  IpcRendererChannels.SetInsertBarEnabled,
  (event, isEnabled: boolean) => {
    syncInsertBarMenuItemEnabled(isEnabled);
  },
);

ipcMain.on(
  IpcRendererChannels.SetInsertBarBeforeEnabled,
  (event, isEnabled: boolean) => {
    syncInsertBarBeforeMenuItemEnabled(isEnabled);
  },
);

ipcMain.on(
  IpcRendererChannels.SetInsertSubdivisionEnabled,
  (event, isEnabled: boolean) => {
    syncInsertSubdivisionMenuItemsEnabled(isEnabled);
  },
);

ipcMain.on(
  IpcRendererChannels.SetWorkspaceTabNavigationEnabled,
  (event, isEnabled: boolean) => {
    syncWorkspaceTabNavigationMenuItemsEnabled(isEnabled);
  },
);

ipcMain.on(
  IpcRendererChannels.SetWorkspacePaneVisibility,
  (event, visibility: WorkspacePaneVisibility) => {
    syncPaneMenuItems(visibility);
  },
);

ipcMain.on(
  IpcRendererChannels.SetStatusBarVisibility,
  (event, isVisible: boolean) => {
    syncStatusBarMenuItem(isVisible);
  },
);

ipcMain.on(
  IpcRendererChannels.SetMeasureDisplay,
  (event, display: MeasureDisplay) => {
    syncMeasureDisplayMenuItems(display);
  },
);

ipcMain.on(
  IpcRendererChannels.SetWorkspaceZoomState,
  (event, state: WorkspaceZoomState) => {
    syncZoomMenuItems(state);
  },
);

ipcMain.on(IpcRendererChannels.OpenImageDialog, async () => {
  await insertImageFromDialog();
});

ipcMain.on(IpcRendererChannels.OpenScoreDialog, async () => {
  await openScoresFromDialog();
});

ipcMain.handle(
  IpcRendererChannels.ReportSilentOpenFailure,
  (event, failure: SilentOpenFailure) => reportSilentOpenFailure(failure),
);

ipcMain.handle(IpcRendererChannels.ExitApplication, async () => {
  readyToExit = true;

  // A file that didn't open wasn't written in any format.
  silentPdfFailCount += silentOpenFailCount;
  silentHtmlFailCount += silentOpenFailCount;
  silentLatexFailCount += silentOpenFailCount;

  if (silentPdf) {
    console.log(`Successfully wrote ${silentPdfSuccessCount} files`);

    if (silentPdfFailCount > 0) {
      console.log(`Failed to write ${silentPdfFailCount} files`);
    }
  }

  if (silentHtml) {
    console.log(`Successfully wrote ${silentHtmlSuccessCount} files`);

    if (silentHtmlFailCount > 0) {
      console.log(`Failed to write ${silentHtmlFailCount} files`);
    }
  }

  if (silentLatex) {
    console.log(`Successfully wrote ${silentLatexSuccessCount} files`);

    if (silentLatexFailCount > 0) {
      console.log(`Failed to write ${silentLatexFailCount} files`);
    }
  }

  if (silent) {
    // Closing the window doesn't quit the app on macOS, and there is nobody to
    // quit it by hand.
    await automation.close().catch(console.error);
    const failed =
      silentPdfFailCount + silentHtmlFailCount + silentLatexFailCount > 0;
    app.exit(failed ? 1 : 0);
    return;
  }

  if (pendingUpdateInstall || quitting) {
    // Explicit exits bypass will-quit. Keep automation alive when macOS only
    // closes the window, but finish cleanup before quitting or installing updates.
    await automation.close().catch(console.error);
  }

  if (pendingUpdateInstall) {
    pendingUpdateInstall = false;

    if (fakeUpdateMode) {
      console.info(
        'FAKE_UPDATE_AVAILABLE=1: update shutdown completed; skipping quitAndInstall().',
      );
      app.exit();
      return;
    }

    readyToExit = true;
    autoUpdater.quitAndInstall(false, true);
    return;
  }

  // In macOS, there is a distinction between "close" and "quit".
  if (quitting) {
    app.exit();
  } else {
    win?.close();
  }
});

ipcMain.handle(IpcRendererChannels.DownloadUpdate, async () => {
  if (updateDownloaded) {
    sendPendingUpdateState();
    return;
  }

  if (!updateAvailable || updateDownloadInProgress) {
    return;
  }

  if (fakeUpdateMode) {
    updateDownloadInProgress = true;
    didReportUpdateError = false;
    sendToRenderer(IpcMainChannels.UpdateDownloadStarted);
    simulateFakeUpdateDownload();
    return;
  }

  // MacOS requires code-signing in order for auto-update to work.
  // Since we don't code sign, just send the user to the download URL.
  if (isMac) {
    shell.openExternal(import.meta.env.VITE_DOWNLOAD_URL);
    return;
  }

  updateDownloadInProgress = true;
  didReportUpdateError = false;
  sendToRenderer(IpcMainChannels.UpdateDownloadStarted);

  try {
    autoUpdater.autoInstallOnAppQuit = true;
    await autoUpdater.downloadUpdate();
  } catch (error) {
    updateDownloadInProgress = false;
    didReportUpdateError = true;

    sendToRenderer(IpcMainChannels.UpdateError, {
      message:
        error instanceof Error ? error.message : 'Unable to download update.',
    });
  }
});

ipcMain.handle(IpcRendererChannels.RestartToInstallUpdate, async () => {
  if (!updateDownloaded) {
    return;
  }

  pendingUpdateInstall = true;
  win?.webContents.send(IpcMainChannels.CloseApplication);
});

ipcMain.handle(IpcRendererChannels.CancelExit, async () => {
  quitting = false;
  pendingUpdateInstall = false;
});

ipcMain.handle(
  IpcRendererChannels.ShowMessageBox,
  async (event, args: ShowMessageBoxArgs) => {
    return await dialog.showMessageBox(win!, {
      type: args.type,
      title: args.title,
      message: args.message,
      detail: args.detail,
      buttons: args.buttons,
    });
  },
);

ipcMain.handle(IpcRendererChannels.GetMcpLaunchConfiguration, () => ({
  command:
    app.isPackaged && process.platform === 'linux'
      ? process.env.APPIMAGE || process.execPath
      : process.execPath,
  args: [
    ...(process.platform === 'win32'
      ? [
          app.isPackaged
            ? path.join(process.resourcesPath, 'mcp', 'stdio-launcher.mjs')
            : path.join(app.getAppPath(), 'electron/mcp/stdio-launcher.mjs'),
        ]
      : []),
    ...(app.isPackaged ? [] : [app.getAppPath()]),
    '--mcp',
  ],
  ...(process.platform === 'win32'
    ? { env: { ELECTRON_RUN_AS_NODE: '1' } }
    : {}),
}));

ipcMain.handle(IpcRendererChannels.ShowItemInFolder, async (event, path) => {
  shell.showItemInFolder(path);
});

ipcMain.handle(
  IpcRendererChannels.SaveWorkspace,
  async (event, args: SaveWorkspaceArgs) => {
    return await saveWorkspace(args);
  },
);

ipcMain.handle(
  IpcRendererChannels.SaveWorkspaceAs,
  async (event, args: SaveWorkspaceAsArgs) => {
    return await saveWorkspaceAs(args);
  },
);

ipcMain.handle(
  IpcRendererChannels.ExportWorkspaceAsPdf,
  async (event, args: ExportWorkspaceAsPdfArgs) => {
    return await exportWorkspaceAsPdf(args);
  },
);

ipcMain.handle(
  IpcRendererChannels.ExportWorkspaceAsHtml,
  async (event, args: ExportWorkspaceAsHtmlArgs) => {
    return await exportWorkspaceAsHtml(args);
  },
);

ipcMain.handle(
  IpcRendererChannels.ExportWorkspaceAsMusicXml,
  async (event, args: ExportWorkspaceAsMusicXmlArgs) => {
    return await exportWorkspaceAsMusicXml(args);
  },
);

ipcMain.handle(
  IpcRendererChannels.ExportWorkspaceAsLatex,
  async (event, args: ExportWorkspaceAsLatexArgs) => {
    return await exportWorkspaceAsLatex(args);
  },
);

ipcMain.handle(
  IpcRendererChannels.ExportWorkspaceAsImage,
  async (event, args: ExportWorkspaceAsImageArgs) => {
    return await exportWorkspaceAsImage(args);
  },
);

ipcMain.handle(
  IpcRendererChannels.ExportSnapshotAsPng,
  async (_event, args: ExportSnapshotAsPngArgs) => exportSnapshotAsPng(args),
);

ipcMain.handle(
  IpcRendererChannels.ExportPageAsImage,
  async (event, args: ExportPageAsImageArgs) => {
    return await exportPageAsImage(args);
  },
);

ipcMain.handle(
  IpcRendererChannels.PrintWorkspace,
  async (event, args: PrintWorkspaceArgs) => {
    return await printWorkspace(args);
  },
);

ipcMain.handle(IpcRendererChannels.OpenWorkspaceFromArgv, () =>
  openFiles(pendingWindowFiles.splice(0)),
);

ipcMain.handle(
  IpcRendererChannels.Paste,
  async (): Promise<ClipboardReplyArgs> => {
    try {
      if (!win) {
        return {
          success: false,
        };
      }

      await win.webContents.paste();
      return { success: true };
    } catch (error) {
      console.error(error);
      return {
        success: false,
        errorMessage: getErrorMessage(error),
      };
    }
  },
);

ipcMain.handle(
  IpcRendererChannels.ListRecoveryCandidates,
  async (): Promise<ListRecoveryCandidatesReplyArgs> => {
    return await recoveryStore.listRecoveryCandidates();
  },
);

ipcMain.handle(
  IpcRendererChannels.SaveRecoverySnapshot,
  async (event, snapshot: RecoverySnapshotArgs) => {
    return await recoveryStore.saveRecoverySnapshot(snapshot);
  },
);

ipcMain.handle(
  IpcRendererChannels.DiscardRecoverySnapshot,
  async (event, workspaceId: string) => {
    return await recoveryStore.discardRecoverySnapshot(workspaceId);
  },
);

ipcMain.handle(
  IpcRendererChannels.DiscardRecoverySnapshots,
  async (
    event,
    recoveryIds: string[],
  ): Promise<DiscardRecoverySnapshotsReplyArgs> => {
    return await recoveryStore.discardRecoverySnapshots(recoveryIds);
  },
);

function launchEditorFromMcp(filePath?: string) {
  // Launch Services can route a Finder open to the hidden worker because it
  // shares the editor's app bundle. Start the executable directly so the
  // interactive instance can handle it through the normal single-instance lock.
  const child = spawn(
    process.execPath,
    [
      ...(app.isPackaged ? [] : [app.getAppPath()]),
      ...(process.argv.includes('--no-update') ? ['--no-update'] : []),
      ...(filePath === undefined ? [] : [filePath]),
    ],
    { detached: true, stdio: 'ignore' },
  );
  child.on('error', console.error);
  child.unref();
}

// macOS-only
// This is called in two cases:
// 1. The app is already running and the user opens a file
// 2. The app is not running and the user opens a file.
// If the app isn't loaded yet, then save the path and wait for the web app
// to tell us it's ready to load the file via the OpenWorkspaceFromArgv channel
app.on('open-file', async (event, path) => {
  if (headless) {
    event.preventDefault();
    launchEditorFromMcp(path);
    return;
  }
  if (!app.isReady()) {
    pendingWindowFiles.push(path);
    return;
  }
  await editorOperationQueue.run(async () => {
    try {
      if (!loaded) {
        pendingWindowFiles.push(path);
      }
      if (!win) {
        createWindow();
      } else if (loaded) {
        const openedFile = await openFile(path);
        const result = {
          data: openedFile.data,
          filePath: path,
          sourceMtimeMs: openedFile.sourceMtimeMs,
          sourceSize: openedFile.sourceSize,
          success: true,
        };

        if (!win) {
          createWindow();
        }

        win?.webContents.send(IpcMainChannels.FileMenuOpenScore, result);

        win?.show();
      }
    } catch (error) {
      console.error(error);

      if (error instanceof Error) {
        dialog.showMessageBox(win!, {
          type: 'error',
          title: 'Open failed',
          message: error.message,
        });
      }
    }
  });
});

app.on(
  'second-instance',
  async (event, argv, workingDirectory, additionalData: any) => {
    if (headless) {
      return;
    }
    await editorOperationQueue.run(async () => {
      const files = filesFromArgs((additionalData as SecondInstanceData).argv);
      if (isMac && !win) {
        // The replacement renderer reads these arguments during startup,
        // before it is ready to receive file-open events.
        pendingWindowFiles.push(...files);
        await createWindow();
        app.focus({ steal: true });
        return;
      }
      const results = await openFiles(files);

      if (loaded) {
        results.files
          .filter((x) => x.success)
          .forEach((x) =>
            win?.webContents.send(IpcMainChannels.FileMenuOpenScore, x),
          );

        if (isMac) {
          if (win?.isMinimized()) {
            win.restore();
          }
          app.focus({ steal: true });
        }
        win?.show();
      } else {
        win?.webContents.once('did-finish-load', () => {
          results.files
            .filter((x) => x.success)
            .forEach((x) =>
              win?.webContents.send(IpcMainChannels.FileMenuOpenScore, x),
            );
        });
      }
    });
  },
);

// Quit when all windows are closed.
app.on('window-all-closed', () => {
  // On macOS it is common for applications and their menu bar
  // to stay active until the user quits explicitly with Cmd + Q
  if (!headless && !isMac) {
    app.quit();
  }
});

app.on('before-quit', () => {
  quitting = true;
});

let automationClosed = false;
app.on('will-quit', (event) => {
  if (!automationClosed) {
    event.preventDefault();
    void automation
      .close()
      .catch(console.error)
      .finally(() => {
        automationClosed = true;
        app.quit();
      });
  }
});

if (headless && isMac) {
  app.on('activate', () => launchEditorFromMcp());
} else if (!headless) {
  app.on('activate', () => {
    // On macOS it's common to re-create a window in the app when the
    // dock icon is clicked and there are no other windows open.
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
}

const automation = installAutomation({
  headless,
  isMac,
  normalUserData,
  // The launcher removes its profile after Chromium has fully exited.
  privateProfile: launcherProfile ? null : privateProfile,
  preload,
  getDevServerUrl: () => url,
  setWindow(window) {
    win = window;
  },
  runExclusive: (operation) => editorOperationQueue.run(operation),
  async withFileLock(operation) {
    if (saving) {
      throw editorBusyError({ reason: 'native_save' });
    }
    saving = true;
    try {
      return await operation();
    } finally {
      saving = false;
    }
  },
  printPdf: (args, signal) =>
    renderWorkspacePdfSnapshot(args, undefined, signal),
});

// This method will be called when Electron has finished
// initialization and is ready to create browser windows.
// Some APIs can only be used after this event occurs.
app.on('ready', async () => {
  await editorOperationQueue.run(async () => {
    // Load the persisted store first so the user's chosen language (if any)
    // is honored when we initialize i18next and build the native menu.
    await loadStore();

    await initializeI18n({
      lng: resolveLanguagePreference(store.language, app.getLocale()),
    });

    if (headless) {
      await automation.start();
      return;
    }
    setupAutoUpdater();
    await automation.start();
    if (!win) {
      await createWindow();
    }
  });
});

// Exit cleanly on request from parent process in development mode.
if (isDevelopment && !headless) {
  if (process.platform === 'win32') {
    process.on('message', (data) => {
      if (data === 'graceful-exit') {
        app.quit();
      }
    });
  } else {
    process.on('SIGTERM', () => {
      app.quit();
    });
  }
}
