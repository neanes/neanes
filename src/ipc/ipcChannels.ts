import type { MeasureDisplayOption } from '@/models/MeasureDisplay';
import type { PageSize } from '@/models/PageSetup';
import type { Score } from '@/models/save/v1/Score';
import type { ZoomFitMode } from '@/models/Workspace';
import type { WorkspacePaneId } from '@/models/WorkspacePane';
import type {
  PngRenderOptions,
  ScoreRenderSnapshot,
} from '@/services/rendering/scoreRenderSnapshot';

export enum IpcMainChannels {
  ExportRendererSnapshot = 'ExportRendererSnapshot',
  PrintWorkspacePrepared = 'PrintWorkspacePrepared',
  // Automation-only bridge; names stay centralized for preload validation.
  AutomationRequest = 'AutomationRequest',
  AutomationReset = 'AutomationReset',
  UpdateAvailable = 'UpdateAvailable',
  UpdateDownloadStarted = 'UpdateDownloadStarted',
  UpdateDownloadProgress = 'UpdateDownloadProgress',
  UpdateDownloaded = 'UpdateDownloaded',
  UpdateError = 'UpdateError',

  FileMenuNewScore = 'FileMenuNewScore',
  FileMenuOpenScore = 'FileMenuOpenScore',
  FileMenuPrint = 'FileMenuPrint',
  FileMenuSave = 'FileMenuSave',
  FileMenuSaveAs = 'FileMenuSaveAs',
  FileMenuImportOcr = 'FileMenuImportOcr',
  FileMenuExportAsPdf = 'FileMenuExportAsPdf',
  FileMenuExportAsHtml = 'FileMenuExportAsHtml',
  FileMenuExportAsMusicXml = 'FileMenuExportAsMusicXml',
  FileMenuExportAsLatex = 'FileMenuExportAsLatex',
  FileMenuExportAsImage = 'FileMenuExportAsImage',

  FileMenuPageSetup = 'FileMenuPageSetup',
  FileMenuParagraphStyles = 'FileMenuParagraphStyles',
  FileMenuInitialMartyriaStyles = 'FileMenuInitialMartyriaStyles',
  FileMenuDocumentProperties = 'FileMenuDocumentProperties',

  FileMenuUndo = 'FileMenuUndo',
  FileMenuRedo = 'FileMenuRedo',

  FileMenuCut = 'FileMenuCut',
  FileMenuCopy = 'FileMenuCopy',
  FileMenuCopyAsHtml = 'FileMenuCopyAsHtml',
  FileMenuCopyFormat = 'FileMenuCopyFormat',
  FileMenuPaste = 'FileMenuPaste',
  FileMenuPasteWithLyrics = 'FileMenuPasteWithLyrics',
  FileMenuPasteFormat = 'FileMenuPasteFormat',

  FileMenuSelectAll = 'FileMenuSelectAll',

  FileMenuFind = 'FileMenuFind',
  FileMenuGoToStart = 'FileMenuGoToStart',
  FileMenuGoToEnd = 'FileMenuGoToEnd',
  FileMenuGoToNextMeasureWarning = 'FileMenuGoToNextMeasureWarning',

  FileMenuWindowPreviousTab = 'FileMenuWindowPreviousTab',
  FileMenuWindowNextTab = 'FileMenuWindowNextTab',

  FileMenuViewPaneVisibility = 'FileMenuViewPaneVisibility',
  FileMenuViewStatusBarVisibility = 'FileMenuViewStatusBarVisibility',
  FileMenuViewMeasureDisplay = 'FileMenuViewMeasureDisplay',
  FileMenuViewResetLayout = 'FileMenuViewResetLayout',
  FileMenuViewZoom = 'FileMenuViewZoom',

  FileMenuPreferences = 'FileMenuPreferences',
  OpenAboutDialog = 'OpenAboutDialog',
  OpenMcpSetupDialog = 'OpenMcpSetupDialog',

