import type {
  ClipboardReplyArgs,
  DiscardRecoverySnapshotReplyArgs,
  DiscardRecoverySnapshotsReplyArgs,
  ExportPageAsImageReplyArgs,
  ExportSnapshotAsPngArgs,
  ExportSnapshotAsPngReplyArgs,
  ExportWorkspaceAsImageReplyArgs,
  ExportWorkspaceReplyArgs,
  ListRecoveryCandidatesReplyArgs,
  McpLaunchConfiguration,
  OpenWorkspaceFromArgvArgs,
  RecoverySnapshotArgs,
  SaveRecoverySnapshotReplyArgs,
  SaveWorkspaceAsReplyArgs,
  SaveWorkspaceReplyArgs,
  ShowMessageBoxArgs,
  ShowMessageBoxReplyArgs,
  SilentOpenFailure,
} from '@/ipc/ipcChannels';
import type { Score as SavedScore } from '@/models/save/v1/Score';
import type { Workspace } from '@/models/Workspace';
import type { ScoreRenderSnapshot } from '@/services/rendering/scoreRenderSnapshot';

export interface IIpcService {
  getMcpLaunchConfiguration(): Promise<McpLaunchConfiguration | null>;

  saveWorkspace(
    workspace: Workspace,
    data?: SavedScore,
  ): Promise<SaveWorkspaceReplyArgs>;

  saveWorkspaceAs(
    workspace: Workspace,
    data?: SavedScore,
  ): Promise<SaveWorkspaceAsReplyArgs>;

  exportWorkspaceAsPdf(
    workspace: Workspace,
    snapshot: ScoreRenderSnapshot,
  ): Promise<ExportWorkspaceReplyArgs>;

  exportWorkspaceAsHtml(
    workspace: Workspace,
    data: string,
  ): Promise<ExportWorkspaceReplyArgs>;

  exportWorkspaceAsMusicXml(
    workspace: Workspace,
    data: string,
    compressed: boolean,
    openFolder: boolean,
  ): Promise<ExportWorkspaceReplyArgs>;

  exportWorkspaceAsLatex(
    workspace: Workspace,
    data: string | null,
  ): Promise<ExportWorkspaceReplyArgs>;

  exportWorkspaceAsImage(
    workspace: Workspace,
    imageFormat: 'png' | 'svg',
  ): Promise<ExportWorkspaceAsImageReplyArgs>;

  exportPageAsImage(
    fileName: string,
    data: string,
  ): Promise<ExportPageAsImageReplyArgs>;

  exportSnapshotAsPng(
    args: ExportSnapshotAsPngArgs,
  ): Promise<ExportSnapshotAsPngReplyArgs>;

  printWorkspace(
    workspace: Workspace,
    snapshot: ScoreRenderSnapshot,
  ): Promise<void>;

  openWorkspaceFromArgv(): Promise<OpenWorkspaceFromArgvArgs>;

  listRecoveryCandidates(): Promise<ListRecoveryCandidatesReplyArgs>;

  saveRecoverySnapshot(
    snapshot: RecoverySnapshotArgs,
  ): Promise<SaveRecoverySnapshotReplyArgs>;

  discardRecoverySnapshot(
    workspaceId: string,
  ): Promise<DiscardRecoverySnapshotReplyArgs>;

  discardRecoverySnapshots(
    recoveryIds: string[],
  ): Promise<DiscardRecoverySnapshotsReplyArgs>;

  showMessageBox(args: ShowMessageBoxArgs): Promise<ShowMessageBoxReplyArgs>;

  showItemInFolder(path: string): Promise<void>;

  isShowItemInFolderSupported(): boolean;

  isShowMessageBoxSupported(): boolean;

  reportSilentOpenFailure(failure: SilentOpenFailure): Promise<void>;
  exitApplication(): Promise<void>;

  cancelExit(): Promise<void>;

  paste(): Promise<ClipboardReplyArgs>;
}