  FileMenuInsertAnnotation = 'FileMenuInsertAnnotation',
  FileMenuInsertAlternateLine = 'FileMenuInsertAlternateLine',
  FileMenuInsertTextBox = 'FileMenuInsertTextBox',
  FileMenuInsertRichTextBox = 'FileMenuInsertRichTextBox',
  FileMenuInsertModeKey = 'FileMenuInsertModeKey',
  FileMenuInsertBar = 'FileMenuInsertBar',
  FileMenuInsertSubdivision = 'FileMenuInsertSubdivision',
  FileMenuInsertBarBefore = 'FileMenuInsertBarBefore',
  FileMenuInsertSubdivisionBefore = 'FileMenuInsertSubdivisionBefore',
  FileMenuInsertDropCapBefore = 'FileMenuInsertDropCapBefore',
  FileMenuInsertDropCapAfter = 'FileMenuInsertDropCapAfter',
  FileMenuInsertImage = 'FileMenuInsertImage',

  FileMenuInsertHeader = 'FileMenuInsertHeader',
  FileMenuInsertFooter = 'FileMenuInsertFooter',

  FileMenuEditCopyElementLink = 'FileMenuEditCopyElementLink',

  FileMenuGenerateTestFile = 'GenerateTestFile',

  CloseWorkspaces = 'CloseWorkspaces',

  CloseApplication = 'CloseApplication',
}

export interface McpLaunchConfiguration {
  command: string;
  args: string[];
  env?: Record<string, string>;
}

export enum IpcRendererChannels {
  GetMcpLaunchConfiguration = 'GetMcpLaunchConfiguration',
  ExportSnapshotAsPng = 'ExportSnapshotAsPng',
  ExportRendererImage = 'ExportRendererImage',
  ExportRendererPdfBatch = 'ExportRendererPdfBatch',
  ExportRendererProgress = 'ExportRendererProgress',
  ExportRendererReady = 'ExportRendererReady',
  ExportRendererResult = 'ExportRendererResult',
  // Automation-only bridge; implemented under src/automation/ and main/automation/.
  AutomationReady = 'AutomationReady',
  AutomationAuthorizeRequest = 'AutomationAuthorizeRequest',
  AutomationReply = 'AutomationReply',
  AutomationPlanBatch = 'AutomationPlanBatch',
  AutomationReadScore = 'AutomationReadScore',
  AutomationWriteScore = 'AutomationWriteScore',
  AutomationExportPdf = 'AutomationExportPdf',
  AutomationReadImage = 'AutomationReadImage',
  AutomationExportImage = 'AutomationExportImage',
  AutomationPreviewPage = 'AutomationPreviewPage',
  DownloadUpdate = 'DownloadUpdate',
  RestartToInstallUpdate = 'RestartToInstallUpdate',

  SetCanUndo = 'SetCanUndo',
  SetCanRedo = 'SetCanRedo',
  SetDeveloperPaneEnabled = 'SetDeveloperPaneEnabled',
  SetCopyElementLinkEnabled = 'SetCopyElementLinkEnabled',
  SetInsertBarEnabled = 'SetInsertBarEnabled',
  SetInsertBarBeforeEnabled = 'SetInsertBarBeforeEnabled',
  SetInsertSubdivisionEnabled = 'SetInsertSubdivisionEnabled',
  SetWorkspaceTabNavigationEnabled = 'SetWorkspaceTabNavigationEnabled',
  SetWorkspacePaneVisibility = 'SetWorkspacePaneVisibility',
  SetStatusBarVisibility = 'SetStatusBarVisibility',
  SetMeasureDisplay = 'SetMeasureDisplay',
  SetWorkspaceZoomState = 'SetWorkspaceZoomState',

  ShowMessageBox = 'ShowMessageBox',
  ShowItemInFolder = 'ShowItemInFolder',

  SaveWorkspace = 'SaveWorkspace',
  SaveWorkspaceAs = 'SaveWorkspaceAs',
  ExportWorkspaceAsPdf = 'ExportWorkspaceAsPdf',
  ExportWorkspaceAsHtml = 'ExportWorkspaceAsHtml',
  ExportWorkspaceAsMusicXml = 'ExportWorkspaceAsMusicXml',
  ExportWorkspaceAsLatex = 'ExportWorkspaceAsLatex',
  ExportWorkspaceAsImage = 'ExportWorkspaceAsImage',
  ExportPageAsImage = 'ExportPageAsImage',
  PrintWorkspace = 'PrintWorkspace',
  OpenWorkspaceFromArgv = 'OpenWorkspaceFromArgv',
  OpenScoreDialog = 'OpenScoreDialog',
  OpenImageDialog = 'OpenImageDialog',

  ReportSilentOpenFailure = 'ReportSilentOpenFailure',
  ExitApplication = 'ExitApplication',
  CancelExit = 'CancelExit',

  Paste = 'Paste',

  SetLanguage = 'SetLanguage',
  ListRecoveryCandidates = 'ListRecoveryCandidates',
  SaveRecoverySnapshot = 'SaveRecoverySnapshot',
  DiscardRecoverySnapshot = 'DiscardRecoverySnapshot',
  DiscardRecoverySnapshots = 'DiscardRecoverySnapshots',
}

export interface FileMenuOpenScoreArgs {
  data: string;
  filePath: string;
  sourceMtimeMs?: number | null;
  sourceSize?: number | null;
  success: boolean;
  errorMessage?: string;
}

export interface SilentOpenFailure {
  filePath: string;
  errorMessage?: string;
}

export interface OpenWorkspaceFromArgvArgs {
  files: FileMenuOpenScoreArgs[];
  silentPdf?: boolean;
  silentHtml?: boolean;
  silentLatex?: boolean;
  silentLatexIncludeModeKeys?: boolean;
  silentLatexIncludeTextBoxes?: boolean;
}

export interface FileMenuOpenImageArgs {
  data: string;
  imageWidth: number;
  imageHeight: number;
  filePath: string;
  success: boolean;
}

export interface UpdateAvailableArgs {
  version?: string;
}

export interface UpdateDownloadProgressArgs {
  percent: number;
  transferred: number;
  total: number;
}

export interface UpdateErrorArgs {
  message: string;
}

export interface FileMenuImportOcrArgs {
  data: string;
  filePath: string;
  success: boolean;
}

export interface ShowMessageBoxArgs {
  type?: 'none' | 'info' | 'error' | 'question' | 'warning';
  title?: string;
  message: string;
  detail?: string;
  buttons?: string[];
}

export interface ShowMessageBoxReplyArgs {
  /**
   * The index of the clicked button.
   */
  response: number;
  /**
   * The checked state of the checkbox if `checkboxLabel` was set. Otherwise `false`.
   */
  checkboxChecked: boolean;
}

export interface FileMenuInsertTextboxArgs {
  inline: boolean;
}

export interface FileMenuViewPaneVisibilityArgs {
  paneId: WorkspacePaneId;
  visible?: boolean;
}

export interface FileMenuViewStatusBarVisibilityArgs {
  visible?: boolean;
}

export interface FileMenuViewMeasureDisplayArgs {
  option: MeasureDisplayOption;
  visible?: boolean;
}

export type FileMenuViewZoomArgs =
  | {
      type: 'zoom-in' | 'zoom-out' | 'actual-size';
    }
  | {
      type: 'fit';
      mode: ZoomFitMode;
    };

export interface WorkspaceZoomState {
  zoom: number;
  zoomFitMode: ZoomFitMode | null;
}

export interface SaveWorkspaceArgs {
  filePath: string;
  data: Score;
}

export interface SaveWorkspaceAsArgs {
  filePath: string | null;
  tempFileName: string;
  data: Score;
}

export interface SaveWorkspaceAsReplyArgs {
  filePath: string;
  sourceMtimeMs?: number | null;
  sourceSize?: number | null;
  success: boolean;
  canceled?: boolean;
  errorMessage?: string;
}

export interface SaveWorkspaceReplyArgs {
  sourceMtimeMs?: number | null;
  sourceSize?: number | null;
  success: boolean;
  canceled?: boolean;
  errorMessage?: string;
}

export interface ExportWorkspaceReplyArgs {
  success: boolean;
  canceled?: boolean;
  filePath?: string;
  errorMessage?: string;
}

export interface ExportWorkspaceAsPdfArgs {
  snapshot: ScoreRenderSnapshot;
  filePath: string | null;
  tempFileName: string;
  pageSize: PageSize;
  pageWidthInches: number;
  pageHeightInches: number;
  landscape: boolean;
}

export interface ExportWorkspaceAsHtmlArgs {
  filePath: string | null;
  tempFileName: string;
  data: string;
}

export interface ExportWorkspaceAsMusicXmlArgs {
  filePath: string | null;
  tempFileName: string;
  data: string;
  compressed: boolean;
  openFolder: boolean;
}

export interface ExportWorkspaceAsLatexArgs {
  filePath: string | null;
  tempFileName: string;
  data: string | null;
}

export interface ExportSnapshotAsPngArgs {
  snapshot: ScoreRenderSnapshot;
  filePath: string;
  options: PngRenderOptions;
}

export interface ExportSnapshotAsPngReplyArgs {
  exportedPageCount: number;
  firstExportedPagePath: string;
}

export interface ExportWorkspaceAsImageArgs {
  filePath: string | null;
  tempFileName: string;
  imageFormat: 'svg' | 'png';
}

export interface ExportWorkspaceAsImageReplyArgs {
  filePath: string;
  success: boolean;
  canceled?: boolean;
  errorMessage?: string;
}

export interface ExportPageAsImageArgs {
  filePath: string;
  data: string;
}

export interface ExportPageAsImageReplyArgs {
  success: boolean;
  canceled?: boolean;
  skipped?: boolean;
  errorMessage?: string;
}

export interface ClipboardReplyArgs {
  success: boolean;
  errorMessage?: string;
}

export interface RecoverySnapshotArgs {
  workspaceId: string;
  filePath: string | null;
  tempFileName: string;
  hasUnsavedChanges: boolean;
  preserveCurrentSnapshot?: boolean;
  score: string;
  sourceMtimeMs: number | null;
  sourceSize: number | null;
}

export interface RecoveryCandidateArgs {
  recoveryId: string;
  workspaceId: string;
  filePath: string | null;
  tempFileName: string;
  hasUnsavedChanges: boolean;
  score: string;
  updatedAt: number;
  sourceMtimeMs: number | null;
  sourceSize: number | null;
  sourceExists: boolean;
  sourceMatches: boolean;
  isUntitled: boolean;
  recordKind: 'current' | 'previous';
}

export interface SaveRecoverySnapshotReplyArgs {
  success: boolean;
  errorMessage?: string;
}

export interface DiscardRecoverySnapshotReplyArgs {
  success: boolean;
  errorMessage?: string;
}

export interface DiscardRecoverySnapshotsReplyArgs {
  success: boolean;
  errorMessage?: string;
}

export interface ListRecoveryCandidatesReplyArgs {
  candidates: RecoveryCandidateArgs[];
}

export interface PrintWorkspaceArgs {
  snapshot: ScoreRenderSnapshot;
  pageSize: PageSize;
  pageWidthInches: number;
  pageHeightInches: number;
  landscape: boolean;
}

export enum CloseWorkspacesDisposition {
  SELF,
  OTHERS,
  LEFT,
  RIGHT,
}

export interface CloseWorkspacesArgs {
  disposition: CloseWorkspacesDisposition;
  workspaceId?: string;
}
