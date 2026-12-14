<script setup lang="ts">
import 'vue3-tabs-chrome/dist/vue3-tabs-chrome.css';

import {
  PhArrowLineLeft,
  PhArrowLineRight,
  PhWarning,
  PhX,
  PhXCircle,
} from '@phosphor-icons/vue';
import type { Editor } from 'ckeditor5';
import { getFontEmbedCSS, toPng } from 'html-to-image';
import i18next from 'i18next';
import { useTranslation } from 'i18next-vue';
import { debounce, throttle } from 'throttle-debounce';
import {
  computed,
  type CSSProperties,
  nextTick,
  onBeforeUnmount,
  onMounted,
  provide,
  reactive,
  ref,
  shallowRef,
  type StyleValue,
  toRaw,
  useTemplateRef,
  watch,
} from 'vue';
import { toast } from 'vue-sonner';
import type { Tab } from 'vue3-tabs-chrome';
import Vue3TabsChrome from 'vue3-tabs-chrome';

import WorkspacePageMeasurement from '@/automation/components/WorkspacePageMeasurement.vue';
import WorkspaceTextBoxMeasurement from '@/automation/components/WorkspaceTextBoxMeasurement.vue';
import { useEditorDocumentAutomation } from '@/automation/renderer/useEditorDocumentAutomation';
import {
  useTextBoxMeasurement,
  useWorkspaceMeasurements,
} from '@/automation/renderer/useWorkspaceMeasurements';
import { INSERT_MODE_KEY_COMMAND } from '@/ckeditor-plugins/insertmodekey/insertmodekeycommand';
import { UPDATE_MODE_KEY_ATTRIBUTES_COMMAND } from '@/ckeditor-plugins/insertmodekey/updatemodekeyattributescommand';
import AboutDialog from '@/components/AboutDialog.vue';
import DeveloperPane from '@/components/DeveloperPane.vue';
import DocumentPropertiesDialog from '@/components/DocumentPropertiesDialog.vue';
import type DropCap from '@/components/DropCap.vue';
import EditorPreferencesDialog from '@/components/EditorPreferencesDialog.vue';
import type {
  ExportAsLatexSettings,
  ExportAsMusicXmlSettings,
  ExportAsPngSettings,
} from '@/components/ExportDialog.types';
import { ExportFormat } from '@/components/ExportDialog.types';
import ExportDialog from '@/components/ExportDialog.vue';
import FileMenuBar from '@/components/FileMenuBar.vue';
import FootnoteContextMenu from '@/components/FootnoteContextMenu.vue';
import FootnotePropertiesDialog from '@/components/FootnotePropertiesDialog.vue';
import InitialMartyriaStylesDialog from '@/components/InitialMartyriaStylesDialog.vue';
import LyricsPane from '@/components/LyricsPane.vue';
import McpSetupDialog from '@/components/McpSetupDialog.vue';
import ModeKeyDialog from '@/components/ModeKeyDialog.vue';
import NeumeComboSelector from '@/components/NeumeComboSelector.vue';
import NeumeSelector from '@/components/NeumeSelector.vue';
import PageSetupDialog from '@/components/PageSetupDialog.vue';
import ParagraphStylesDialog from '@/components/ParagraphStylesDialog.vue';
import PlaybackSettingsDialog from '@/components/PlaybackSettingsDialog.vue';
import type { InspectorContext } from '@/components/properties/InspectorContext';
import PropertiesPane from '@/components/properties/PropertiesPane.vue';
import RecoveryDialog from '@/components/RecoveryDialog.vue';
import RichTextToolbar from '@/components/RichTextToolbar.vue';
import type {
  BarWarningView,
  InsertionCaret,
  MeasureFeedbackView,
  ScorePageHandlers,
} from '@/components/ScorePageContent.types';
import ScorePageContent from '@/components/ScorePageContent.vue';
import SearchText from '@/components/SearchText.vue';
import SyllablePositioningDialog from '@/components/SyllablePositioningDialog.vue';
import TextBox from '@/components/TextBox.vue';
import ToolbarDropCap from '@/components/ToolbarDropCap.vue';
import ToolbarLyrics from '@/components/ToolbarLyrics.vue';
import ToolbarMain from '@/components/ToolbarMain.vue';
import ToolbarMartyria from '@/components/ToolbarMartyria.vue';
import ToolbarModeKey from '@/components/ToolbarModeKey.vue';
import ToolbarNeume from '@/components/ToolbarNeume.vue';
import ToolbarTextBox from '@/components/ToolbarTextBox.vue';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ButtonGroup, ButtonGroupText } from '@/components/ui/button-group';
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger,
} from '@/components/ui/context-menu';
import { Spinner } from '@/components/ui/spinner';
import WorkspaceDockLayout from '@/components/WorkspaceDockLayout.vue';
import { useEditorServices } from '@/composables/useEditorServices';
import { useFootnoteProperties } from '@/composables/useFootnoteProperties';
import {
  type LiveLayoutTrial,
  useLiveWorkspaceLayout,
} from '@/composables/useLiveWorkspaceLayout';
import { useNeumeCombinations } from '@/composables/useNeumeCombinations';
import { useResizeObserver } from '@/composables/useResizeObserver';
import {
  clearActiveEditor,
  focusLastActiveEditorForOwner,
  isActiveEditorForOwner,
  useActiveEditorForOwner,
} from '@/composables/useRichTextEditorRegistry';
import { useRichTextFootnotes } from '@/composables/useRichTextFootnotes';
import { useScoreRendering } from '@/composables/useScoreRendering';
import { useStaffEditingContext } from '@/composables/useStaffEditingContext';
import { useStaffLyrics } from '@/composables/useStaffLyrics';
import { EventBus } from '@/eventBus';
import { resolveLanguagePreference } from '@/i18n';
import { editorPreferencesKey } from '@/injectionKeys';
import type {
  CloseWorkspacesArgs,
  ExportWorkspaceAsImageReplyArgs,
  ExportWorkspaceReplyArgs,
  FileMenuImportOcrArgs,
  FileMenuInsertTextboxArgs,
  FileMenuOpenImageArgs,
  FileMenuOpenScoreArgs,
  FileMenuViewMeasuresVisibilityArgs,
  FileMenuViewPaneVisibilityArgs,
  FileMenuViewStatusBarVisibilityArgs,
  FileMenuViewUnprintedBarsVisibilityArgs,
  FileMenuViewZoomArgs,
  RecoveryCandidateArgs,
  RecoverySnapshotArgs,
  ShowMessageBoxReplyArgs,
  WorkspaceZoomState,
} from '@/ipc/ipcChannels';
import {
  CloseWorkspacesDisposition,
  IpcMainChannels,
  IpcRendererChannels,
} from '@/ipc/ipcChannels';
import {
  BarRole,
  barsArePrinted,
  barTypesAreChosen,
  measuresAreMarked,
} from '@/models/Bar';
import type { EditorPaneLayout } from '@/models/EditorEnvironment';
import {
  DEFAULT_PANE_ACCORDION_STATE,
  EditorEnvironment,
} from '@/models/EditorEnvironment';
import {
  EditorPreferences,
  type ScoreOverlaySettings,
} from '@/models/EditorPreferences';
import type { LineBreakType, ScoreElement } from '@/models/Element';
import {
  AlternateLineElement,
  AnnotationElement,
  canKeepWithNext,
  DropCapElement,
  ElementType,
  FootnoteAnchorElement,
  ImageBoxElement,
  MartyriaElement,
  ModeKeyElement,
  NoteElement,
  RICH_TEXT_BOX_CONTENT_KEYS,
  RichTextBoxElement,
  TempoElement,
  TextBoxElement,
} from '@/models/Element';
import { EntryMode } from '@/models/EntryMode';
import type { Footnote } from '@/models/Footnote';
import type { InitialMartyriaStyle } from '@/models/InitialMartyriaStyle';
import type {
  ElementOverlayBox,
  ElementOverlayDiagnostics,
} from '@/models/LayoutDiagnostics';
import { modeKeyTemplateFields, modeKeyTemplates } from '@/models/ModeKeys';
import type { NeumeCombination } from '@/models/NeumeCommonCombinations';
import { getNoteLabelSelector } from '@/models/NeumeI18nMappings';
import {
  areVocalExpressionsEquivalent,
  getSecondaryGorgonNeume,
  getSecondaryNeume,
  onlyTakesBottomKlasma,
  onlyTakesTopGorgon,
  onlyTakesTopKlasma,
} from '@/models/NeumeReplacements';
import type {
  Fthora,
  Ison,
  MeasureBar,
  MeasureNumber,
  Note,
  TempoSign,
  Tie,
} from '@/models/Neumes';
import {
  Accidental,
  GorgonNeume,
  NeumeSelection,
  QuantitativeNeume,
  TimeNeume,
  VocalExpressionNeume,
} from '@/models/Neumes';
import type { Page } from '@/models/Page';
import { PageSetup } from '@/models/PageSetup';
import type {
  ParagraphStyle,
  ResolvedParagraphStyle,
} from '@/models/ParagraphStyle';
import {
  BUILT_IN_PARAGRAPH_STYLE_IDS,
  getTextBoxParagraphStyleFallbackId,
  resolveParagraphStyle,
} from '@/models/ParagraphStyle';
import type { PageSetup as PageSetup_v1 } from '@/models/save/v1/PageSetup';
import type { DocumentProperties } from '@/models/Score';
import { Score } from '@/models/Score';
import type { ScoreElementSelectionRange } from '@/models/ScoreElementSelectionRange';
import { Staff } from '@/models/Staff';
import type { WorkspaceLocalStorage, ZoomFitMode } from '@/models/Workspace';
import {
  formatZoomPercent,
  MAX_ZOOM,
  MIN_ZOOM,
  Workspace,
  ZOOM_LEVELS,
} from '@/models/Workspace';
import {
  createDefaultPaneVisibility,
  type WorkspacePaneId,
  type WorkspacePaneVisibility,
} from '@/models/WorkspacePane';
import {
  AudioServiceEventNames,
  AudioState,
} from '@/services/audio/AudioService';
import type {
  PlaybackOptions,
  PlaybackSequenceEvent,
} from '@/services/audio/PlaybackService';
import type { BarChange } from '@/services/BarEditing';
import {
  changeBarType,
  cycleBar,
  cycleBarType,
  getBarChangesForNeumeChange,
  getBarChangesForReplacement,
  getBarTypeGlyph,
  getOwnedBar,
  groupAsMeasure,
  switchBarRole,
  toBarChange,
  toggleBarBefore,
} from '@/services/BarEditing';
import {
  barStyleLastUsedKey,
  getBarStyle,
  parseBarStyle,
} from '@/services/BarStyles';
import type { BeatBoundary } from '@/services/BeatCounting';
import { countBeats } from '@/services/BeatCounting';
import type { CopiedStyle } from '@/services/CopiedMeasures';
import { fitCopiedMeasures } from '@/services/CopiedMeasures';
import {
  type DocumentSaveResult,
  saveDocument,
} from '@/services/documentPersistence';
import {
  type InitialMartyriaStyleUpdate,
  replaceInitialMartyriaStyles,
} from '@/services/documents/initialMartyriaStyles';
import { createBarStyleChangeCommands } from '@/services/documents/pageSetup';
import {
  createBarChangeCommands,
  createMartyriaUpdateCommand,
  createNoteUpdateCommand,
  createNumberedMeasureCommands,
  getFthoraChange,
  getMartyriaAlignmentChange,
} from '@/services/elementEditing';
import { getInsertionChanges } from '@/services/elementInsertion';
import { getRemovalChanges } from '@/services/elementRemoval';
import { fontCatalog } from '@/services/FontCatalog';
import {
  captureFootnotes,
  elementFootnoteIds,
  footnoteMarkerUpdateCommand,
  footnoteRemovalCommands,
  orderedFootnotes,
  planFootnoteInsertion,
  planFootnoteRemoval,
  prepareFootnotePaste,
  transferFootnoteReference,
} from '@/services/FootnoteService';
import type { Command, HistoryState } from '@/services/history/CommandService';
import { CommandFactory } from '@/services/history/CommandService';
import { ByzHtmlExporter } from '@/services/integration/ByzHtmlExporter';
import {
  LatexExporterOptions,
  LatexFontFaceResolutionError,
} from '@/services/integration/LatexExporter';
import {
  type LayoutReuseResult,
  LayoutService,
  type OverlayDiagnosticsContext,
} from '@/services/LayoutService';
import { getLastBarAnalysis, pickBarStyle } from '@/services/LegacyBars';
import {
  cycleMarkedSubdivision,
  deleteMarkedBar,
  toggleMarkedMeasure,
  toggleMarkedSubdivisionBefore,
} from '@/services/MarkedMeasures';
import type { Measure } from '@/services/MeasureDerivation';
import {
  beatNumbersAreCounted,
  deriveMeasures,
  MAX_MEASURE_BEATS,
} from '@/services/MeasureDerivation';
import type { MeasureFocus } from '@/services/MeasureFeedback';
import {
  findFocusedMeasures,
  findNextWarning,
  formatBeats,
  getBeatsLabel,
  getMeasureSpans,
  getMeasureStatus,
  getWarningAnchors,
  getWarningMessages,
  indexMeasureSpans,
} from '@/services/MeasureFeedback';
import { numbersStartMeasures } from '@/services/MeasureNumbers';
import type {
  BarAnalysis,
  NumberedMeasureEdit,
} from '@/services/NumberedMeasures';
import {
  canFitBar,
  canFitNumber,
  cycleNumberedSubdivision,
  deleteNumberedBar,
  fitNumberedMeasure,
  insertsBeforeBar,
  toggleNumberedMeasure,
  toggleNumberedSubdivisionBefore,
  toggleTypedNumber,
} from '@/services/NumberedMeasures';
import { createParagraphStyleUpdateCommands } from '@/services/paragraphStyles';
import {
  classifyRecoveryCandidates,
  getRecoveryCandidateGroupRecoveryIds,
  getRecoveryCandidateSiblingRecoveryIds,
} from '@/services/recovery/recoveryCandidates';
import { getBundledFontLoadDescriptors } from '@/services/rendering/fontReadiness';
import type { ScoreRenderSnapshot } from '@/services/rendering/scoreRenderSnapshot';
import type { LiveLayoutOutcome } from '@/services/rendering/settleWorkspace';
import { getResizableTextBoxes } from '@/services/rendering/textBoxMeasurement';
import {
  beginLayoutVerification,
  layoutVerificationEnabled,
} from '@/services/rendering/verifyLayout';
import { assertVisualExportFits } from '@/services/rendering/visualExportValidation';
import { needsFootnoteSettlement } from '@/services/rendering/workspaceLayoutSettlement';
import { SaveService } from '@/services/SaveService';
import { TextMeasurementService } from '@/services/TextMeasurementService';
import { collectClipboardInitialMartyriaStylesFromElements } from '@/utils/clipboardInitialMartyriaStyles';
import {
  collectClipboardParagraphStyleIdsFromElements,
  collectClipboardParagraphStylesForPassageAndFootnotes,
  collectClipboardParagraphStylesFromElements,
  collectClipboardParagraphStylesFromStyleIds,
  resolveClipboardParagraphStyles,
  rewriteClipboardNoteFormatParagraphStyleId,
  rewriteClipboardTextBoxFormatParagraphStyleId,
} from '@/utils/clipboardParagraphStyles';
import {
  getScoreStyleAdditions,
  importClipboardStyles,
  type ImportedClipboardStyles,
  rewriteClipboardElementStyleReferences,
  type ScoreStyles,
} from '@/utils/clipboardStyles';
import { GORTHMIKON, PELASTIKON, TATWEEL } from '@/utils/constants';
import {
  isDropCapElement,
  isImageBoxElement,
  isMartyriaElement,
  isModeKeyElement,
  isRichTextBoxElement,
  isSyllableElement,
  isTempoElement,
  isTextBoxElement,
} from '@/utils/elementTypeGuards';
import { resolveFontCss } from '@/utils/fontStyle';
import { getCursorPosition } from '@/utils/getCursorPosition';
import { getFileNameFromPath } from '@/utils/getFileNameFromPath';
import { isElectron } from '@/utils/isElectron';
import {
  layoutProfilingEnabled,
  profile,
  recordAsyncSpan,
  startSpan,
} from '@/utils/layoutProfiler';
import {
  getModeKeyStyleReferences,
  getScoreModeKeyHosts,
} from '@/utils/modeKeyStyleReferences';
import { resolvePageMargins } from '@/utils/PageMargins';
import {
  getDisplayedPageNumber,
  isDisplayedPageNumberOdd,
  isRightHandPage,
} from '@/utils/PageNumbering';
import type { TokenMetadata } from '@/utils/replaceTokens';
import {
  hasMeaningfulRichTextHtmlContent,
  setRichTextLanguage,
} from '@/utils/richTextLanguage';
import { richTextParagraphStyleClassName } from '@/utils/richTextParagraphStyleClasses';
import { buildRichTextParagraphStyleCss } from '@/utils/richTextParagraphStyleCss';
import {
  getSectionCount,
  getSectionNumber,
  indexSectionMarkers,
  resolveRunningMarkerPageMetadata,
} from '@/utils/runningMarkers';
import { shallowEquals } from '@/utils/shallowEquals';
import { TestFileGenerator } from '@/utils/TestFileGenerator';
import { TestFileType } from '@/utils/TestFileType';
import { withZoom } from '@/utils/withZoom';

interface Vue3TabsChromeComponent {
  addTab: (...newTabs: Array<Tab>) => void;
  doLayout: () => void;
  removeTab: (tabKey: string | number) => void;
}

const noteElementCommandFactory: CommandFactory<NoteElement> =
  new CommandFactory<NoteElement>(createNoteUpdateCommand);

const martyriaCommandFactory: CommandFactory<MartyriaElement> =
  new CommandFactory<MartyriaElement>(createMartyriaUpdateCommand);

const tempoCommandFactory: CommandFactory<TempoElement> =
  new CommandFactory<TempoElement>();

const annotationCommandFactory: CommandFactory<AnnotationElement> =
  new CommandFactory<AnnotationElement>();

const alternateLineCommandFactory: CommandFactory<AlternateLineElement> =
  new CommandFactory<AlternateLineElement>();

const textBoxCommandFactory: CommandFactory<TextBoxElement> =
  new CommandFactory<TextBoxElement>();

const imageBoxCommandFactory: CommandFactory<ImageBoxElement> =
  new CommandFactory<ImageBoxElement>();

const modeKeyCommandFactory: CommandFactory<ModeKeyElement> =
  new CommandFactory<ModeKeyElement>();

const dropCapCommandFactory: CommandFactory<DropCapElement> =
  new CommandFactory<DropCapElement>();

const scoreCommandFactory: CommandFactory<Score> = new CommandFactory<Score>();

const scoreElementCommandFactory: CommandFactory<ScoreElement> =
  new CommandFactory<ScoreElement>();

const pageSetupCommandFactory: CommandFactory<PageSetup> =
  new CommandFactory<PageSetup>();

const documentPropertiesCommandFactory: CommandFactory<DocumentProperties> =
  new CommandFactory<DocumentProperties>();

let untitledIndex = 1;

const navigableElements = [
  ElementType.Note,
  ElementType.Martyria,
  ElementType.Tempo,
  ElementType.DropCap,
  ElementType.TextBox,
  ElementType.ImageBox,
  ElementType.ModeKey,
];

const keydownThrottleIntervalMs = 100;
const tabsRef = useTemplateRef<Vue3TabsChromeComponent>('tabsRef');
const workspaceTabStripRef = useTemplateRef<HTMLElement>(
  'workspaceTabStripRef',
);
const searchTextRef =
  useTemplateRef<InstanceType<typeof SearchText>>('searchTextRef');
const pageBackgroundRef = useTemplateRef<HTMLElement>('pageBackgroundRef');
const pagesRef = useTemplateRef<HTMLElement[]>('pagesRef');
const {
  audioService,
  ipcService,
  latexExporter,
  lyricService,
  musicXmlExporter,
  neumeKeyboard,
  ocrImporter,
  platformService,
  playbackService,
  textSearchService,
} = useEditorServices();
const { addUserNeumeCombination } = useNeumeCombinations();
const { t } = useTranslation();
const { observe: observePageBackgroundResize } = useResizeObserver();
const { observe: observeWorkspaceTabStripResize } = useResizeObserver();

let workspaceTabLayoutFrameId: number | null = null;
let workspaceTabLayoutPending = false;

function scheduleWorkspaceTabLayout() {
  // Dockview can change the center width without a window resize, so defer the
  // tab relayout until the pane geometry has settled.
  if (workspaceTabLayoutPending) {
    return;
  }

  workspaceTabLayoutPending = true;
  void nextTick(() => {
    if (!workspaceTabLayoutPending) {
      return;
    }

    workspaceTabLayoutFrameId = window.requestAnimationFrame(() => {
      workspaceTabLayoutFrameId = null;
      workspaceTabLayoutPending = false;
      tabsRef.value?.doLayout();
    });
  });
}

const scorePageContents =
  useTemplateRef<InstanceType<typeof ScorePageContent>[]>('scorePageContents');

function getPageContent(pageIndex: number) {
  return scorePageContents.value?.find(
    (page) => page.getPageIndex() === pageIndex,
  );
}

function getElementComponent<T>(index: number): T | undefined {
  return getElementComponentForElement<T>(activeElements.value[index]);
}

function getElementComponentForElement<T>(
  element: ScoreElement | undefined,
): T | undefined {
  if (element === undefined) {
    return;
  }
  for (const page of scorePageContents.value ?? []) {
    const component = page.getElementRef<T>(element);
    if (component != null) {
      return component;
    }
  }
}

function getLyricsComponent(index: number) {
  return getLyricsComponentForElement(activeElements.value[index]);
}

function getLyricsComponentForElement(element: ScoreElement | undefined) {
  if (element === undefined) {
    return;
  }
  for (const page of scorePageContents.value ?? []) {
    const component = page.getLyricsRef(element);
    if (component != null) {
      return component;
    }
  }
}

type RichTextBoxComponent = {
  focus: () => void;
  getPendingUpdates: () => Partial<RichTextBoxElement> | null;
};

const preferredRichTextBoxFocusTarget = ref<{
  element: RichTextBoxElement;
  pageIndex: number;
  region: 'header' | 'footer';
} | null>(null);

const searchTextQuery = ref('');
const searchTextPanelIsOpen = ref(false);
const showFileMenuBar = ref(!isElectron());

// Hydrate remembered state synchronously (not in onMounted) so saved layout,
// zoom defaults, and developer-pane preference are available before the dock
// layout and UI-state refs are first read or rendered.
const editorEnvironment = ref(loadEditorEnvironment());
const editorPreferences = ref(loadEditorPreferences());

const statusBarIsVisible = ref(editorEnvironment.value.statusBarIsVisible);
const layoutResetCounter = ref(0);
const paneVisibility = ref(
  createInitialPaneVisibility(editorEnvironment.value, editorPreferences.value),
);
const editorPreferencesHydrated = ref(false);
const isDevelopment = ref(import.meta.env.DEV);
const isBrowser = ref(!isElectron());
const isLoading = ref(true);
// Whether an export or print job is rendering the pages.
const printMode = ref(false);
const browserPrintWarning = useTemplateRef<HTMLElement>('browserPrintWarning');
const canUndo = ref(false);
const canRedo = ref(false);
let unsubscribeHistory: (() => void) | undefined;
let unsubscribeLayoutChanges: (() => void) | undefined;
let layoutChanges: Set<object> | null = null;
let forceFullLayout = import.meta.env.VITE_LAYOUT_FORCE_FULL === 'true';
const reportLayoutReuse =
  import.meta.env.DEV || layoutProfilingEnabled || layoutVerificationEnabled;
const layoutResults: LayoutReuseResult[] = [];
const developerPaneOpenSections = computed({
  get: () => accordionStateFor('developer'),
  set: (value: string[]) => setAccordionState('developer', value),
});
const propertiesPaneOpenSections = computed({
  get: () => accordionStateFor('properties'),
  set: (value: string[]) => setAccordionState('properties', value),
});
const workspaces = ref<Workspace[]>([]);
const selectedWorkspaceValue = ref(new Workspace());
const recoverySnapshotTimers = new Map<string, number>();
const recoveryCandidates = ref<RecoveryCandidateArgs[]>([]);
const recoveryDialogIsOpen = ref(false);
const tabs = ref<Tab[]>([]);
const contextMenuWorkspaceId = ref<string | null>(null);
const scoreContextMenuTarget = ref<ScoreElement | null>(null);
const scoreMenuPointerDownInside = ref(false);
const pages = ref<Page[]>([]);
const currentPageNumber = ref(0);
const modeKeyDialogIsOpen = ref(false);
type ModeKeyDialogTarget =
  | { kind: 'standalone'; element: ModeKeyElement }
  | {
      kind: 'rich-text-insert' | 'rich-text-edit';
      editor: Editor;
      element: ModeKeyElement;
    };
const modeKeyDialogTarget = shallowRef<ModeKeyDialogTarget | null>(null);
const modeKeyDialogElement = computed(
  () => modeKeyDialogTarget.value?.element ?? null,
);
const syllablePositioningDialogIsOpen = ref(false);
const playbackSettingsDialogIsOpen = ref(false);
const pageSetupDialogIsOpen = ref(false);
const paragraphStylesDialogIsOpen = ref(false);
const initialMartyriaStylesDialogIsOpen = ref(false);
const initialMartyriaStylesDialogStyleId = ref<string | null>(null);
const paragraphStylesDialogSelectedStyleId = ref<string>(
  BUILT_IN_PARAGRAPH_STYLE_IDS.DefaultText,
);
const documentPropertiesDialogIsOpen = ref(false);
const contextMenuFootnoteId = ref<string | null>(null);
const editorPreferencesDialogIsOpen = ref(false);
const aboutDialogIsOpen = ref(false);
const mcpSetupDialogIsOpen = ref(false);
const exportDialogIsOpen = ref(false);
const exportFormat = ref(ExportFormat.PNG);
interface ClipboardState {
  barStyle: CopiedStyle | null;
  footnotes: Footnote[];
  elements: ScoreElement[];
  paragraphStyleIds: string[];
  paragraphStyles: ParagraphStyle[];
  initialMartyriaStyles: InitialMartyriaStyle[];
}

interface ClipboardFormatState<T> {
  format: Partial<T> | null;
  paragraphStyleIds: string[];
  paragraphStyles: ParagraphStyle[];
}

const clipboard = ref<ClipboardState>({
  barStyle: null,
  footnotes: [],
  elements: [],
  paragraphStyleIds: [],
  paragraphStyles: [],
  initialMartyriaStyles: [],
});
const formatType = ref<ElementType | null>(null);
const textBoxFormat = ref<ClipboardFormatState<TextBoxElement>>({
  format: null,
  paragraphStyleIds: [],
  paragraphStyles: [],
});
const noteFormat = ref<ClipboardFormatState<NoteElement>>({
  format: null,
  paragraphStyleIds: [],
  paragraphStyles: [],
});
const richTextBoxMeasurement = useTextBoxMeasurement();
const richTextBoxMeasurementRequest = richTextBoxMeasurement.pending;
const pendingRichTextBoxRecalculations = new WeakSet<Workspace>();
let richTextBoxCalculation:
  | {
      workspace: Workspace;
      done: Promise<'settled' | 'superseded' | 'failed'>;
    }
  | undefined;
const textBoxCalculation = ref(false);
const textBoxCalculationCount = ref(0);
const fonts = ref<string[]>([]);
const toolbarInnerNeume = ref<NeumeSelection>(NeumeSelection.Primary);
const toolbarMartyriaLayoutRevision = ref(0);
const keyboardModifier = ref<string | null>(null);
const audioElement = ref<ScoreElement | null>(null);
const playbackEvents = ref<PlaybackSequenceEvent[]>([]);
const playbackTimeInterval = ref<ReturnType<typeof setInterval> | null>(null);
const audioOptions = reactive<PlaybackOptions>({
  useLegetos: false,
  useDefaultAttractionZo: true,
  frequencyDi: 196,
  speed: 1,

  diatonicIntervals: [12, 10, 8],
  hardChromaticIntervals: [6, 20, 4],
  softChromaticIntervals: [8, 14, 8],
  legetosIntervals: [8, 10, 12],
  zygosIntervals: [18, 4, 16, 4],
  zygosLegetosIntervals: [18, 4, 20, 4],
  spathiIntervals: [20, 4, 4, 14],
  klitonIntervals: [14, 12, 4],

  defaultAttractionZoMoria: -4,
  defaultAttractionKeMoria: 5,

  volumeIson: -4,
  volumeMelody: 0,

  alterationMultipliers: [0.5, 0.25, 0.75],

  alterationMoriaMap: {
    [Accidental.Flat_2_Right]: -2,
    [Accidental.Flat_4_Right]: -4,
    [Accidental.Flat_6_Right]: -6,
    [Accidental.Flat_8_Right]: -8,
    [Accidental.Sharp_2_Left]: 2,
    [Accidental.Sharp_4_Left]: 4,
    [Accidental.Sharp_6_Left]: 6,
    [Accidental.Sharp_8_Left]: 8,
  },
});
const byzHtmlExporter = new ByzHtmlExporter();
const exportInProgress = ref(false);
let pdfExportInProgress = false;
let nativePrintInProgress = false;
let browserPrintPrepared = false;

const ckeditorLanguage = computed(() => {
  return (
    resolveLanguagePreference(
      editorPreferences.value.language,
      navigator.language,
    ) ?? 'en'
  );
});

const inspectorContext = computed<InspectorContext>(() => {
  const currentSelectedElement = selectedElement.value;
  const currentSelectedElementForNeumeToolbar =
    selectedElementForNeumeToolbar.value;
  const currentSelectedElementType = currentSelectedElement?.elementType;
  const currentSelectedAnnotation =
    selectedWorkspace.value.selectedAnnotationElement;

  if (currentSelectedAnnotation != null) {
    return { kind: 'annotation', element: currentSelectedAnnotation };
  }

  if (selectedTextBoxElement.value != null) {
    return {
      kind: 'text-box',
      element: selectedTextBoxElement.value,
      source:
        currentSelectedElement === selectedTextBoxElement.value
          ? 'score'
          : 'header-footer',
    };
  }

  if (selectedRichTextBoxElement.value != null) {
    return {
      kind: 'rich-text-box',
      element: selectedRichTextBoxElement.value,
      footnoteBody: footnoteBodyElements.value.has(
        selectedRichTextBoxElement.value,
      ),
      source:
        currentSelectedElement === selectedRichTextBoxElement.value
          ? 'score'
          : 'header-footer',
    };
  }

  if (
    currentSelectedElement != null &&
    currentSelectedElementType === ElementType.DropCap &&
    isDropCapElement(currentSelectedElement)
  ) {
    return { kind: 'drop-cap', element: currentSelectedElement };
  }

  if (
    currentSelectedElement != null &&
    currentSelectedElementType === ElementType.ImageBox &&
    isImageBoxElement(currentSelectedElement)
  ) {
    return { kind: 'image-box', element: currentSelectedElement };
  }

  if (selectedLyrics.value != null) {
    return { kind: 'lyrics', element: selectedLyrics.value };
  }

  if (
    currentSelectedElement != null &&
    currentSelectedElementType === ElementType.ModeKey &&
    isModeKeyElement(currentSelectedElement)
  ) {
    return { kind: 'mode-key', element: currentSelectedElement };
  }

  if (
    currentSelectedElement != null &&
    currentSelectedElementForNeumeToolbar != null &&
    isSyllableElement(currentSelectedElementForNeumeToolbar)
  ) {
    return { kind: 'neume', element: currentSelectedElementForNeumeToolbar };
  }

  if (
    currentSelectedElement != null &&
    currentSelectedElementType === ElementType.Martyria &&
    isMartyriaElement(currentSelectedElement)
  ) {
    return { kind: 'martyria', element: currentSelectedElement };
  }

  if (
    currentSelectedElement != null &&
    currentSelectedElementType === ElementType.Tempo &&
    isTempoElement(currentSelectedElement)
  ) {
    return { kind: 'tempo', element: currentSelectedElement };
  }

  return { kind: 'none' };
});

const selectedWorkspaceId = computed({
  get: () => {
    return selectedWorkspace.value.id;
  },
  set: (value: string) => {
    selectedWorkspace.value =
      (workspaces.value.find((x) => x.id === value) as Workspace) ??
      new Workspace();
  },
});

const rtl = computed(() => {
  return score.value.pageSetup.melkiteRtl;
});

const selectedWorkspace = computed({
  get: () => {
    return selectedWorkspaceValue.value as Workspace;
  },
  set: (value: Workspace) => {
    flushPendingRichTextEditors(selectedWorkspace.value);
    flushLyricsAssignment(selectedWorkspace.value);

    // Save the scroll position
    const pageBackgroundElement = pageBackgroundRef.value;

    if (pageBackgroundElement != null) {
      selectedWorkspace.value.scrollLeft = pageBackgroundElement.scrollLeft;
      selectedWorkspace.value.scrollTop = pageBackgroundElement.scrollTop;
    }

    const previous = selectedWorkspaceValue.value;
    selectedWorkspaceValue.value = value;
    observeSelectedHistory();
    try {
      save();
    } catch (error) {
      // Selecting lays the workspace out. If that throws, keep the previous
      // workspace selected so the editor never shows one that cannot render.
      // Reselecting the same workspace would only fail again;
      // selectWorkspaceOrRestore restores it and lays it out.
      if (previous !== value) {
        selectedWorkspaceValue.value = previous;
        observeSelectedHistory();
        try {
          save();
        } catch (rollbackError) {
          // Report the selection failure, not this one.
          console.error(rollbackError);
        }
      }
      throw error;
    }

    // Scroll to the new workspace's saved scroll position
    // Use nextTick to scroll after the DOM has refreshed
    nextTick(() => {
      pageBackgroundRef.value?.scrollTo(
        selectedWorkspace.value.scrollLeft,
        selectedWorkspace.value.scrollTop,
      );

      calculatePageNumber();
    });

    stopAudio();
  },
});

const score = computed(() => {
  return selectedWorkspace.value.score;
});
const settleFootnoteReferences = computed(() =>
  needsFootnoteSettlement(score.value),
);
const { textBoxes: liveLayoutMeasurement } = useWorkspaceMeasurements();
const liveTextBoxMeasurement = liveLayoutMeasurement.pending;
const liveLayout = useLiveWorkspaceLayout({
  selectedWorkspace: () => selectedWorkspace.value,
  enabled: () => settleFootnoteReferences.value,
  settle: runLiveSettlement,
  measureTextBoxes: liveLayoutMeasurement.start,
  textBoxEditor: () => ({
    fonts: fonts.value,
    language: ckeditorLanguage.value,
  }),
  cancelMeasurement: liveLayoutMeasurement.cancel,
});
const { invalidate: invalidateLiveLayout, wait: awaitSettledLayout } =
  liveLayout;

const {
  updateLyricsLocked,
  updateStaffLyrics,
  flushLyricsAssignment,
  cancelLyricsAssignment,
  clearPendingLyricsAssignments,
  assignLyrics,
  extractStaffLyrics,
} = useStaffLyrics(
  selectedWorkspace,
  lyricService,
  keydownThrottleIntervalMs,
  (note, lyrics) => getLyricsComponentForElement(note)?.setInnerText(lyrics),
  save,
  persistEditorRecovery,
);
const {
  activeStaff,
  activeElements,
  allElements,
  isMainStaff,
  activateContent,
  staffForElement,
} = useStaffEditingContext(
  selectedWorkspace,
  flushPendingRichTextEditors,
  flushLyricsAssignment,
);
const {
  footnotePropertiesDialogIsOpen,
  editedFootnote,
  footnotePreviewLineElements,
  footnotePreviewNeighbors,
  openFootnoteProperties: showFootnoteProperties,
  updateFootnoteMarker,
} = useFootnoteProperties(selectedWorkspace, pages, save);
const { commitRichTextFootnotes, hasPendingFootnotePaste } =
  useRichTextFootnotes(
    selectedWorkspace,
    flushPendingRichTextEditors,
    openFootnote,
    updateRichTextBox,
    () =>
      toast.error(t(($) => $.menu.footnotes.pasteUnavailable, { ns: 'menu' })),
  );
const footnoteBodyElements = computed(
  () => new Set(score.value.footnotes.flatMap((body) => body.staff.elements)),
);

const resizableRichTextBoxElements = computed(() => {
  return allElements.value.filter(
    (x): x is RichTextBoxElement =>
      x.elementType === ElementType.RichTextBox &&
      !(x as RichTextBoxElement).inline,
  );
});

watch(selectedWorkspace, (workspace) => {
  if (richTextBoxCalculation?.workspace === workspace) {
    return;
  }
  cancelRichTextBoxRecalculation();
  if (pendingRichTextBoxRecalculations.has(workspace)) {
    recalculateRichTextBoxHeights();
  }
});
onBeforeUnmount(cancelRichTextBoxRecalculation);

const resizableTextBoxElements = computed(() => {
  return allElements.value.filter(
    (x) =>
      x.elementType === ElementType.TextBox && !(x as TextBoxElement).inline,
  );
});

const lyrics = computed(() => activeStaff.value.lyrics.text);
const activeOrderedFootnote = computed(() => {
  const activeId = selectedWorkspace.value.activeFootnoteId;
  return activeId === null
    ? undefined
    : orderedFootnotes(score.value).find(
        ({ footnote }) => footnote.id === activeId,
      );
});
const activeLyricsLabel = computed(() => {
  const footnote = activeOrderedFootnote.value;
  return footnote === undefined
    ? t(($) => $.menu.view.lyrics, { ns: 'menu' })
    : t(($) => $.menu.footnotes.lyrics, {
        ns: 'menu',
        number: footnote.marker,
      });
});

const lyricsLocked = computed(() => activeStaff.value.lyrics.locked);

const isLyricsManagerOpen = computed(() => {
  return paneVisibility.value.lyrics;
});

const pageCount = computed(() => {
  return pages.value.length;
});

const statusPageCount = computed(() => Math.max(1, pageCount.value));

const commandService = computed(() => {
  return selectedWorkspace.value.commandService;
});

const selectedElementIndex = computed(() => {
  return selectedElement.value != null
    ? activeElements.value.indexOf(selectedElement.value)
    : -1;
});

// The neume context can be an alternate-line child rather than the selected
// staff element, and only a staff element has a next element to keep with.
const canSelectedElementKeepWithNext = computed(() => {
  const context = inspectorContext.value;

  return (
    context.kind === 'neume' &&
    context.element === selectedElement.value &&
    canKeepWithNext(context.element, getNextScoreElement(context.element))
  );
});

const windowTitle = computed(() => {
  return `${getFileName(selectedWorkspace.value)} - ${
    import.meta.env.VITE_TITLE
  }`;
});

const selectedElement = computed({
  get: () => {
    return selectedWorkspace.value.selectedElement;
  },
  set: (element: ScoreElement | null) => {
    if (element != null) {
      selectedLyrics.value = null;
      selectionRange.value = null;
      selectedHeaderFooterElement.value = null;
      toolbarInnerNeume.value = NeumeSelection.Primary;

      if (
        audioService.state === AudioState.Playing &&
        score.value.staff.elements.includes(element)
      ) {
        const event = playbackEvents.value.find(
          (x) => x.elementIndex === getElementIndex(element),
        );

        if (event) {
          audioService.jumpToEvent(event);
          selectedWorkspace.value.playbackTime = event.absoluteTime;
        }
      } else if (audioService.state === AudioState.Paused) {
        stopAudio();
      }
    }

    if (
      selectedWorkspace.value.selectedAlternateLineElement != null &&
      selectedWorkspace.value.selectedAlternateLineElement.elements.length === 0
    ) {
      removeAlternateLine(
        selectedElement.value as NoteElement,
        selectedWorkspace.value.selectedAlternateLineElement,
        true,
      );
    }

    if (element != null) {
      activateContent(element);
    }
    selectedWorkspace.value.selectedElement = element;
    selectedWorkspace.value.selectedBarOwner = null;
    selectedWorkspace.value.selectedAnnotationElement = null;
    selectedWorkspace.value.selectedAlternateLineElement = null;
  },
});

// What holds the selected bar: an element, or the staff for the bar before its
// first element. A bar is a stop between neumes: arrows stop on it, typing
// inserts after it, and Delete removes it.
const selectedBarOwner = computed(
  () => selectedWorkspace.value.selectedBarOwner,
);

// Layout works out the bars that close numbered measures. Each layout replaces
// `pages`.
const selectedBar = computed(() => {
  void pages.value;
  return selectedBarOwner.value == null
    ? null
    : getOwnedBar(selectedBarOwner.value);
});

const selectedBarType = computed(() =>
  selectedBar.value == null
    ? null
    : getBarTypeGlyph(selectedBar.value, score.value.pageSetup.barHeight),
);

function selectBar(owner: ScoreElement | Staff) {
  const element = owner instanceof Staff ? owner.elements[0] : owner;
  // Activates the element's staff and clears other selections.
  selectedElement.value = element;
  selectedWorkspace.value.selectedElement = null;
  selectedWorkspace.value.selectedBarOwner = owner;
  scrollElementIntoView(element);
}

function indexOfSelectedBar() {
  return selectedWorkspace.value.indexOfSelectedBar();
}
const canCopyElementLink = computed(() => selectedElement.value?.id != null);
// Bar and Subdivision mark measures, which Bars Only does not have. It has a
// button and a shortcut for each type of bar instead.
const canInsertBar = computed(
  () => !barTypesAreChosen(score.value.pageSetup.barStylePreset),
);

// Whether Bar makes the selected neumes a measure, rather than placing a bar.
const barMarksMeasures = computed(
  () =>
    measuresAreMarked(score.value.pageSetup.barStylePreset) ||
    numbersStartMeasures(score.value.pageSetup),
);

const canInsertBarBefore = computed(
  () => canInsertBar.value && !barMarksMeasures.value,
);

const selectedElementForNeumeToolbar = computed(() => {
  if (
    selectedWorkspace.value.selectedAlternateLineElement != null &&
    selectedWorkspace.value.selectedAlternateLineElement.elements.length > 0
  ) {
    return selectedWorkspace.value.selectedAlternateLineElement.elements[
      selectedWorkspace.value.selectedAlternateLineElement.elements.length - 1
    ];
  }
  return selectedWorkspace.value.selectedElement;
});

const previousElementOnLine = computed(() => {
  const index = selectedElementIndex.value;

  if (index - 1 < 0) {
    return null;
  }

  return activeElements.value[index - 1].line === selectedElement.value?.line
    ? activeElements.value[index - 1]
    : null;
});

const nextElementOnLine = computed(() => {
  const index = selectedElementIndex.value;

  if (index < 0 || index + 1 >= activeElements.value.length) {
    return null;
  }

  return activeElements.value[index + 1].line === selectedElement.value?.line
    ? activeElements.value[index + 1]
    : null;
});

const showDeveloperPanels = computed(
  () => editorPreferences.value.showDeveloperPanels,
);

const overlaysEnabled = computed(() => editorPreferences.value.overlaysEnabled);

const printOverlays = computed(() => editorPreferences.value.printOverlays);

const showGuides = computed(() => editorPreferences.value.showGuides);

const showAdjustmentRatios = computed(
  () => editorPreferences.value.showAdjustmentRatios,
);

const showAnonymousBoxes = computed(
  () => editorPreferences.value.showAnonymousBoxes,
);

const showElementBoxes = computed(
  () => editorPreferences.value.showElementBoxes,
);

const showInkBoundingBoxes = computed(
  () => editorPreferences.value.showInkBoundingBoxes,
);

const showGlueWidths = computed(() => editorPreferences.value.showGlueWidths);

const showLyricBaselines = computed(
  () => editorPreferences.value.showLyricBaselines,
);

const showLyricBoundingBoxes = computed(
  () => editorPreferences.value.showLyricBoundingBoxes,
);

const showNeumeBoundingBoxes = computed(
  () => editorPreferences.value.showNeumeBoundingBoxes,
);

const showCollisionRegions = computed(
  () => editorPreferences.value.showCollisionRegions,
);

const pageOverlaySettings = computed<ScoreOverlaySettings>(() => ({
  showDeveloperPanels: showDeveloperPanels.value,
  overlaysEnabled: overlaysEnabled.value,
  printOverlays: printOverlays.value,
  showGuides: showGuides.value,
  showAdjustmentRatios: showAdjustmentRatios.value,
  showAnonymousBoxes: showAnonymousBoxes.value,
  showElementBoxes: showElementBoxes.value,
  showInkBoundingBoxes: showInkBoundingBoxes.value,
  showGlueWidths: showGlueWidths.value,
  showLyricBaselines: showLyricBaselines.value,
  showLyricBoundingBoxes: showLyricBoundingBoxes.value,
  showNeumeBoundingBoxes: showNeumeBoundingBoxes.value,
  showCollisionRegions: showCollisionRegions.value,
}));

const shouldCollectLayoutDiagnostics = computed(
  () => showDeveloperPanels.value,
);

const selectedLyrics = computed({
  get: () => {
    return selectedWorkspace.value.selectedLyrics;
  },
  set: (element: NoteElement | null) => {
    if (element != null) {
      selectedElement.value = null;
      selectedHeaderFooterElement.value = null;
      selectionRange.value = null;
    }

    if (element != null) {
      activateContent(element);
    }
    selectedWorkspace.value.selectedLyrics = element;
  },
});

const selectedHeaderFooterElement = computed({
  get: () => {
    return selectedWorkspace.value.selectedHeaderFooterElement;
  },
  set: (element: ScoreElement | null) => {
    if (element != null) {
      selectedElement.value = null;
      selectedLyrics.value = null;
      selectionRange.value = null;
    }

    selectedWorkspace.value.selectedHeaderFooterElement = element;
  },
});

const selectedTextBoxElement = computed(() => {
  const currentSelectedElement =
    selectedElement.value || selectedHeaderFooterElement.value;

  return currentSelectedElement != null &&
    isTextBoxElement(currentSelectedElement)
    ? (currentSelectedElement as TextBoxElement)
    : null;
});

const selectedRichTextBoxElement = computed(() => {
  const currentSelectedElement =
    selectedElement.value || selectedHeaderFooterElement.value;

  return currentSelectedElement != null &&
    isRichTextBoxElement(currentSelectedElement)
    ? (currentSelectedElement as RichTextBoxElement)
    : null;
});

const developerSelectedElement = computed(
  () =>
    selectedElement.value ??
    selectedLyrics.value ??
    selectedHeaderFooterElement.value,
);

const developerNextElementOnLine = computed(() => {
  const element = developerSelectedElement.value;

  if (element == null) {
    return null;
  }

  const index = activeElements.value.indexOf(element);

  if (index < 0 || index + 1 >= activeElements.value.length) {
    return null;
  }

  return activeElements.value[index + 1].line === element.line
    ? activeElements.value[index + 1]
    : null;
});

const selectedDeveloperLine = computed(() => {
  const element = developerSelectedElement.value;

  if (element == null || element.page <= 0 || element.line <= 0) {
    return null;
  }

  return pages.value[element.page - 1]?.lines[element.line - 1] ?? null;
});

const selectedLineDiagnostics = computed(() =>
  shouldCollectLayoutDiagnostics.value
    ? (selectedDeveloperLine.value?.diagnostics ?? null)
    : null,
);

const developerPaneHasMissingDiagnostics = computed(() => {
  if (!shouldCollectLayoutDiagnostics.value || pages.value.length === 0) {
    return false;
  }

  return pages.value.some((page) =>
    page.lines.some((line) => line.diagnostics == null),
  );
});

function reloadDeveloperPaneDiagnostics() {
  save();
}

const overlayDiagnosticsContext = computed<OverlayDiagnosticsContext>(() =>
  LayoutService.createOverlayDiagnosticsContext(score.value.pageSetup),
);

const selectedElementOverlayDiagnostics =
  computed<ElementOverlayDiagnostics | null>(() => {
    const element = developerSelectedElement.value;

    if (element == null) {
      return null;
    }

    return LayoutService.getElementOverlayDiagnostics(
      element,
      developerNextElementOnLine.value,
      score.value.pageSetup,
      overlayDiagnosticsContext.value,
    );
  });

const developerPaneGeneratedItemGroups = computed(() => {
  const diagnostics = selectedLineDiagnostics.value;
  const element = developerSelectedElement.value;

  if (diagnostics == null || element == null) {
    return [];
  }

  return diagnostics.itemGroups.filter((group) => {
    return (
      group.ownerElementId === element.id &&
      group.ownerElementType === element.elementType
    );
  });
});

const developerInspectorRows = computed(() => {
  const element = developerSelectedElement.value;
  const overlayDiagnostics = selectedElementOverlayDiagnostics.value;

  if (element == null) {
    return [];
  }

  const rows = [
    { label: 'Type', value: element.elementType },
    { label: 'Page', value: `${element.page || 0}` },
    { label: 'Line', value: `${element.line || 0}` },
    { label: 'Width', value: formatDeveloperNumber(element.width) },
    { label: 'X', value: formatDeveloperNumber(element.x) },
    { label: 'Y', value: formatDeveloperNumber(element.y) },
  ];

  if (overlayDiagnostics?.glyph != null) {
    rows.push({ label: 'Glyph', value: overlayDiagnostics.glyph });
  }

  if (overlayDiagnostics?.rootNeume != null) {
    rows.push({ label: 'Root Neume', value: overlayDiagnostics.rootNeume });
  }

  if (overlayDiagnostics?.advanceBox != null) {
    rows.push({
      label: 'Advance Box',
      value: formatDeveloperPageBox(element, overlayDiagnostics.advanceBox),
    });
  }

  if (overlayDiagnostics?.inkBox != null) {
    rows.push({
      label: 'Ink BBox',
      value: formatDeveloperPageBox(element, overlayDiagnostics.inkBox),
    });
  }

  if (overlayDiagnostics?.lyricBox != null) {
    rows.push({
      label: 'Lyric BBox',
      value: formatDeveloperPageBox(element, overlayDiagnostics.lyricBox),
    });
  }

  if (overlayDiagnostics?.leftProjection != null) {
    rows.push({
      label: 'Left Projection',
      value: formatDeveloperNumber(overlayDiagnostics.leftProjection),
    });
  }

  if (overlayDiagnostics?.rightProjection != null) {
    rows.push({
      label: 'Right Projection',
      value: formatDeveloperNumber(overlayDiagnostics.rightProjection),
    });
  }

  if (overlayDiagnostics?.leftTuck != null) {
    rows.push({
      label: 'Left Tuck',
      value: formatDeveloperNumber(overlayDiagnostics.leftTuck),
    });
  }

  if (overlayDiagnostics?.rightTuck != null) {
    rows.push({
      label: 'Right Tuck',
      value: formatDeveloperNumber(overlayDiagnostics.rightTuck),
    });
  }

  if (overlayDiagnostics != null) {
    rows.push({
      label: 'Collision Boxes',
      value: formatDeveloperCollisionBoxes(
        element,
        overlayDiagnostics.collisionBoxes,
      ),
    });
  }

  return rows;
});

const selectionRange = computed({
  get: () => {
    return selectedWorkspace.value.selectionRange;
  },
  set: (value: ScoreElementSelectionRange | null) => {
    selectedWorkspace.value.selectionRange = value;
    if (value != null) {
      selectedWorkspace.value.selectedBarOwner = null;
    }
  },
});

const zoom = computed({
  get: () => {
    return selectedWorkspace.value.zoom;
  },
  set: (zoom: number) => {
    selectedWorkspace.value.zoom = zoom;
  },
});

const zoomFitMode = computed({
  get: () => {
    return selectedWorkspace.value.zoomFitMode;
  },
  set: (value: ZoomFitMode | null) => {
    selectedWorkspace.value.zoomFitMode = value;
  },
});
const canNavigateWorkspaceTabs = computed(
  () => !dialogOpen.value && tabs.value.length > 1,
);

const statusScrollPageNumber = computed(() =>
  clamp(currentPageNumber.value, 1, statusPageCount.value),
);

const statusActiveElement = computed(
  () => selectedLyrics.value ?? selectedElement.value,
);

const statusPositionElement = computed(
  () =>
    statusActiveElement.value ??
    getFirstElementForPage(statusScrollPageNumber.value),
);

const statusPageNumber = computed(() => {
  const elementPage = statusPositionElement.value?.page ?? 0;

  return elementPage > 0
    ? clamp(elementPage, 1, statusPageCount.value)
    : statusScrollPageNumber.value;
});

const statusPositionElementOnPage = computed(() => {
  const element = statusPositionElement.value;

  return element?.page === statusPageNumber.value
    ? element
    : getFirstElementForPage(statusPageNumber.value);
});

// Section markers and element indexes change only when a layout is
// published, which replaces `pages`. Index the raw elements once per layout
// instead of rescanning them through reactive proxies for every lookup.
const sectionMarkerIndex = computed(() => {
  void pages.value;
  return indexSectionMarkers(toRaw(score.value.staff.elements));
});

const statusSectionNumber = computed(() => {
  const element = statusActiveElement.value;

  const footnote =
    element == null
      ? undefined
      : score.value.footnotes.find((body) =>
          body.staff.elements.includes(element),
        );
  const anchor =
    footnote === undefined
      ? element
      : score.value.staff.elements.find((candidate) =>
          elementFootnoteIds(candidate).includes(footnote.id),
        );
  return anchor?.page === statusPageNumber.value
    ? getSectionNumberForElementIndex(anchor.index)
    : getSectionNumberForPage(statusPageNumber.value);
});

const statusSectionCount = computed(() =>
  getSectionCount(sectionMarkerIndex.value),
);

const statusContentLines = computed(() => {
  const page = pages.value[statusPageNumber.value - 1];
  const element = statusPositionElementOnPage.value;
  const body =
    element == null
      ? undefined
      : page?.footnotes.find((footnote) =>
          footnote.lines.some((line) => line.elements.includes(element)),
        );
  return body?.lines ?? page?.lines ?? [];
});

const statusLinePosition = computed(() => {
  const page = pages.value[statusPageNumber.value - 1];
  const lineCount = Math.max(statusContentLines.value.length, 1);
  const lineNumber =
    statusPositionElementOnPage.value?.line ??
    getFirstLineNumberForPage(page) ??
    1;

  return {
    lineNumber: clamp(lineNumber, 1, lineCount),
    lineCount,
  };
});

const statusColumnPosition = computed(() => {
  const line =
    statusContentLines.value[statusLinePosition.value.lineNumber - 1];
  const lineElements = line?.elements ?? [];
  const columnCount = Math.max(lineElements.length, 1);
  const element = statusPositionElementOnPage.value;
  const elementIndex = element != null ? lineElements.indexOf(element) : -1;

  return {
    columnNumber: elementIndex >= 0 ? elementIndex + 1 : 1,
    columnCount,
  };
});

// With nothing selected, the status bar shows the insertion slot (the start
// or end of the active staff) instead of a line and column.
const statusInsertionSlotLabel = computed(() => {
  if (!isNothingSelected()) {
    return null;
  }
  const atStart = selectedWorkspace.value.insertAtStart;
  if (selectedWorkspace.value.activeFootnoteId === null) {
    return atStart
      ? t(($) => $.toolbar.status.startOfScore, { ns: 'toolbar' })
      : t(($) => $.toolbar.status.endOfScore, { ns: 'toolbar' });
  }
  const number = activeOrderedFootnote.value?.marker ?? '';
  return atStart
    ? t(($) => $.toolbar.status.startOfFootnote, { ns: 'toolbar', number })
    : t(($) => $.toolbar.status.endOfFootnote, { ns: 'toolbar', number });
});

const statusNeumeNoteDisplay = computed(() => {
  if (inspectorContext.value.kind !== 'neume') {
    return '';
  }

  return inspectorContext.value.element.scaleNotes
    .map((note) => t(getNoteLabelSelector(note), { ns: 'model' }))
    .join(' - ');
});

interface EditorBarAnalysis extends BarAnalysis {
  elements: ScoreElement[];
  /** What the last layout derived, if there was one. */
  analysis: BarAnalysis | null;
}

// Measure feedback (editor only, never printed or exported). Measures come
// from the main staff once per published layout, which replaces `pages`.
// Layout has just derived them for its bars, so reuse that.
const measureAnalysis = computed((previous?: EditorBarAnalysis) => {
  void pages.value;
  const elements = toRaw(score.value.staff.elements);
  const analysis = getLastBarAnalysis(elements);
  if (analysis != null) {
    // A layout that changes no measure keeps its analysis, and then nothing
    // computed from this needs to be computed again.
    return previous?.elements === elements && previous.analysis === analysis
      ? previous
      : { elements, analysis, ...analysis };
  }
  // Before the first layout, indices are not yet assigned, and beat
  // counting identifies elements by index.
  elements.forEach((element, index) => (element.index = index));
  const counts = countBeats(elements);
  const derivation = deriveMeasures(
    { elements, startBar: toRaw(score.value.staff.startBar) },
    toRaw(score.value.pageSetup),
    counts,
  );
  return {
    elements,
    analysis: null,
    counts,
    derivation,
    measures: derivation.measures,
  };
});

const measuresAreVisible = ref(editorEnvironment.value.measuresAreVisible);
const unprintedBarsAreVisible = ref(
  editorEnvironment.value.unprintedBarsAreVisible,
);
const showCurrentMeasure = computed(
  () => editorPreferences.value.showCurrentMeasure,
);
const showMeasureWarnings = computed(
  () => editorPreferences.value.showMeasureWarnings,
);

// The selected neume or bar in the main staff, for the current measure.
const measureFocus = computed((): MeasureFocus | null => {
  if (!isMainStaff.value) {
    return null;
  }
  const { elements } = measureAnalysis.value;
  if (selectedBarOwner.value != null) {
    return { kind: 'bar', index: indexOfSelectedBar() };
  }
  const element = selectedElement.value;
  if (element != null) {
    const index = elements.indexOf(toRaw(element));
    return index < 0 ? null : { kind: 'element', index };
  }
  return null;
});

const focusedMeasures = computed(() => {
  const focus = measureFocus.value;
  if (focus == null) {
    return null;
  }
  const { derivation, measures } = measureAnalysis.value;
  return findFocusedMeasures(derivation, measures, focus);
});

const currentMeasures = computed((): Measure[] =>
  focusedMeasures.value == null
    ? []
    : [focusedMeasures.value.before, focusedMeasures.value.after].filter(
        (measure) => measure != null,
      ),
);

const statusMeasureLabel = computed(() => {
  const focus = measureFocus.value;
  const measures = focusedMeasures.value;
  if (focus == null || measures == null) {
    return null;
  }
  const { derivation, counts } = measureAnalysis.value;
  const status = getMeasureStatus(derivation, counts, focus, measures);
  if (status == null) {
    return null;
  }

  switch (status.kind) {
    case 'bar':
      return status.before == null && status.after == null
        ? t(($) => $.toolbar.status.barUnnumbered, { ns: 'toolbar' })
        : t(($) => $.toolbar.status.bar, {
            ns: 'toolbar',
            before: status.before ?? '-',
            after: status.after ?? '-',
          });
    case 'long':
      return status.number == null
        ? t(($) => $.toolbar.status.measureLongUnnumbered, {
            ns: 'toolbar',
            max: MAX_MEASURE_BEATS,
          })
        : t(($) => $.toolbar.status.measureLong, {
            ns: 'toolbar',
            number: status.number,
            total: status.count ?? '?',
            max: MAX_MEASURE_BEATS,
          });
    case 'inProgress':
      return t(($) => $.toolbar.status.measureInProgress, {
        ns: 'toolbar',
        number: status.number ?? '',
        beats: formatBeats(status.beats),
        // Plural form; unknown beats use the general form.
        count: status.beats ?? Number.NaN,
      });
  }

  const beat = status.beat ?? '?';
  return status.number == null
    ? t(($) => $.toolbar.status.measureUnnumbered, {
        ns: 'toolbar',
        beat,
        of: status.of,
      })
    : t(($) => $.toolbar.status.measure, {
        ns: 'toolbar',
        number: status.number,
        total: status.count ?? '?',
        beat,
        of: status.of,
      });
});

const measureWarningAnchors = computed(() => {
  if (!showMeasureWarnings.value) {
    return [];
  }
  const { elements, measures } = measureAnalysis.value;
  return getWarningAnchors(elements, measures);
});

function getMeasureWarningMessage(measure: Measure) {
  return getWarningMessages(measure)
    .map((warning) => {
      switch (warning) {
        case 'tooLong':
          return t(($) => $.toolbar.measureFeedback.tooLong, {
            ns: 'toolbar',
            max: MAX_MEASURE_BEATS,
          });
        case 'beatsMismatch':
          return t(($) => $.toolbar.measureFeedback.beatsMismatch, {
            ns: 'toolbar',
            beats: formatBeats(measure.beats),
            expected: measure.expectedBeats,
          });
        case 'beatsMismatchLong':
          return t(($) => $.toolbar.measureFeedback.beatsMismatchLong, {
            ns: 'toolbar',
            max: MAX_MEASURE_BEATS,
            expected: measure.expectedBeats,
          });
        case 'beatsEndInsideNeume':
          return t(($) => $.toolbar.measureFeedback.beatsEndInsideNeume, {
            ns: 'toolbar',
            count: measure.expectedBeats!,
          });
        case 'beatsUnknown':
          return t(($) => $.toolbar.measureFeedback.beatsUnknown, {
            ns: 'toolbar',
          });
        case 'numberCutShort':
          return t(($) => $.toolbar.measureFeedback.numberCutShort, {
            ns: 'toolbar',
            count: measure.expectedBeats!,
          });
        case 'noNumber':
          return t(($) => $.toolbar.measureFeedback.noNumber, {
            ns: 'toolbar',
            beats: getBeatsLabel(measure),
          });
        case 'oddBeats':
          return t(($) => $.toolbar.measureFeedback.oddBeats, {
            ns: 'toolbar',
            beats: getBeatsLabel(measure),
          });
        case 'notWhole':
          return t(($) => $.toolbar.measureFeedback.notWhole, {
            ns: 'toolbar',
            beats: getBeatsLabel(measure),
          });
      }
    })
    .join(' ');
}

// Warnings depend only on the layout, not the selection, so they keep their
// identity while the selection moves.
const measureWarnings = computed(() => {
  const { elements } = measureAnalysis.value;
  const warnings = new Map<ScoreElement, BarWarningView>();
  for (const anchor of measureWarningAnchors.value) {
    const { measure } = anchor;
    warnings.set(elements[anchor.index], {
      inside: anchor.position === 'inside',
      message: getMeasureWarningMessage(measure),
      fitLabel: canFitBar(measure)
        ? t(($) => $.toolbar.measureFeedback.fitBar, {
            ns: 'toolbar',
            count: measure.expectedBeats!,
          })
        : null,
      renumberLabel: canFitNumber(measure)
        ? t(($) => $.toolbar.measureFeedback.fitNumber, {
            ns: 'toolbar',
            number: formatBeats(measure.beats),
          })
        : null,
      measure,
    });
  }

  return warnings;
});

// The spans of every measure can be many, so they too stay the same while the
// selection moves.
const allMeasureSpans = computed(() => {
  const { elements, measures } = measureAnalysis.value;
  return indexMeasureSpans(
    getMeasureSpans(elements, measures, [], measuresAreVisible.value),
  );
});

const measureFeedback = computed((): MeasureFeedbackView => {
  const { elements, measures } = measureAnalysis.value;
  return {
    spans: allMeasureSpans.value,
    currentSpans: indexMeasureSpans(
      getMeasureSpans(
        elements,
        measures,
        showCurrentMeasure.value ? currentMeasures.value : [],
        false,
      ),
    ),
    warnings: measureWarnings.value,
    barTicks: barsArePrinted(score.value.pageSetup.barStylePreset)
      ? null
      : unprintedBarsAreVisible.value
        ? 'all'
        : 'selected',
  };
});

// Drops a bar that closes a numbered measure at another number of beats, or
// changes the number to the beats. One undo step.
function fitMeasure(measure: Measure, change: 'bar' | 'number') {
  const analysis = measureAnalysis.value;
  applyMeasureEdit(
    fitNumberedMeasure(score.value.staff, analysis, measure, change),
  );
}

// Selects the next measure warning after the selection, wrapping around.
function goToNextMeasureWarning() {
  const { elements } = measureAnalysis.value;
  let position: number;
  const focus = measureFocus.value;
  if (focus != null) {
    position = focus.kind === 'bar' ? focus.index + 0.5 : focus.index;
  } else {
    position = selectedWorkspace.value.insertAtStart ? -1 : elements.length;
  }

  const anchor = findNextWarning(measureWarningAnchors.value, position);
  if (anchor == null) {
    return;
  }
  const element = elements[anchor.index];
  blurSelectedTextElement(selectedElementIndex.value);
  if (anchor.onBar && anchor.position === 'after') {
    selectBar(element);
  } else {
    selectedElement.value = element;
  }
  scrollElementIntoView(element);
}

const entryMode = computed({
  get: () => {
    return selectedWorkspace.value.entryMode;
  },
  set: (value: EntryMode) => {
    selectedWorkspace.value.entryMode = value;
  },
});

const currentFilePath = computed({
  get: () => {
    return selectedWorkspace.value.filePath;
  },
  set: (path: string | null) => {
    selectedWorkspace.value.filePath = path;
  },
});

const hasUnsavedChanges = computed(
  () => selectedWorkspace.value.hasUnsavedChanges,
);

function getPageStyle(page: Page) {
  return {
    minWidth: withZoom(score.value.pageSetup.pageWidth),
    maxWidth: withZoom(score.value.pageSetup.pageWidth),
    width: withZoom(score.value.pageSetup.pageWidth),
    height: withZoom(score.value.pageSetup.pageHeight),
    minHeight: withZoom(score.value.pageSetup.pageHeight),
    maxHeight: withZoom(score.value.pageSetup.pageHeight),
    overflow: page.footnoteOverflow ? 'visible' : undefined,
    marginBottom: page.footnoteOverflow
      ? withZoom(
          page.footnoteOverflowBottom - score.value.pageSetup.pageHeight + 20,
        )
      : undefined,
  } as StyleValue;
}

const pageVisibilityIntersection = computed(() => {
  // look ahead/behind 1 page
  const margin = score.value.pageSetup.pageHeight * zoom.value;

  return {
    root: pageBackgroundRef.value,
    rootMargin: `${margin}px 0px ${margin}px 0px`,
  } as IntersectionObserver;
});

const activeDialog = computed(
  () =>
    [
      { name: 'mode_key', open: modeKeyDialogIsOpen.value },
      { name: 'page_setup', open: pageSetupDialogIsOpen.value },
      { name: 'paragraph_styles', open: paragraphStylesDialogIsOpen.value },
      {
        name: 'initial_martyria_styles',
        open: initialMartyriaStylesDialogIsOpen.value,
      },
      {
        name: 'document_properties',
        open: documentPropertiesDialogIsOpen.value,
      },
      { name: 'playback_settings', open: playbackSettingsDialogIsOpen.value },
      {
        name: 'syllable_positioning',
        open: syllablePositioningDialogIsOpen.value,
      },
      {
        name: 'footnote_properties',
        open: footnotePropertiesDialogIsOpen.value,
      },
      { name: 'export', open: exportDialogIsOpen.value },
      { name: 'preferences', open: editorPreferencesDialogIsOpen.value },
      { name: 'about', open: aboutDialogIsOpen.value },
      { name: 'mcp_setup', open: mcpSetupDialogIsOpen.value },
    ].find((dialog) => dialog.open)?.name ?? null,
);
const dialogOpen = computed(() => activeDialog.value !== null);

// Running markers come from element content and positions, which change
// only when a layout is published, so read the raw pages: walking every
// element through reactive proxies was slow for long scores.
const runningMarkerPageMetadata = computed(() =>
  resolveRunningMarkerPageMetadata(pages.value.map((page) => toRaw(page))),
);

provide(
  editorPreferencesKey,
  computed(() => editorPreferences.value),
);

const throttled = {
  moveToPreviousLyricBox: throttle(
    keydownThrottleIntervalMs,
    moveToPreviousLyricBox,
  ),
  moveToNextLyricBox: throttle(keydownThrottleIntervalMs, moveToNextLyricBox),
  moveLeft: throttle(keydownThrottleIntervalMs, moveLeft),
  moveRight: throttle(keydownThrottleIntervalMs, moveRight),
  moveForward: throttle(keydownThrottleIntervalMs, moveForward),
  moveSelectionLeft: throttle(keydownThrottleIntervalMs, moveSelectionLeft),
  moveSelectionRight: throttle(keydownThrottleIntervalMs, moveSelectionRight),
  deleteSelectedElement: throttle(
    keydownThrottleIntervalMs,
    deleteSelectedElement,
  ),
  deletePreviousElement: throttle(
    keydownThrottleIntervalMs,
    deletePreviousElement,
  ),
  onFileMenuUndo: throttle(keydownThrottleIntervalMs, onFileMenuUndo),
  onFileMenuRedo: throttle(keydownThrottleIntervalMs, onFileMenuRedo),
  onCutScoreElements: throttle(keydownThrottleIntervalMs, onCutScoreElements),
  onCopyScoreElements: throttle(keydownThrottleIntervalMs, onCopyScoreElements),
  onFileMenuCopyAsHtml: throttle(
    keydownThrottleIntervalMs,
    onFileMenuCopyAsHtml,
  ),
  onPasteScoreElements: throttle(
    keydownThrottleIntervalMs,
    onPasteScoreElements,
  ),
  onSelectAllScoreElements: throttle(
    keydownThrottleIntervalMs,
    onSelectAllScoreElements,
  ),
  addQuantitativeNeume: throttle(
    keydownThrottleIntervalMs,
    addQuantitativeNeume,
  ),
  addTempo: throttle(keydownThrottleIntervalMs, addTempo),
  addAutoMartyria: throttle(keydownThrottleIntervalMs, addAutoMartyria),
  updateNoteAndSave: throttle(keydownThrottleIntervalMs, updateNoteAndSave),
  setKlasma: throttle(keydownThrottleIntervalMs, setKlasma),
  setGorgon: throttle(keydownThrottleIntervalMs, setGorgon),
  setSecondaryGorgon: throttle(keydownThrottleIntervalMs, setSecondaryGorgon),
  setFthoraNote: throttle(keydownThrottleIntervalMs, setFthoraNote),
  setFthoraMartyria: throttle(keydownThrottleIntervalMs, setFthoraMartyria),
  setMartyriaTempo: throttle(keydownThrottleIntervalMs, setMartyriaTempo),
  setAccidental: throttle(keydownThrottleIntervalMs, setAccidental),
  setTimeNeume: throttle(keydownThrottleIntervalMs, setTimeNeume),
  setMeasureNumber: throttle(keydownThrottleIntervalMs, setMeasureNumber),
  setBarType: throttle(keydownThrottleIntervalMs, setBarType),
  toggleBar: throttle(keydownThrottleIntervalMs, toggleBar),
  toggleBarBeforeSelection: throttle(
    keydownThrottleIntervalMs,
    toggleBarBeforeSelection,
  ),
  jumpToBar: throttle(keydownThrottleIntervalMs, jumpToBar),
  setIson: throttle(keydownThrottleIntervalMs, setIson),
  setTie: throttle(keydownThrottleIntervalMs, setTie),
  setVocalExpression: throttle(keydownThrottleIntervalMs, setVocalExpression),
  updateMartyria: throttle(keydownThrottleIntervalMs, updateMartyria),
  onEditorViewportResize: throttle(250, onEditorViewportResize),
  onScroll: throttle(250, onScroll),
};
const saveDebounced = debounce(250, save);
const ZOOM_WHEEL_DELTA_THRESHOLD = 80;
const ZOOM_WHEEL_DELTA_RESET_DELAY_MS = 200;
let zoomWheelDelta = 0;
let zoomWheelResetTimeout: number | null = null;

if (isDevelopment.value) {
  for (const [key, val] of Object.entries(throttled)) {
    if (val == null) {
      throw new Error(`Missing initialization for throttled method '${key}'`);
    }
  }
}

watch(zoom, () => {
  document.documentElement.style.setProperty('--zoom', zoom.value.toString());
});

watch(
  () => [
    zoomFitMode.value,
    score.value.pageSetup.pageWidth,
    score.value.pageSetup.pageHeight,
    score.value.pageSetup.innerPageWidth,
    score.value.pageSetup.leftMargin,
    score.value.pageSetup.rightMargin,
    score.value.pageSetup.facingPages,
    score.value.pageSetup.direction,
    score.value.pageSetup.firstPageNumber,
  ],
  () => {
    if (zoomFitMode.value != null) {
      nextTick(performZoomToFit);
    }
  },
  { flush: 'post' },
);

watch(
  () => getCurrentPhysicalPageNumber(),
  () => {
    if (zoomFitMode.value === 'text-width') {
      alignZoomFitScroll(zoomFitMode.value, zoom.value);
    }
  },
  { flush: 'post' },
);

watch(
  [selectedWorkspace, currentFilePath],
  ([workspace, path], [previousWorkspace, previousPath]) => {
    window.document.title = windowTitle.value;

    // Tab switches already lay out the new workspace. A rename can change
    // the measured height of headers and footers that use filename tokens.
    if (
      workspace === previousWorkspace &&
      path !== previousPath &&
      settleFootnoteReferences.value
    ) {
      save();
    }
  },
);

// Selecting anything leaves the start of the staff. Sync, so a later
// clearSelection() in the same tick returns to the end of the staff.
watch(
  () => !isNothingSelected(),
  (somethingSelected) => {
    if (somethingSelected) {
      selectedWorkspace.value.insertAtStart = false;
    }
  },
  { flush: 'sync' },
);

watch(selectedWorkspaceId, () => {
  window.document.title = windowTitle.value;

  if (paneVisibility.value.lyrics) {
    initializeStaffLyricsPane();
  }
});

// Keep this before the annotation post-flush watcher; handoff focus depends on declaration order.
watch(
  selectedRichTextBoxElement,
  (element) => {
    if (element == null) {
      clearActiveEditor();
      clearPreferredRichTextBoxFocusTarget();
      return;
    }

    if (preferredRichTextBoxFocusTarget.value?.element !== element) {
      clearPreferredRichTextBoxFocusTarget();
    }

    if (!isActiveEditorForOwner(element)) {
      focusSelectedRichTextBoxEditor(element);
    }
  },
  { flush: 'post' },
);

// Keep previous-annotation cleanup owner-scoped so handoff does not clear a new rich-text editor.
watch(
  () => selectedWorkspace.value.selectedAnnotationElement,
  (annotation, previousAnnotation) => {
    if (previousAnnotation != null) {
      clearActiveEditor(previousAnnotation);
    }

    if (annotation != null && !isActiveEditorForOwner(annotation)) {
      // Single-click selection should not enter annotation editing; double-click
      // and new empty annotations manage their own focus paths.
      clearActiveEditor();
    }
  },
  { flush: 'post' },
);

watch(
  paneVisibility,
  () => {
    const visibility: WorkspacePaneVisibility = {
      ...paneVisibility.value,
    };

    EventBus.$emit(IpcRendererChannels.SetWorkspacePaneVisibility, visibility);
  },
  { deep: true, immediate: true },
);

watch(
  canCopyElementLink,
  (enabled) => {
    EventBus.$emit(IpcRendererChannels.SetCopyElementLinkEnabled, enabled);
  },
  { immediate: true },
);

watch(
  canInsertBar,
  (enabled) => {
    EventBus.$emit(IpcRendererChannels.SetInsertBarEnabled, enabled);
  },
  { immediate: true },
);

watch(
  canInsertBarBefore,
  (enabled) => {
    EventBus.$emit(IpcRendererChannels.SetInsertBarBeforeEnabled, enabled);
  },
  { immediate: true },
);

watch(
  canNavigateWorkspaceTabs,
  (enabled) => {
    EventBus.$emit(
      IpcRendererChannels.SetWorkspaceTabNavigationEnabled,
      enabled,
    );
  },
  { immediate: true },
);

watch(
  statusBarIsVisible,
  (visible) => {
    EventBus.$emit(IpcRendererChannels.SetStatusBarVisibility, visible);
  },
  { immediate: true },
);

watch(statusBarIsVisible, (visible) => {
  editorEnvironment.value.statusBarIsVisible = visible;
  saveEditorEnvironment();
});

watch(
  measuresAreVisible,
  (visible) => {
    EventBus.$emit(IpcRendererChannels.SetMeasuresVisibility, visible);
  },
  { immediate: true },
);

watch(
  unprintedBarsAreVisible,
  (visible) => {
    EventBus.$emit(IpcRendererChannels.SetUnprintedBarsVisibility, visible);
  },
  { immediate: true },
);

watch(measuresAreVisible, (visible) => {
  editorEnvironment.value.measuresAreVisible = visible;
  saveEditorEnvironment();
});

watch(unprintedBarsAreVisible, (visible) => {
  editorEnvironment.value.unprintedBarsAreVisible = visible;
  saveEditorEnvironment();
});

watch(
  () =>
    ({
      zoom: zoom.value,
      zoomFitMode: zoomFitMode.value,
    }) as WorkspaceZoomState,
  (state) => {
    EventBus.$emit(IpcRendererChannels.SetWorkspaceZoomState, state);
  },
  { immediate: true },
);

watch(isLyricsManagerOpen, (isOpen, wasOpen) => {
  if (isOpen && !wasOpen) {
    initializeStaffLyricsPane();
  }
});

watch(hasUnsavedChanges, () => {
  window.document.title = windowTitle.value;
});

watch(playbackSettingsDialogIsOpen, (isOpen, wasOpen) => {
  if (!isOpen && wasOpen) {
    saveAudioOptions();
  }
});

function onLayoutFontsChanged() {
  layoutChanges = null;
  liveLayout.clearMeasurements();
  invalidateLiveLayout();
  saveDebounced();
}
onBeforeUnmount(() => {
  saveDebounced.cancel();
  document.fonts.removeEventListener('loadingdone', onLayoutFontsChanged);
  document.fonts.removeEventListener('loadingerror', onLayoutFontsChanged);
});
onMounted(() => {
  document.fonts.addEventListener('loadingdone', onLayoutFontsChanged);
  document.fonts.addEventListener('loadingerror', onLayoutFontsChanged);
  const savedAudioOptions = localStorage.getItem('audioOptionsDefault');

  if (savedAudioOptions != null) {
    Object.assign(audioOptions, JSON.parse(savedAudioOptions));

    // -Infinity is not valid JSON, so it is serialized as null.
    // Deserialize as -Infinity
    audioOptions.volumeIson = audioOptions.volumeIson ?? -Infinity;
    audioOptions.volumeMelody = audioOptions.volumeMelody ?? -Infinity;
  }

  syncDeveloperPanelsFromPreferencesOnStartup();
  editorPreferencesHydrated.value = true;

  window.addEventListener('keydown', onKeydown);
  window.addEventListener('keyup', onKeyup);
  window.addEventListener('resize', throttled.onEditorViewportResize);

  if (pageBackgroundRef.value != null) {
    observePageBackgroundResize(pageBackgroundRef.value, () => {
      throttled.onEditorViewportResize();
    });
  }

  if (workspaceTabStripRef.value != null) {
    observeWorkspaceTabStripResize(workspaceTabStripRef.value, () => {
      scheduleWorkspaceTabLayout();
    });
    scheduleWorkspaceTabLayout();
  }

  EventBus.$on(IpcMainChannels.CloseWorkspaces, onCloseWorkspaces);
  EventBus.$on(IpcMainChannels.CloseApplication, onCloseApplication);

  EventBus.$on(IpcMainChannels.FileMenuNewScore, onFileMenuNewScore);
  EventBus.$on(IpcMainChannels.FileMenuOpenScore, onFileMenuOpenScore);
  EventBus.$on(IpcMainChannels.FileMenuPrint, onFileMenuPrint);
  EventBus.$on(IpcMainChannels.FileMenuSave, onFileMenuSave);
  EventBus.$on(IpcMainChannels.FileMenuSaveAs, onFileMenuSaveAs);
  EventBus.$on(IpcMainChannels.FileMenuPageSetup, onFileMenuPageSetup);
  EventBus.$on(
    IpcMainChannels.FileMenuParagraphStyles,
    onFileMenuParagraphStyles,
  );
  EventBus.$on(
    IpcMainChannels.FileMenuInitialMartyriaStyles,
    onFileMenuInitialMartyriaStyles,
  );
  EventBus.$on(
    IpcMainChannels.FileMenuDocumentProperties,
    onFileMenuDocumentProperties,
  );
  EventBus.$on(IpcMainChannels.FileMenuImportOcr, onFileMenuImportOcr);
  EventBus.$on(IpcMainChannels.FileMenuExportAsPdf, onFileMenuExportAsPdf);
  EventBus.$on(IpcMainChannels.FileMenuExportAsHtml, onFileMenuExportAsHtml);
  EventBus.$on(
    IpcMainChannels.FileMenuExportAsMusicXml,
    onFileMenuExportAsMusicXml,
  );
  EventBus.$on(IpcMainChannels.FileMenuExportAsLatex, onFileMenuExportAsLatex);
  EventBus.$on(IpcMainChannels.FileMenuExportAsImage, onFileMenuExportAsImage);
  EventBus.$on(IpcMainChannels.FileMenuUndo, onFileMenuUndo);
  EventBus.$on(IpcMainChannels.FileMenuRedo, onFileMenuRedo);
  EventBus.$on(IpcMainChannels.FileMenuCut, onFileMenuCut);
  EventBus.$on(IpcMainChannels.FileMenuCopy, onFileMenuCopy);
  EventBus.$on(IpcMainChannels.FileMenuCopyAsHtml, onFileMenuCopyAsHtml);
  EventBus.$on(IpcMainChannels.FileMenuCopyFormat, onFileMenuCopyFormat);
  EventBus.$on(IpcMainChannels.FileMenuPaste, onFileMenuPaste);
  EventBus.$on(
    IpcMainChannels.FileMenuPasteWithLyrics,
    onFileMenuPasteWithLyrics,
  );
  EventBus.$on(IpcMainChannels.FileMenuSelectAll, onFileMenuSelectAll);
  EventBus.$on(IpcMainChannels.FileMenuPasteFormat, onFileMenuPasteFormat);
  EventBus.$on(IpcMainChannels.FileMenuFind, onFileMenuFind);
  EventBus.$on(IpcMainChannels.FileMenuGoToStart, onFileMenuGoToStart);
  EventBus.$on(IpcMainChannels.FileMenuGoToEnd, onFileMenuGoToEnd);
  EventBus.$on(
    IpcMainChannels.FileMenuWindowPreviousTab,
    onFileMenuWindowPreviousTab,
  );
  EventBus.$on(IpcMainChannels.FileMenuWindowNextTab, onFileMenuWindowNextTab);
  EventBus.$on(
    IpcMainChannels.FileMenuViewPaneVisibility,
    onFileMenuViewPaneVisibility,
  );
  EventBus.$on(
    IpcMainChannels.FileMenuViewStatusBarVisibility,
    onFileMenuViewStatusBarVisibility,
  );
  EventBus.$on(
    IpcMainChannels.FileMenuViewMeasuresVisibility,
    onFileMenuViewMeasuresVisibility,
  );
  EventBus.$on(
    IpcMainChannels.FileMenuViewUnprintedBarsVisibility,
    onFileMenuViewUnprintedBarsVisibility,
  );
  EventBus.$on(
    IpcMainChannels.FileMenuGoToNextMeasureWarning,
    onFileMenuGoToNextMeasureWarning,
  );
  EventBus.$on(
    IpcMainChannels.FileMenuViewResetLayout,
    onFileMenuViewResetLayout,
  );
  EventBus.$on(IpcMainChannels.FileMenuViewZoom, onFileMenuViewZoom);
  EventBus.$on(IpcMainChannels.FileMenuPreferences, onFileMenuPreferences);
  EventBus.$on(IpcMainChannels.OpenAboutDialog, onOpenAboutDialog);
  EventBus.$on(IpcMainChannels.OpenMcpSetupDialog, onOpenMcpSetupDialog);
  EventBus.$on(
    IpcMainChannels.FileMenuInsertAnnotation,
    onFileMenuInsertAnnotation,
  );
  EventBus.$on(
    IpcMainChannels.FileMenuInsertAlternateLine,
    onFileMenuInsertAlternateLine,
  );
  EventBus.$on(IpcMainChannels.FileMenuInsertTextBox, onFileMenuInsertTextBox);
  EventBus.$on(
    IpcMainChannels.FileMenuInsertRichTextBox,
    onFileMenuInsertRichTextBox,
  );
  EventBus.$on(IpcMainChannels.FileMenuInsertModeKey, onFileMenuInsertModeKey);
  EventBus.$on(
    IpcMainChannels.FileMenuInsertDropCapBefore,
    onFileMenuInsertDropCapBefore,
  );
  EventBus.$on(IpcMainChannels.FileMenuInsertBar, onFileMenuInsertBar);
  EventBus.$on(
    IpcMainChannels.FileMenuInsertSubdivision,
    onFileMenuInsertSubdivision,
  );
  EventBus.$on(
    IpcMainChannels.FileMenuInsertBarBefore,
    onFileMenuInsertBarBefore,
  );
  EventBus.$on(
    IpcMainChannels.FileMenuInsertSubdivisionBefore,
    onFileMenuInsertSubdivisionBefore,
  );
  EventBus.$on(
    IpcMainChannels.FileMenuInsertDropCapAfter,
    onFileMenuInsertDropCapAfter,
  );
  EventBus.$on(IpcMainChannels.FileMenuInsertImage, onFileMenuInsertImage);
  EventBus.$on(IpcMainChannels.FileMenuInsertHeader, onFileMenuInsertHeader);
  EventBus.$on(IpcMainChannels.FileMenuInsertFooter, onFileMenuInsertFooter);
  EventBus.$on(
    IpcMainChannels.FileMenuEditCopyElementLink,
    onFileMenuEditCopyElementLink,
  );
  EventBus.$on(
    IpcMainChannels.FileMenuGenerateTestFile,
    onFileMenuGenerateTestFile,
  );

  EventBus.$on(AudioServiceEventNames.EventPlay, onAudioServiceEventPlay);

  EventBus.$on(AudioServiceEventNames.Stop, onAudioServiceStop);
  observeSelectedHistory();
});

onBeforeUnmount(() => {
  unsubscribeHistory?.();
  unsubscribeLayoutChanges?.();

  // Remove the debugging variable from window
  (window as any)._editor = undefined;

  if (workspaceTabLayoutFrameId != null) {
    window.cancelAnimationFrame(workspaceTabLayoutFrameId);
    workspaceTabLayoutFrameId = null;
  }
  workspaceTabLayoutPending = false;
  recoverySnapshotTimers.forEach((timer) => window.clearTimeout(timer));
  recoverySnapshotTimers.clear();

  window.removeEventListener('keydown', onKeydown);
  window.removeEventListener('keyup', onKeyup);
  window.removeEventListener('resize', throttled.onEditorViewportResize);
  clearZoomWheelDeltaReset();
  saveEditorEnvironment();

  EventBus.$off(IpcMainChannels.CloseWorkspaces, onCloseWorkspaces);
  EventBus.$off(IpcMainChannels.CloseApplication, onCloseApplication);

  EventBus.$off(IpcMainChannels.FileMenuNewScore, onFileMenuNewScore);
  EventBus.$off(IpcMainChannels.FileMenuOpenScore, onFileMenuOpenScore);
  EventBus.$off(IpcMainChannels.FileMenuPrint, onFileMenuPrint);
  EventBus.$off(IpcMainChannels.FileMenuSave, onFileMenuSave);
  EventBus.$off(IpcMainChannels.FileMenuSaveAs, onFileMenuSaveAs);
  EventBus.$off(IpcMainChannels.FileMenuPageSetup, onFileMenuPageSetup);
  EventBus.$off(
    IpcMainChannels.FileMenuParagraphStyles,
    onFileMenuParagraphStyles,
  );
  EventBus.$off(
    IpcMainChannels.FileMenuInitialMartyriaStyles,
    onFileMenuInitialMartyriaStyles,
  );
  EventBus.$off(
    IpcMainChannels.FileMenuDocumentProperties,
    onFileMenuDocumentProperties,
  );
  EventBus.$off(IpcMainChannels.FileMenuExportAsPdf, onFileMenuExportAsPdf);
  EventBus.$off(IpcMainChannels.FileMenuExportAsHtml, onFileMenuExportAsHtml);
  EventBus.$off(
    IpcMainChannels.FileMenuExportAsMusicXml,
    onFileMenuExportAsMusicXml,
  );
  EventBus.$off(IpcMainChannels.FileMenuExportAsLatex, onFileMenuExportAsLatex);
  EventBus.$off(IpcMainChannels.FileMenuExportAsImage, onFileMenuExportAsImage);
  EventBus.$off(IpcMainChannels.FileMenuUndo, onFileMenuUndo);
  EventBus.$off(IpcMainChannels.FileMenuRedo, onFileMenuRedo);
  EventBus.$off(IpcMainChannels.FileMenuCut, onFileMenuCut);
  EventBus.$off(IpcMainChannels.FileMenuCopy, onFileMenuCopy);
  EventBus.$off(IpcMainChannels.FileMenuCopyAsHtml, onFileMenuCopyAsHtml);
  EventBus.$off(IpcMainChannels.FileMenuCopyFormat, onFileMenuCopyFormat);
  EventBus.$off(IpcMainChannels.FileMenuPaste, onFileMenuPaste);
  EventBus.$off(
    IpcMainChannels.FileMenuPasteWithLyrics,
    onFileMenuPasteWithLyrics,
  );
  EventBus.$off(IpcMainChannels.FileMenuSelectAll, onFileMenuSelectAll);
  EventBus.$off(IpcMainChannels.FileMenuPasteFormat, onFileMenuPasteFormat);
  EventBus.$off(IpcMainChannels.FileMenuFind, onFileMenuFind);
  EventBus.$off(IpcMainChannels.FileMenuGoToStart, onFileMenuGoToStart);
  EventBus.$off(IpcMainChannels.FileMenuGoToEnd, onFileMenuGoToEnd);
  EventBus.$off(
    IpcMainChannels.FileMenuWindowPreviousTab,
    onFileMenuWindowPreviousTab,
  );
  EventBus.$off(IpcMainChannels.FileMenuWindowNextTab, onFileMenuWindowNextTab);
  EventBus.$off(
    IpcMainChannels.FileMenuViewPaneVisibility,
    onFileMenuViewPaneVisibility,
  );
  EventBus.$off(
    IpcMainChannels.FileMenuViewStatusBarVisibility,
    onFileMenuViewStatusBarVisibility,
  );
  EventBus.$off(
    IpcMainChannels.FileMenuViewMeasuresVisibility,
    onFileMenuViewMeasuresVisibility,
  );
  EventBus.$off(
    IpcMainChannels.FileMenuViewUnprintedBarsVisibility,
    onFileMenuViewUnprintedBarsVisibility,
  );
  EventBus.$off(
    IpcMainChannels.FileMenuGoToNextMeasureWarning,
    onFileMenuGoToNextMeasureWarning,
  );
  EventBus.$off(
    IpcMainChannels.FileMenuViewResetLayout,
    onFileMenuViewResetLayout,
  );
  EventBus.$off(IpcMainChannels.FileMenuViewZoom, onFileMenuViewZoom);
  EventBus.$off(IpcMainChannels.FileMenuPreferences, onFileMenuPreferences);
  EventBus.$off(IpcMainChannels.OpenAboutDialog, onOpenAboutDialog);
  EventBus.$off(IpcMainChannels.OpenMcpSetupDialog, onOpenMcpSetupDialog);
  EventBus.$off(
    IpcMainChannels.FileMenuInsertAnnotation,
    onFileMenuInsertAnnotation,
  );
  EventBus.$off(
    IpcMainChannels.FileMenuInsertAlternateLine,
    onFileMenuInsertAlternateLine,
  );
  EventBus.$off(IpcMainChannels.FileMenuInsertTextBox, onFileMenuInsertTextBox);
  EventBus.$off(
    IpcMainChannels.FileMenuInsertRichTextBox,
    onFileMenuInsertRichTextBox,
  );
  EventBus.$off(IpcMainChannels.FileMenuInsertModeKey, onFileMenuInsertModeKey);
  EventBus.$off(
    IpcMainChannels.FileMenuInsertDropCapBefore,
    onFileMenuInsertDropCapBefore,
  );
  EventBus.$off(IpcMainChannels.FileMenuInsertBar, onFileMenuInsertBar);
  EventBus.$off(
    IpcMainChannels.FileMenuInsertSubdivision,
    onFileMenuInsertSubdivision,
  );
  EventBus.$off(
    IpcMainChannels.FileMenuInsertBarBefore,
    onFileMenuInsertBarBefore,
  );
  EventBus.$off(
    IpcMainChannels.FileMenuInsertSubdivisionBefore,
    onFileMenuInsertSubdivisionBefore,
  );
  EventBus.$off(
    IpcMainChannels.FileMenuInsertDropCapAfter,
    onFileMenuInsertDropCapAfter,
  );
  EventBus.$off(IpcMainChannels.FileMenuInsertImage, onFileMenuInsertImage);
  EventBus.$off(IpcMainChannels.FileMenuInsertHeader, onFileMenuInsertHeader);
  EventBus.$off(IpcMainChannels.FileMenuInsertFooter, onFileMenuInsertFooter);
  EventBus.$off(
    IpcMainChannels.FileMenuEditCopyElementLink,
    onFileMenuEditCopyElementLink,
  );
  EventBus.$off(
    IpcMainChannels.FileMenuGenerateTestFile,
    onFileMenuGenerateTestFile,
  );

  EventBus.$off(AudioServiceEventNames.EventPlay, onAudioServiceEventPlay);

  EventBus.$off(AudioServiceEventNames.Stop, onAudioServiceStop);

  clearPendingLyricsAssignments();

  audioService.dispose();
});

async function initialize() {
  // Attach a small debugging surface without relying on the component proxy.
  (window as any)._editor = {
    elements: activeElements,
    score,
    selectedElement,
    selectedWorkspace,
    workspaces,
    ...(reportLayoutReuse && {
      layoutDiagnostics: {
        results: layoutResults,
        get forceFull() {
          return forceFullLayout;
        },
      },
    }),
    ...(layoutProfilingEnabled && {
      layoutProfile: {
        setGorgon,
        updateLyrics,
        toggleLineBreak,
        flushRender: () => nextTick(),
        updateZoom,
        saveFile: () => saveWorkspace(selectedWorkspace.value),
        async measureAllTextBoxes() {
          const workspace = toRaw(selectedWorkspace.value);
          const boxes = new Set(getResizableTextBoxes(workspace.score));
          const start = performance.now();
          const heights = await liveLayoutMeasurement.start(
            workspace,
            undefined,
            boxes,
          );
          return {
            duration: performance.now() - start,
            boxes: boxes.size,
            heights: heights.map(({ element, height }) => [element.id, height]),
          };
        },
      },
    }),
    ...(layoutVerificationEnabled && {
      layoutTest: {
        history: () => ({ canUndo: canUndo.value, canRedo: canRedo.value }),
        setEntryMode: updateEntryMode,
        addQuantitativeNeume,
        addAutoMartyria,
        insertModeKeyWithAmbitus() {
          const element = createDefaultModeKey(score.value.pageSetup);
          element.showAmbitus = true;
          insertScoreElement(element);
          save();
        },
        updateNoteFthora,
        updateLyrics,
        updateModeKey,
        updateMartyria,
        setIson,
        cycleBarOn(element: ScoreElement, role: BarRole) {
          applyBarEdit(
            cycleBar(
              activeStaff.value,
              element,
              role,
              score.value.pageSetup.barHeight,
            ),
          );
        },
        toggleLineBreak,
        togglePageBreak,
        deleteSelectedElement,
        replayHistory,
        lineForElement: (element: ScoreElement) =>
          pages.value[element.page - 1]?.lines[element.line - 1],
        // Footnote edits that leave the main staff active, so later edits
        // still target it.
        toggleFootnote(reference: FootnoteAnchorElement) {
          commandService.value.executeAsBatch(
            reference.footnoteId === null
              ? planFootnoteInsertion(selectedWorkspace.value, reference)
                  .commands
              : planFootnoteRemoval(score.value, reference),
          );
          save();
        },
        appendToFootnote(id: string, neume: QuantitativeNeume | 'Martyria') {
          activateFootnote(id);
          selectedWorkspace.value.insertAtStart = false;
          updateEntryMode(EntryMode.Insert);
          if (neume === 'Martyria') {
            addAutoMartyria();
          } else {
            addQuantitativeNeume(neume);
          }
          activateFootnote(null);
        },
        setFootnoteMarker(id: string, marker: string | null) {
          const footnote = score.value.footnotes.find(
            (body) => body.id === id,
          )!;
          commandService.value.execute(
            footnoteMarkerUpdateCommand(footnote, marker),
          );
          save();
        },
        flushRender: () => nextTick(),
        // Starts live settlement now instead of waiting for idle.
        awaitSettledLayout: () => awaitSettledLayout(selectedWorkspace.value),
        // Observes idle settlement without starting it.
        isSettled: () => liveLayout.isSettled,
        waitingForBlur: () => liveLayout.waitingForBlur,
        idleStartedAt: () => liveLayout.idleStartedAt,
        settlementEnabled: () => settleFootnoteReferences.value,
        // Compares a live editor's settled geometry with full layout.
        setForceFullLayout(value: boolean) {
          forceFullLayout = value;
        },
      },
    }),
  };

  try {
    const fontLoader = (document as any).fonts;

    const loadSystemFontsPromise = fontCatalog
      .init()
      .then(() => (fonts.value = fontCatalog.systemFamilies()));
    const bundledFontLoadPromises = getBundledFontLoadDescriptors().map(
      (descriptor) => fontLoader.load(descriptor),
    );

    // Must load all bundled faces before loading any documents, otherwise the
    // first text measurements can use fallback metrics.
    await Promise.all([
      loadSystemFontsPromise,
      ...bundledFontLoadPromises,
      fontLoader.ready,
    ]);

    await load();
  } catch (error) {
    console.error(error);
  } finally {
    isLoading.value = false;
    editorAutomation.ready();
  }
}

const { resolvedDefaultLyricsStyle, getResolvedMarginsForPage } =
  useScoreRendering(score, zoom);

// With nothing selected, a caret marks the insertion slot at the start or end
// of the active staff, so it is clear where typed neumes will go.
const insertionCaret = computed<InsertionCaret | null>(() => {
  if (!isNothingSelected()) {
    return null;
  }
  const atStart = selectedWorkspace.value.insertAtStart;
  const footnoteId = selectedWorkspace.value.activeFootnoteId;
  const element = atStart
    ? activeElements.value[0]
    : activeElements.value.at(-1);
  if (element == null) {
    return footnoteId === null
      ? { kind: 'page', pageNumber: 1 }
      : { kind: 'emptyFootnote', footnoteId };
  }
  if (!atStart && footnoteId === null && element.pageBreak) {
    const lastPage = pages.value.at(-1);
    if (lastPage?.lines.length === 0) {
      return { kind: 'page', pageNumber: lastPage.physicalPageNumber };
    }
  }
  return { kind: 'element', element, after: !atStart };
});

const pageInteraction = computed(() => ({
  isSelected,
  isAudioSelected,
  selectedLyrics: selectedLyrics.value,
  selectedHeaderFooterElement: selectedHeaderFooterElement.value,
  selectedAnnotationElement: selectedWorkspace.value.selectedAnnotationElement,
  selectedAlternateLineElement:
    selectedWorkspace.value.selectedAlternateLineElement,
  activeFootnoteId: selectedWorkspace.value.activeFootnoteId,
  insertionCaret: insertionCaret.value,
  isLyricsLocked: (element: ScoreElement) =>
    staffForElement(element)?.lyrics.locked ?? true,
  selectedBar: selectedBar.value,
  measureFeedback: measureFeedback.value,
}));
const pageHandlers: ScorePageHandlers = {
  selectElement: (element) => {
    selectedElement.value = element;
  },
  // Neumes are selected on mouse press, before the browser moves focus. Blur
  // first, so that a focused field commits to the element it was editing.
  pressNeume: (element) => {
    blurActiveElement();
    selectedElement.value = element;
  },
  pressNeumeRange: (element) => {
    blurActiveElement();
    setSelectionRange(element);
  },
  fitMeasure,
  selectBar: (bar) => {
    // A bar inside a neume is not a stop; clicking it selects the neume.
    const raw = toRaw(bar);
    for (const staff of score.value.staves) {
      if (toRaw(staff.startBar) === raw) {
        selectBar(staff);
        return;
      }
      // A staff can be long, so search it without its proxies.
      const elements = toRaw(staff.elements);
      const index = elements.findIndex(
        (element) =>
          getOwnedBar(element) === raw ||
          (element instanceof NoteElement && element.barInside === raw),
      );
      if (index >= 0) {
        const element = staff.elements[index];
        if (elements[index].barAfter === raw) {
          selectBar(element);
        } else {
          selectedElement.value = element;
        }
        return;
      }
    }
  },
  activateFootnote: (id) => activateFootnote(id),
  returnToFootnoteReference: (element) => {
    selectedElement.value = element;
    scrollElementIntoView(element);
  },
  selectLyrics: (element) => {
    selectedLyrics.value = element;
  },
  selectHeaderFooter: (element) => {
    selectedHeaderFooterElement.value = element;
  },
  selectHeaderRichTextBox,
  selectFooterRichTextBox,
  showPropertiesPaneForRichTextNeume,
  onScoreElementContextMenu,
  openSyllablePositioningDialog,
  openModeKeyDialog,
  editModeKey: openRichTextModeKeyEditDialog,
  focusLyrics: focusClickedLyric,
  updateLyrics,
  updateDropCapContent,
  updateTextBox,
  blurTextBox: resumeLayoutAfterTextBlur,
  updateTextBoxHeight,
  updateRichTextBox,
  updateRichTextBoxHeight,
  updateAnnotation,
  removeAnnotation,
  setSelectedAnnotation,
  updateAlternateLine,
  setSelectedAlternateLine,
  resizeImage: (size) =>
    updateImageBox(selectedElement.value as ImageBoxElement, {
      imageWidth: size.width,
      imageHeight: size.height,
    }),
};

const {
  automation: editorAutomation,
  disposeWorkspace: disposeAutomationWorkspace,
  workspaceTextBoxMeasurement,
  workspacePageMeasurement,
  completePageMeasurement,
  failPageMeasurement,
  completeWorkspaceTextBoxMeasurement,
  failWorkspaceTextBoxMeasurement,
} = useEditorDocumentAutomation({
  enabled: !isBrowser.value,
  workspaces: () => workspaces.value as Workspace[],
  selectedWorkspace: () => selectedWorkspace.value,
  createScore: createDefaultScore,
  addWorkspace(workspace) {
    workspace.tempFileName = getTempFilename();
    addWorkspace(workspace);
  },
  removeWorkspace,
  selectWorkspace(workspace) {
    selectedWorkspace.value = workspace;
  },
  prepare: prepareWorkspaceForSerialization,
  changed(workspace) {
    if (workspace.id === selectedWorkspace.value.id) {
      save();
    } else {
      scheduleRecoverySnapshot(workspace);
    }
  },
  fonts: () => [
    ...fontCatalog.bundledFamilies(),
    ...fontCatalog.systemFamilies(),
  ],
  async saved(workspace) {
    await discardRecoverySnapshot(workspace.id);
  },
  recover: persistRecoverySnapshot,
  close: async (workspace) => {
    removeWorkspace(workspace);
    if (workspaces.value.length === 0) {
      onFileMenuNewScore();
    }
    return await discardRecoverySnapshot(workspace.id);
  },
  snapshot: createScoreRenderSnapshot,
  awaitSettledLayout,
  busyState() {
    if (isLoading.value) {
      return { reason: 'loading' };
    }

    if (closingWorkspaceIds.size > 0) {
      return {
        reason: 'workspace_closing',
        documentIds: [...closingWorkspaceIds],
      };
    }
    if (activeDialog.value) {
      return { reason: 'dialog_open', dialog: activeDialog.value };
    }
    if (recoveryDialogIsOpen.value) {
      return { reason: 'dialog_open', dialog: 'recovery' };
    }
    if (printMode.value) {
      return { reason: 'printing' };
    }
    return null;
  },
});

void initialize();

function formatDeveloperBox(box: ElementOverlayBox) {
  const lines = [
    `x=${formatDeveloperNumber(box.left)}`,
    `y=${formatDeveloperNumber(box.top)}`,
    `height=${formatDeveloperNumber(box.height)}`,
    `width=${formatDeveloperNumber(box.width)}`,
  ];

  if (box.kind != null) {
    lines.push(`type=${box.kind}`);
  }

  return lines.join('\n');
}

function formatDeveloperPageBox(element: ScoreElement, box: ElementOverlayBox) {
  return formatDeveloperBox(getDeveloperPageBox(element, box));
}

function formatDeveloperCollisionBoxes(
  element: ScoreElement,
  boxes: ElementOverlayBox[],
) {
  if (boxes.length === 0) {
    return '0';
  }

  return boxes
    .map((box, index) => {
      return `box ${index + 1}\n${formatDeveloperPageBox(element, box)}`;
    })
    .join('\n\n');
}

function getDeveloperPageBox(element: ScoreElement, box: ElementOverlayBox) {
  const elementLeft = rtl.value
    ? score.value.pageSetup.pageWidth - element.x - element.width
    : element.x;

  return {
    ...box,
    left: elementLeft + box.left,
    top: element.y + box.top,
  };
}

function formatDeveloperNumber(value: number) {
  return Number.isFinite(value) ? value.toFixed(2) : String(value);
}

function getTempFilename() {
  return `Untitled-${untitledIndex++}`;
}

function getFileName(workspace: Workspace, showUnsavedChanges: boolean = true) {
  const unsavedChangesMarker =
    workspace.hasUnsavedChanges && showUnsavedChanges ? '*' : '';
  const recoveredMarker = workspace.isRecovered
    ? ` (${t(($) => $.model.recovered, { ns: 'model' })})`
    : '';

  if (workspace.filePath != null) {
    const fileName = getFileNameFromPath(workspace.filePath);
    return `${unsavedChangesMarker}${fileName}${recoveredMarker}`;
  } else {
    return `${unsavedChangesMarker}${workspace.tempFileName}${recoveredMarker}`;
  }
}

function getErrorMessage(error: unknown, fallback: string) {
  if (error instanceof Error) {
    return error.message;
  }

  if (typeof error === 'string') {
    return error;
  }

  return fallback;
}

function showErrorToast(
  message: string,
  error: unknown,
  options: { id?: string | number; fallback: string },
) {
  toast.error(message, {
    id: options.id,
    description: getErrorMessage(error, options.fallback),
  });
}

function showReplyErrorToast(
  message: string,
  reply: { errorMessage?: string },
  fallback: string,
  id?: string | number,
) {
  toast.error(message, {
    id,
    description: reply.errorMessage ?? fallback,
  });
}

function showExportReplyToast(
  reply: ExportWorkspaceReplyArgs,
  successMessage: string,
  errorMessage: string,
  fallbackErrorDescription: string,
  toastId?: string | number,
) {
  if (reply.success) {
    toast.success(successMessage, {
      id: toastId,
      description: reply.filePath,
    });
    return true;
  }

  if (!reply.canceled) {
    showReplyErrorToast(errorMessage, reply, fallbackErrorDescription, toastId);
  } else if (toastId != null) {
    toast.dismiss(toastId);
  }

  return false;
}

function getHeaderForPageIndex(pageIndex: number) {
  const pageNumber = pages.value[pageIndex]?.physicalPageNumber ?? 1;
  const isChapterOpening =
    runningMarkerPageMetadata.value[pageIndex]?.isChapterOpening ?? false;

  const header = score.value.getHeaderForPage(pageNumber, isChapterOpening);

  // Currently, headers only support a single text box element.
  return header.elements[0] as TextBoxElement | RichTextBoxElement;
}

function getFooterForPageIndex(pageIndex: number) {
  const pageNumber = pages.value[pageIndex]?.physicalPageNumber ?? 1;
  const isChapterOpening =
    runningMarkerPageMetadata.value[pageIndex]?.isChapterOpening ?? false;

  const footer = score.value.getFooterForPage(pageNumber, isChapterOpening);

  // Currently, footers only support a single text box element.
  return footer.elements[0] as TextBoxElement | RichTextBoxElement;
}

function getHeaderFooterVariantForPageIndex(
  pageIndex: number,
): HeaderFooterVariant {
  const physicalPageNumber = pages.value[pageIndex]?.physicalPageNumber ?? 1;
  const isChapterOpening =
    runningMarkerPageMetadata.value[pageIndex]?.isChapterOpening ?? false;
  const isOddDisplayedPage = isDisplayedPageNumberOdd(
    score.value.pageSetup,
    physicalPageNumber,
  );

  if (
    score.value.pageSetup.headerDifferentFirstPage &&
    physicalPageNumber === 1
  ) {
    return 'firstPage';
  }

  if (
    score.value.pageSetup.headerFooterDifferentChapterOpening &&
    isChapterOpening
  ) {
    return 'chapterOpening';
  }

  if (score.value.pageSetup.headerDifferentOddEven) {
    return isOddDisplayedPage ? 'odd' : 'even';
  }

  return 'default';
}

function getHeaderFooterVariantLabel(variant: HeaderFooterVariant) {
  switch (variant) {
    case 'firstPage':
      return t(($) => $.dialog.pageSetup.firstPage, { ns: 'dialog' });
    case 'chapterOpening':
      return t(($) => $.dialog.pageSetup.chapterOpening, { ns: 'dialog' });
    case 'odd':
      return t(($) => $.dialog.pageSetup.oddPages, { ns: 'dialog' });
    case 'even':
      return t(($) => $.dialog.pageSetup.evenPages, { ns: 'dialog' });
    default:
      return t(($) => $.dialog.pageSetup.defaultVariant, { ns: 'dialog' });
  }
}

function getHeaderFooterBadgeLabel(pageIndex: number, kind: HeaderFooterKind) {
  const kindLabel =
    kind === 'header'
      ? t(($) => $.dialog.pageSetup.header, { ns: 'dialog' })
      : t(($) => $.dialog.pageSetup.footer, { ns: 'dialog' });

  return `${kindLabel}: ${getHeaderFooterVariantLabel(
    getHeaderFooterVariantForPageIndex(pageIndex),
  )}`;
}

function getHeaderFooterBadgeStyle(
  pageIndex: number,
  page: Page,
  kind: HeaderFooterKind,
): StyleValue {
  const margins = getResolvedMarginsForPage(page);
  const badgeGap = 4;
  const style: CSSProperties = {
    left: withZoom(margins.left),
  };

  if (kind === 'header') {
    style.top = withZoom(
      score.value.pageSetup.headerMargin +
        getHeaderForPageIndex(pageIndex).height +
        badgeGap,
    );
  } else {
    style.bottom = withZoom(
      score.value.pageSetup.footerMargin +
        getFooterForPageIndex(pageIndex).height +
        badgeGap,
    );
  }

  return style;
}

function getTokenMetadata(pageIndex: number): TokenMetadata {
  const physicalPageNumber = pages.value[pageIndex].physicalPageNumber;
  const lastPhysicalPageNumber =
    pages.value[pages.value.length - 1].physicalPageNumber;
  const runningMarkers = runningMarkerPageMetadata.value[pageIndex];

  return {
    pageNumber: getDisplayedPageNumber(
      score.value.pageSetup,
      physicalPageNumber,
    ),
    numberOfPages: getDisplayedPageNumber(
      score.value.pageSetup,
      lastPhysicalPageNumber,
    ),
    numerals: score.value.pageSetup.numerals,
    fileName:
      selectedWorkspace.value.filePath != null
        ? getFileNameFromPath(selectedWorkspace.value.filePath)
        : selectedWorkspace.value.tempFileName,
    filePath: currentFilePath.value || '',
    title: score.value.documentProperties.title,
    author: score.value.documentProperties.author,
    chapter: runningMarkers?.chapter ?? '',
    section: runningMarkers?.section ?? '',
  };
}

function getElementIndex(element: ScoreElement) {
  return element.index;
}

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}

function getLyricHtmlElement(index: number) {
  const htmlElement = getLyricsComponent(index)?.htmlElement;

  return htmlElement instanceof HTMLElement ? htmlElement : null;
}

type LyricSelectionSnapshot = {
  element: NoteElement;
  startOffset: number;
  endOffset: number;
  draft?: string;
};

function captureSelectedLyricSelection(
  preserveDraft = false,
): LyricSelectionSnapshot | null {
  const element = selectedLyrics.value;

  if (element == null) {
    return null;
  }

  const index = activeElements.value.indexOf(element);
  const htmlElement = getLyricHtmlElement(index);
  const selection = window.getSelection();

  // A blur can commit the lyric while its DOM range is still present.
  // Restoring that range would give focus back to the lyric.
  if (
    htmlElement == null ||
    document.activeElement !== htmlElement ||
    selection == null ||
    selection.rangeCount === 0
  ) {
    return null;
  }

  const range = selection.getRangeAt(0);

  if (
    !htmlElement.contains(range.startContainer) ||
    !htmlElement.contains(range.endContainer)
  ) {
    return null;
  }

  return {
    element,
    startOffset: getTextOffset(
      htmlElement,
      range.startContainer,
      range.startOffset,
    ),
    endOffset: getTextOffset(htmlElement, range.endContainer, range.endOffset),
    draft: preserveDraft ? htmlElement.innerText : undefined,
  };
}

function getTextOffset(root: HTMLElement, container: Node, offset: number) {
  const range = document.createRange();
  range.selectNodeContents(root);
  range.setEnd(container, offset);

  const textOffset = range.toString().length;

  return textOffset;
}

function restoreLyricSelection(lyricSelection: LyricSelectionSnapshot) {
  if (selectedLyrics.value !== lyricSelection.element) {
    return;
  }

  const index = activeElements.value.indexOf(lyricSelection.element);
  const htmlElement = getLyricHtmlElement(index);
  const selection = window.getSelection();

  if (htmlElement == null || selection == null) {
    return;
  }

  if (
    !document.hasFocus() ||
    (document.activeElement !== document.body &&
      document.activeElement !== htmlElement)
  ) {
    return;
  }
  if (
    lyricSelection.draft !== undefined &&
    htmlElement.innerText !== lyricSelection.draft
  ) {
    htmlElement.innerText = lyricSelection.draft;
  }
  htmlElement.focus();

  const textLength = htmlElement.textContent?.length ?? 0;
  const clampedStartOffset = clamp(lyricSelection.startOffset, 0, textLength);
  const clampedEndOffset = clamp(lyricSelection.endOffset, 0, textLength);
  const range = document.createRange();

  setTextRangeBoundary(htmlElement, range, clampedStartOffset, true);
  setTextRangeBoundary(htmlElement, range, clampedEndOffset, false);

  selection.removeAllRanges();
  selection.addRange(range);
}

function setTextRangeBoundary(
  root: HTMLElement,
  range: Range,
  offset: number,
  start: boolean,
) {
  let remainingOffset = offset;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let textNode = walker.nextNode();

  while (textNode != null) {
    const textLength = textNode.textContent?.length ?? 0;

    if (remainingOffset <= textLength) {
      if (start) {
        range.setStart(textNode, remainingOffset);
      } else {
        range.setEnd(textNode, remainingOffset);
      }

      return;
    }

    remainingOffset -= textLength;
    textNode = walker.nextNode();
  }

  if (start) {
    range.setStart(root, root.childNodes.length);
  } else {
    range.setEnd(root, root.childNodes.length);
  }
}

function getFirstElementForPage(pageNumber: number) {
  const page = pages.value[pageNumber - 1];

  if (!page) {
    return null;
  }

  return (
    page.lines.find((line) => line.elements.length > 0)?.elements[0] ?? null
  );
}

function getFirstLineNumberForPage(page: Page | undefined) {
  if (!page) {
    return null;
  }

  const lineIndex = page.lines.findIndex((line) => line.elements.length > 0);

  return lineIndex >= 0 ? lineIndex + 1 : null;
}

function getSectionNumberForPage(pageNumber: number) {
  const anchorIndex = getSectionAnchorIndexForPage(pageNumber);

  return getSectionNumberForElementIndex(anchorIndex);
}

function getSectionAnchorIndexForPage(pageNumber: number) {
  if (pages.value[pageNumber - 1] == null) {
    return 0;
  }

  const firstPageElement = getFirstElementForPage(pageNumber);

  if (firstPageElement) {
    return firstPageElement.index;
  }

  for (let pageIndex = pageNumber - 2; pageIndex >= 0; pageIndex--) {
    const element = pages.value[pageIndex].lines
      .findLast((line) => line.elements.length > 0)
      ?.elements.at(-1);

    if (element) {
      return element.index;
    }
  }

  return 0;
}

function getSectionNumberForElementIndex(elementIndex: number) {
  return getSectionNumber(sectionMarkerIndex.value, elementIndex);
}

function setSelectionRange(element: ScoreElement) {
  const elementIndex = activeElements.value.indexOf(element);
  if (elementIndex < 0) {
    selectedElement.value = element;
    return;
  }

  if (selectedElement.value != null) {
    const start = selectedElementIndex.value;
    if (start < 0) {
      selectedElement.value = element;
      return;
    }
    selectionRange.value = {
      start,
      end: elementIndex,
    };

    selectedElement.value = null;
  } else if (selectionRange.value != null) {
    selectionRange.value.end = elementIndex;
  } else if (isNothingSelected()) {
    // From the insertion slot, the range starts at the nearest element, as
    // with Shift+Arrow.
    const start = selectedWorkspace.value.insertAtStart
      ? 0
      : activeElements.value.length - 1;
    selectionRange.value = { start, end: elementIndex };
  }
}

function onSelectAllScoreElements() {
  if (activeElements.value.length === 0) {
    return;
  }

  clearSelection();
  selectionRange.value = { start: 0, end: activeElements.value.length - 1 };
}

function getNormalizedSelectionRange() {
  if (selectionRange.value == null) {
    return null;
  }

  const start = Math.min(selectionRange.value.start, selectionRange.value.end);
  const end = Math.max(selectionRange.value.start, selectionRange.value.end);

  return {
    start,
    end,
  } as ScoreElementSelectionRange;
}

const selectedRangeElements = computed(() => {
  const range = getNormalizedSelectionRange();
  return new Set(
    range === null
      ? []
      : activeElements.value.slice(range.start, range.end + 1),
  );
});

function isSelected(element: ScoreElement) {
  return (
    selectedElement.value === element ||
    selectedRangeElements.value.has(element)
  );
}

function setSelectedAnnotation(
  parent: ScoreElement | null,
  annotation: AnnotationElement,
) {
  selectedElement.value = parent;
  selectedWorkspace.value.selectedAnnotationElement = annotation;
}

function setSelectedAlternateLine(
  parent: ScoreElement | null,
  alternateLine: AlternateLineElement,
) {
  selectedElement.value = parent;
  selectedWorkspace.value.selectedAlternateLineElement = alternateLine;
}

function isAudioSelected(element: ScoreElement) {
  return audioElement.value === element;
}

function openModeKeyDialog() {
  if (selectedElement.value?.elementType !== ElementType.ModeKey) {
    return;
  }

  modeKeyDialogTarget.value = {
    kind: 'standalone',
    element: selectedElement.value as ModeKeyElement,
  };
  modeKeyDialogIsOpen.value = true;
}

function openRichTextModeKeyInsertDialog(editor: Editor, fontSize: number) {
  const element = createDefaultModeKey(score.value.pageSetup);
  element.fontSize = fontSize;
  modeKeyDialogTarget.value = {
    kind: 'rich-text-insert',
    editor,
    element,
  };
  modeKeyDialogIsOpen.value = true;
}

function openRichTextModeKeyEditDialog(
  editor: Editor,
  element: ModeKeyElement,
) {
  modeKeyDialogTarget.value = {
    kind: 'rich-text-edit',
    editor,
    element,
  };
  modeKeyDialogIsOpen.value = true;
}

watch(modeKeyDialogIsOpen, (isOpen) => {
  if (isOpen) {
    return;
  }

  const target = modeKeyDialogTarget.value;
  modeKeyDialogTarget.value = null;

  if (target?.kind !== 'standalone' && target != null) {
    nextTick(() => target.editor.editing.view.focus());
  }
});

function openSyllablePositioningDialog() {
  syllablePositioningDialogIsOpen.value = true;
}

function openPlaybackSettingsDialog() {
  playbackSettingsDialogIsOpen.value = true;

  stopAudio();
}

function openParagraphStylesDialog(
  styleId: string = BUILT_IN_PARAGRAPH_STYLE_IDS.DefaultText,
) {
  paragraphStylesDialogSelectedStyleId.value = styleId;
  paragraphStylesDialogIsOpen.value = true;
}

function updatePlaybackOptions(options: PlaybackOptions) {
  Object.assign(audioOptions, options);
}

function closeExportDialog() {
  exportDialogIsOpen.value = false;
}

function setPaneVisibility(paneId: WorkspacePaneId, isVisible: boolean) {
  const visibility = paneVisibility.value;

  if (visibility[paneId] === isVisible) {
    return;
  }

  visibility[paneId] = isVisible;
}

function syncDeveloperPanelsMenuState() {
  EventBus.$emit(
    IpcRendererChannels.SetDeveloperPaneEnabled,
    editorPreferences.value.showDeveloperPanels,
  );

  EventBus.$emit(IpcRendererChannels.SetWorkspacePaneVisibility, {
    developer: paneVisibility.value.developer,
  });
}

function syncDeveloperPanelsFromPreferencesOnStartup() {
  if (editorEnvironment.value.paneLayout?.developer == null) {
    setPaneVisibility('developer', editorPreferences.value.showDeveloperPanels);
  }

  syncDeveloperPanelsMenuState();
}

function updateDeveloperToggle(
  key:
    | 'overlaysEnabled'
    | 'printOverlays'
    | 'showAdjustmentRatios'
    | 'showAnonymousBoxes'
    | 'showCollisionRegions'
    | 'showElementBoxes'
    | 'showGuides'
    | 'showGlueWidths'
    | 'showInkBoundingBoxes'
    | 'showLyricBaselines'
    | 'showLyricBoundingBoxes'
    | 'showNeumeBoundingBoxes',
  value: boolean,
) {
  editorPreferences.value[key] = value;
  saveEditorPreferences();
}

function getSelectedRichTextOwner() {
  return (
    selectedWorkspace.value.selectedAnnotationElement ??
    selectedRichTextBoxElement.value
  );
}

const selectedRichTextEditor = useActiveEditorForOwner(
  getSelectedRichTextOwner,
);

watch(
  selectedRichTextEditor,
  (editor, _, onCleanup) => {
    // Refine the published layout with uncommitted rich-text content,
    // without republishing the committed content first.
    resumeLayoutAfterTextBlur();
    if (
      editor == null ||
      getSelectedRichTextOwner() !== selectedRichTextBoxElement.value
    ) {
      return;
    }
    // Cancel the stale settlement now; the refresh starts after typing pauses.
    const changed = () => liveLayout.schedule();
    editor.model.document.on('change:data', changed);
    onCleanup(() => editor.model.document.off('change:data', changed));
  },
  { flush: 'sync' },
);

function refocusSelectedRichTextEditorAfterShowingPane(
  paneId: WorkspacePaneId,
  isVisible: boolean,
) {
  if (paneId !== 'properties' || !isVisible) {
    return;
  }

  const owner = getSelectedRichTextOwner();

  if (owner == null) {
    return;
  }

  void nextTick(() => {
    if (
      paneVisibility.value.properties &&
      getSelectedRichTextOwner() === owner
    ) {
      focusLastActiveEditorForOwner(owner);
    }
  });
}

function showPropertiesPaneForRichTextNeume() {
  if (paneVisibility.value.properties) {
    return;
  }

  setPaneVisibility('properties', true);
  refocusSelectedRichTextEditorAfterShowingPane('properties', true);
}

function resetLayout() {
  const defaultVisibility = createDefaultPaneVisibility();
  const defaultEnvironment = new EditorEnvironment();

  pendingZoomFitDefaultUpdate = null;
  editorEnvironment.value.defaultZoom = defaultEnvironment.defaultZoom;
  editorEnvironment.value.defaultZoomFitMode =
    defaultEnvironment.defaultZoomFitMode;
  editorEnvironment.value.statusBarIsVisible =
    defaultEnvironment.statusBarIsVisible;
  editorEnvironment.value.paneLayout = defaultEnvironment.paneLayout;
  editorEnvironment.value.paneAccordionState = {
    ...defaultEnvironment.paneAccordionState,
  };
  zoom.value = defaultEnvironment.defaultZoom;
  zoomFitMode.value = defaultEnvironment.defaultZoomFitMode;
  statusBarIsVisible.value = defaultEnvironment.statusBarIsVisible;
  Object.assign(paneVisibility.value, defaultVisibility);
  paneVisibility.value.developer = editorPreferences.value.showDeveloperPanels;
  layoutResetCounter.value += 1;
  saveEditorEnvironment();
}

function onPaneVisibilityChange(paneId: WorkspacePaneId, isVisible: boolean) {
  if (paneId === 'developer') {
    if (!editorPreferencesHydrated.value) {
      setPaneVisibility('developer', isVisible);
      return;
    }

    setPaneVisibility('developer', isVisible);
    return;
  }

  setPaneVisibility(paneId, isVisible);
  refocusSelectedRichTextEditorAfterShowingPane(paneId, isVisible);
}

function onPaneLayoutChange(layout: EditorPaneLayout) {
  editorEnvironment.value.paneLayout = layout;
  saveEditorEnvironmentDebounced();
}

function updateEditorPreferences(form: EditorPreferences) {
  const languageChanged = editorPreferences.value.language !== form.language;
  const developerPanelsChanged =
    editorPreferences.value.showDeveloperPanels !== form.showDeveloperPanels;

  Object.assign(editorPreferences.value, form);

  if (developerPanelsChanged) {
    setPaneVisibility('developer', form.showDeveloperPanels);
    saveEditorPreferences();
    syncDeveloperPanelsMenuState();
  } else {
    saveEditorPreferences();
  }

  if (languageChanged) {
    // An empty string means "fall back to the auto-detected locale".
    i18next.changeLanguage(
      resolveLanguagePreference(form.language, navigator.language),
    );
    EventBus.$emit(IpcRendererChannels.SetLanguage, form.language);
  }
}

function saveEditorPreferences() {
  localStorage.setItem(
    'editorPreferences',
    JSON.stringify(editorPreferences.value),
  );
}

function loadEditorPreferences() {
  try {
    const savedEditorPreferences = localStorage.getItem('editorPreferences');

    if (savedEditorPreferences != null) {
      return EditorPreferences.createFrom(JSON.parse(savedEditorPreferences));
    }
  } catch (error) {
    console.error(error);
  }

  return new EditorPreferences();
}

function loadEditorEnvironment() {
  try {
    const savedEditorEnvironment = localStorage.getItem('editorEnvironment');

    if (savedEditorEnvironment != null) {
      return EditorEnvironment.createFrom(JSON.parse(savedEditorEnvironment));
    }
  } catch (error) {
    console.error(error);
  }

  return new EditorEnvironment();
}

function createInitialPaneVisibility(
  environment: EditorEnvironment,
  preferences: EditorPreferences,
) {
  const visibility = createDefaultPaneVisibility();
  const savedLayout = environment.paneLayout;

  if (savedLayout != null) {
    (Object.keys(visibility) as WorkspacePaneId[]).forEach((paneId) => {
      const paneState = savedLayout[paneId];

      if (paneState != null) {
        visibility[paneId] = paneState.visible;
      }
    });
  }

  if (!preferences.showDeveloperPanels) {
    visibility.developer = false;
  } else if (savedLayout?.developer == null) {
    visibility.developer = true;
  }

  return visibility;
}

function saveEditorEnvironment() {
  localStorage.setItem(
    'editorEnvironment',
    JSON.stringify(editorEnvironment.value),
  );
}

// Pane-layout and fit-mode zoom changes can fire rapidly (drag, resize); coalesce
// their writes.
const saveEditorEnvironmentDebounced = debounce(500, saveEditorEnvironment);

function accordionStateFor(paneId: WorkspacePaneId): string[] {
  return (
    editorEnvironment.value.paneAccordionState[paneId] ??
    DEFAULT_PANE_ACCORDION_STATE[paneId] ??
    []
  );
}

function setAccordionState(paneId: WorkspacePaneId, value: string[]) {
  editorEnvironment.value.paneAccordionState[paneId] = value;
  saveEditorEnvironment();
}

// With nothing selected, inserts go to the insertion slot at the start or end
// of the active staff.
function isNothingSelected() {
  const workspace = selectedWorkspace.value;
  return (
    workspace.selectedElement == null &&
    workspace.selectedBarOwner == null &&
    workspace.selectionRange == null &&
    workspace.selectedLyrics == null &&
    workspace.selectedHeaderFooterElement == null &&
    workspace.selectedAnnotationElement == null &&
    workspace.selectedAlternateLineElement == null
  );
}

function canInsertElement() {
  return (
    selectedElement.value != null ||
    selectedBarOwner.value != null ||
    isNothingSelected()
  );
}

// With nothing selected, inserts go to the start or end of the active staff.
function insertionSlotIndex() {
  return selectedWorkspace.value.insertAtStart
    ? 0
    : activeElements.value.length;
}

// Inserts go after the selected element, or into the insertion slot when
// nothing is selected.
function insertionIndexAfterSelection() {
  if (selectedBarOwner.value != null) {
    return indexOfSelectedBar() + 1;
  }
  return selectedElement.value == null
    ? insertionSlotIndex()
    : selectedElementIndex.value + 1;
}

// The selected element, or the insertion slot when nothing is selected.
function insertionIndexOrSelection() {
  if (selectedBarOwner.value != null) {
    return indexOfSelectedBar() + 1;
  }
  return selectedElement.value == null
    ? insertionSlotIndex()
    : selectedElementIndex.value;
}

// Clears the selection, which leaves the insertion slot at the end of the
// active staff.
function clearSelection() {
  selectedElement.value = null;
  selectionRange.value = null;
  selectedLyrics.value = null;
  selectedHeaderFooterElement.value = null;
  selectedWorkspace.value.insertAtStart = false;
}

// Leaves any text element being edited before moving the insertion point.
function leaveTextEditing() {
  if (isTextInputFocused()) {
    flushPendingRichTextEditors(selectedWorkspace.value);
    blurActiveElement();
  }
}

function goToStartOfStaff() {
  leaveTextEditing();
  clearSelection();
  selectedWorkspace.value.insertAtStart = true;
  scrollInsertionCaretIntoView();
}

function goToEndOfStaff() {
  leaveTextEditing();
  clearSelection();
  scrollInsertionCaretIntoView();
}

function scrollInsertionCaretIntoView() {
  void nextTick(() => {
    const caret = insertionCaret.value;
    if (caret?.kind === 'element') {
      return revealElement(caret.element);
    }
    if (caret?.kind === 'page') {
      return revealOnPage(caret.pageNumber, '.page-start-caret');
    }
  });
}

// Neumes inserted or pasted after a selected neume go inside its measure, so
// the bar after that neume moves after the last new one. Anything inserted
// at the start of the staff goes before the bar there, unless that bar is
// selected. With a bar selected, the new neumes go after the bar instead, and
// so do those after a numbered measure that has all its beats.
function insertsBeforeSelectedBar(index: number) {
  return (
    selectedBarOwner.value == null &&
    activeElements.value[index - 1] === selectedElement.value &&
    insertsBeforeBar(toRaw(activeStaff.value), getNumberedMeasures(), index)
  );
}

function barMoveCommandsForInsertion(
  insertAtIndex: number,
  inserted: readonly ScoreElement[],
): Command[] {
  if (selectedBarOwner.value instanceof Staff) {
    return [];
  }
  return createBarChangeCommands(
    getInsertionChanges(
      activeStaff.value,
      insertAtIndex,
      inserted,
      score.value.pageSetup,
      insertsBeforeSelectedBar(insertAtIndex),
    ),
  );
}

function insertScoreElement(
  element: ScoreElement,
  insertAtIndex = insertionIndexAfterSelection(),
) {
  commandService.value.executeAsBatch([
    ...barMoveCommandsForInsertion(insertAtIndex, [element]),
    scoreElementCommandFactory.create('add-to-collection', {
      elements: [element],
      collection: activeElements.value,
      insertAtIndex,
    }),
  ]);
  refreshStaffLyrics();
  selectedElement.value = element;
  scrollElementIntoView(element);
}

// Callers run save() synchronously after this, which lays out the element and
// assigns its page and id. Pages are virtualized, so show the page first.
function scrollElementIntoView(element: ScoreElement | null | undefined) {
  if (element == null) {
    return;
  }
  void nextTick(() => revealElement(element));
}

// Mount the laid-out element's page, then scroll to the element. Resolves once
// the page has rendered.
async function revealElement(element: ScoreElement) {
  if (element.id == null) {
    return;
  }
  await revealOnPage(element.page, `#${CSS.escape(`element-${element.id}`)}`);
}

// Mount a page, then scroll to the node matching the selector on it.
async function revealOnPage(pageNumber: number, selector: string) {
  const page = pages.value[pageNumber - 1];
  if (page === undefined) {
    return;
  }
  page.isVisible = true;
  await nextTick();
  pageBackgroundRef.value
    ?.querySelector(selector)
    ?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

function insertPelastikon() {
  document.execCommand('insertText', false, PELASTIKON);
}

function insertGorthmikon() {
  document.execCommand('insertText', false, GORTHMIKON);
}

function insertSpecialCharacter(character: string) {
  document.execCommand('insertText', false, character);
}

function addQuantitativeNeume(
  quantitativeNeume: QuantitativeNeume,
  secondaryGorgonNeume: GorgonNeume | null = null,
) {
  if (!canInsertElement()) {
    return;
  }

  const element = new NoteElement();

  element.quantitativeNeume = quantitativeNeume;
  // Special case for neumes with secondary gorgon
  if (getSecondaryNeume(quantitativeNeume) != null) {
    element.secondaryGorgonNeume = secondaryGorgonNeume;
  }

  // If the selected element is an alternate line element,
  // add the new element to the alternate line's elements
  // and return immediately. Alternate lines do not support
  // different entry modes.
  if (selectedWorkspace.value.selectedAlternateLineElement != null) {
    addScoreElement(
      element,
      selectedWorkspace.value.selectedAlternateLineElement.elements.length,
      selectedWorkspace.value.selectedAlternateLineElement.elements,
    );
    save();
    return;
  }

  switch (entryMode.value) {
    case EntryMode.Auto:
      if (selectedElement.value != null && !moveRight()) {
        return;
      }

      if (selectedElement.value == null) {
        insertScoreElement(element);
      } else {
        if (selectedElement.value.elementType === ElementType.Note) {
          if (
            (selectedElement.value as NoteElement).quantitativeNeume !==
            quantitativeNeume
          ) {
            updateNote(selectedElement.value as NoteElement, {
              quantitativeNeume,
              secondaryGorgonNeume,
            });
          } else if (
            (selectedElement.value as NoteElement).secondaryGorgonNeume !==
            secondaryGorgonNeume
          ) {
            // Special case for hyporoe gorgon
            updateNote(selectedElement.value as NoteElement, {
              secondaryGorgonNeume,
            });
          } else {
            // Auto already advanced the selection. With no note edit,
            // save() would run a full layout because no change was recorded.
            return;
          }
        } else {
          selectedElement.value = switchToSyllable(
            selectedElement.value,
            element,
          );
        }
      }
      break;
    case EntryMode.Insert:
      if (selectedElement.value?.elementType === ElementType.Note) {
        const selectedElementAsNote = selectedElement.value as NoteElement;

        element.isMelisma = selectedElementAsNote.isMelisma;
        element.isHyphen = selectedElementAsNote.isHyphen;
      }

      insertScoreElement(element);
      break;

    case EntryMode.Edit:
      if (selectedElement.value == null) {
        insertScoreElement(element);
      } else if (selectedElement.value.elementType === ElementType.Note) {
        if (
          (selectedElement.value as NoteElement).quantitativeNeume !==
          quantitativeNeume
        ) {
          updateNote(selectedElement.value as NoteElement, {
            quantitativeNeume,
            secondaryGorgonNeume,
          });
        } else if (
          (selectedElement.value as NoteElement).secondaryGorgonNeume !==
          secondaryGorgonNeume
        ) {
          // Special case for hyporoe gorgon
          updateNote(selectedElement.value as NoteElement, {
            secondaryGorgonNeume,
          });
        } else {
          // Both fields match. Falling through to save() would run full layout.
          return;
        }
      } else if (
        navigableElements.includes(selectedElement.value.elementType)
      ) {
        selectedElement.value = switchToSyllable(
          selectedElement.value,
          element,
        );
      }
      break;
  }

  save();
}

function addNeumeCombination(combo: NeumeCombination) {
  const backup: ClipboardState = {
    barStyle: clipboard.value.barStyle,
    footnotes: clipboard.value.footnotes.slice(),
    elements: clipboard.value.elements.slice(),
    paragraphStyleIds: clipboard.value.paragraphStyleIds.slice(),
    paragraphStyles: clipboard.value.paragraphStyles.slice(),
    initialMartyriaStyles: clipboard.value.initialMartyriaStyles.slice(),
  };
  clipboard.value = {
    barStyle: null,
    footnotes: [],
    elements: combo.elements,
    paragraphStyleIds: [],
    paragraphStyles: [],
    initialMartyriaStyles: [],
  };
  onPasteScoreElements(false);

  clipboard.value = backup;
}

function addAutoMartyria(alignRight?: boolean, note?: Note) {
  if (!canInsertElement()) {
    return;
  }

  const element = new MartyriaElement();
  element.alignRight = alignRight === true;

  if (note != null) {
    element.note = note;
    element.auto = false;
  }

  if (entryMode.value === EntryMode.Auto) {
    moveRight();
  }

  const target = selectedElement.value;
  if (entryMode.value === EntryMode.Insert || target == null) {
    insertScoreElement(element);
  } else if (target.elementType === ElementType.Martyria) {
    // Landing on an existing martyria leaves the score unchanged.
    // Skip save() to avoid a full layout with no recorded edit.
    return;
  } else {
    selectedElement.value = switchToMartyria(target, element);
  }

  save();
}

function addTempo(neume: TempoSign) {
  if (!canInsertElement()) {
    return;
  }

  const element = new TempoElement();
  element.neume = neume;
  element.bpm =
    editorPreferences.value.getDefaultTempo(neume) ??
    TempoElement.getDefaultBpm(neume);

  if (entryMode.value === EntryMode.Auto) {
    moveRight();
  }

  const target = selectedElement.value;
  if (entryMode.value === EntryMode.Insert || target == null) {
    insertScoreElement(element);
  } else if (target instanceof TempoElement) {
    if (target.neume !== neume) {
      updateTempo(target, { neume });
    }
    // updateTempo() already lays out real changes. The common save() would
    // run a full layout after either a completed update or an identical sign.
    return;
  } else {
    selectedElement.value = switchToTempo(target, element);
  }

  save();
}

function addDropCap(after: boolean) {
  if (!canInsertElement()) {
    return;
  }

  const element = new DropCapElement();
  element.lineSpan = score.value.pageSetup.dropCapDefaultLineSpan;

  insertScoreElement(
    element,
    after ? insertionIndexAfterSelection() : insertionIndexOrSelection(),
  );
  save();

  void focusTextElement(element);
}

// The element's page may be unmounted, so wait for the layout from save() and
// for the page to render before focusing.
async function focusTextElement(element: DropCapElement | TextBoxElement) {
  await nextTick();
  await revealElement(element);
  // Callers may pass either the raw element or its reactive proxy.
  if (toRaw(selectedElement.value) === toRaw(element)) {
    getElementComponentForElement<
      InstanceType<typeof DropCap | typeof TextBox>
    >(element)?.focus();
  }
}

function onClickAddImage() {
  EventBus.$emit(IpcRendererChannels.OpenImageDialog);
}

function onClickOpenScore() {
  EventBus.$emit(IpcRendererChannels.OpenScoreDialog);
}

function onClickPrintScore() {
  if (isLoading.value) {
    return;
  }

  if (
    !isBrowser.value &&
    !settleFootnoteReferences.value &&
    pages.value.some((page) => page.footnoteOverflow)
  ) {
    toast.error(t(($) => $.menu.footnotes.overflow, { ns: 'menu' }));
    return;
  }
  void onFileMenuPrint();
}

function observeSelectedHistory() {
  unsubscribeHistory?.();
  unsubscribeLayoutChanges?.();
  layoutChanges = null;
  const history = toRaw(selectedWorkspace.value).commandService;
  unsubscribeHistory = history.subscribe(publishHistoryState);
  unsubscribeLayoutChanges = history.subscribeChanges((affected) => {
    if (affected === null) {
      layoutChanges = null;
    } else {
      for (const object of affected) {
        layoutChanges?.add(toRaw(object));
      }
    }
  });
}

function publishHistoryState(state: HistoryState) {
  const workspace = selectedWorkspace.value;
  if (
    workspace.activeFootnoteId !== null &&
    !workspace.score.footnotes.some(
      (body) => body.id === workspace.activeFootnoteId,
    )
  ) {
    workspace.activeFootnoteId = null;
    workspace.selectedElement = null;
    workspace.selectedLyrics = null;
    workspace.selectedAnnotationElement = null;
    workspace.selectedAlternateLineElement = null;
    workspace.selectionRange = null;
  }
  canUndo.value = state.canUndo;
  canRedo.value = state.canRedo;
  EventBus.$emit(IpcRendererChannels.SetCanUndo, state.canUndo);
  EventBus.$emit(IpcRendererChannels.SetCanRedo, state.canRedo);
}

async function openFootnoteFromContextMenu(reference: ScoreElement) {
  // Reka releases its focus scope in a timer during menu unmount. Wait for
  // that unmount before queuing navigation so the menu cannot reclaim focus.
  await nextTick();
  setTimeout(() => openFootnote(reference), 0);
}

function openFootnote(
  reference: ScoreElement,
  id = elementFootnoteIds(reference)[0],
) {
  const workspace = selectedWorkspace.value;
  const footnote = workspace.score.footnotes.find((body) => body.id === id);
  if (footnote === undefined) {
    return;
  }
  const editor = selectedRichTextEditor.value;
  if (editor !== null) {
    editor.ui.getEditableElement()!.blur();
    clearActiveEditor();
  }
  const page = pages.value[reference.page - 1];
  if (page === undefined) {
    return;
  }
  page.isVisible = true;
  const last = footnote.staff.elements.at(-1);
  if (last === undefined) {
    activateFootnote(footnote.id);
  } else {
    selectedElement.value = last;
  }
  if (selectedElement.value instanceof RichTextBoxElement) {
    focusSelectedRichTextBoxEditor(selectedElement.value);
  }
  nextTick(() =>
    pageBackgroundRef.value
      ?.querySelector(`#${CSS.escape(`footnote-${footnote.id}`)}`)
      ?.scrollIntoView({ block: 'nearest' }),
  );
}

function openFootnoteProperties(id: string) {
  flushPendingRichTextEditors(selectedWorkspace.value);
  showFootnoteProperties(id);
}

function insertFootnote(reference: FootnoteAnchorElement) {
  flushPendingRichTextEditors(selectedWorkspace.value);
  const plan = planFootnoteInsertion(selectedWorkspace.value, reference);
  commandService.value.executeAsBatch(plan.commands);
  save();
  openFootnote(reference);
}

function removeFootnote(reference: FootnoteAnchorElement) {
  flushPendingRichTextEditors(selectedWorkspace.value);
  selectedElement.value = reference;
  commandService.value.executeAsBatch(
    planFootnoteRemoval(score.value, reference),
  );
  save();
}

function togglePageBreak() {
  if (!isMainStaff.value) {
    return;
  }
  if (selectedElement.value) {
    commandService.value.execute(
      scoreElementCommandFactory.create('update-properties', {
        target: selectedElement.value,
        newValues: {
          pageBreak: !selectedElement.value.pageBreak,
          lineBreak: false,
          lineBreakType: null,
        },
      }),
    );

    save();
  }
}

function toggleLineBreak(lineBreakType: LineBreakType | null) {
  if (selectedElement.value) {
    // Requesting the alignment a break already has removes it; requesting the
    // other alignment switches the break rather than clearing it.
    const lineBreak = !(
      selectedElement.value.lineBreak &&
      selectedElement.value.lineBreakType === lineBreakType
    );

    commandService.value.execute(
      scoreElementCommandFactory.create('update-properties', {
        target: selectedElement.value,
        newValues: {
          lineBreak,
          pageBreak: false,
          lineBreakType: lineBreak ? lineBreakType : null,
        },
      }),
    );

    save();
  }
}

function switchToMartyria(
  oldElement: ScoreElement,
  newElement: MartyriaElement,
) {
  const index = activeElements.value.indexOf(oldElement);

  newElement.copyBreakStateFrom(oldElement);

  replaceScoreElement(newElement, index);

  return newElement;
}

function switchToTempo(oldElement: ScoreElement, newElement: TempoElement) {
  const index = activeElements.value.indexOf(oldElement);

  newElement.copyBreakStateFrom(oldElement);

  replaceScoreElement(newElement, index);

  return newElement;
}

function switchToSyllable(oldElement: ScoreElement, newElement: NoteElement) {
  const index = activeElements.value.indexOf(oldElement);

  newElement.copyBreakStateFrom(oldElement);

  replaceScoreElement(newElement, index);

  return newElement;
}

async function focusSelectedNoteLyrics(note: NoteElement) {
  const workspace = selectedWorkspace.value;
  const initialFocus = document.activeElement;
  const isCurrent = () =>
    workspace === selectedWorkspace.value &&
    selectedElement.value === note &&
    activeElements.value.includes(note) &&
    document.activeElement === initialFocus &&
    document.hasFocus();

  let component = getLyricsComponentForElement(note);
  if (component === undefined) {
    await nextTick();
    if (!isCurrent()) {
      return;
    }

    const page = pages.value[note.page - 1];
    if (page !== undefined && !page.isVisible) {
      page.isVisible = true;
      await nextTick();
    }
    component = getLyricsComponentForElement(note);
  }

  if (!isCurrent() || component === undefined) {
    return;
  }
  const { htmlElement } = component;
  if (!htmlElement.isContentEditable) {
    return;
  }
  component.focus(true);
  // Select the syllable again after the focus event updates the selection.
  await nextTick();
  if (
    workspace === selectedWorkspace.value &&
    selectedLyrics.value === note &&
    document.activeElement === htmlElement
  ) {
    component.focus(true);
  }
}

function focusClickedLyric(element: NoteElement) {
  activateContent(element);
  getLyricsComponentForElement(element)?.focus(false);
}

function selectHeaderRichTextBox(pageIndex: number) {
  const element = getHeaderForPageIndex(pageIndex);

  if (isRichTextBoxElement(element)) {
    selectHeaderFooterRichTextBox(element, pageIndex, 'header');
  }
}

function selectFooterRichTextBox(pageIndex: number) {
  const element = getFooterForPageIndex(pageIndex);

  if (isRichTextBoxElement(element)) {
    selectHeaderFooterRichTextBox(element, pageIndex, 'footer');
  }
}

function selectHeaderFooterRichTextBox(
  element: RichTextBoxElement,
  pageIndex: number,
  region: 'header' | 'footer',
) {
  const alreadySelected = selectedRichTextBoxElement.value === element;

  preferredRichTextBoxFocusTarget.value = { element, pageIndex, region };
  selectedHeaderFooterElement.value = element;

  if (alreadySelected) {
    focusSelectedRichTextBoxEditor(element);
  }
}

function focusSelectedRichTextBoxEditor(element: RichTextBoxElement) {
  nextTick(() => {
    if (
      selectedRichTextBoxElement.value !== element ||
      isActiveEditorForOwner(element)
    ) {
      return;
    }

    const component = getRichTextBoxComponentRef(element);

    clearPreferredRichTextBoxFocusTarget(element);
    component?.focus();
  });
}

function getRichTextBoxComponentRef(element: RichTextBoxElement) {
  return (
    getPreferredRichTextBoxComponentRef(element) ??
    getRichTextBoxComponentRefs(element)[0]
  );
}

function getRichTextBoxComponentRefs(element: RichTextBoxElement) {
  return getTextBoxComponentRefs<RichTextBoxComponent>(element);
}

function getTextBoxComponentRefs<T>(
  element: TextBoxElement | RichTextBoxElement,
) {
  const components: T[] = [];
  const component = getElementComponentForElement<T>(element);
  if (component != null) {
    components.push(component);
  }

  for (let pageIndex = 0; pageIndex < pages.value.length; pageIndex++) {
    const pageContent = getPageContent(pageIndex);
    if (pageContent == null) {
      continue;
    }
    if (
      score.value.pageSetup.showHeader &&
      getHeaderForPageIndex(pageIndex) === element
    ) {
      const component = pageContent.getHeaderFooterRef<T>('header');
      if (component != null) {
        components.push(component);
      }
    }
    if (
      score.value.pageSetup.showFooter &&
      getFooterForPageIndex(pageIndex) === element
    ) {
      const component = pageContent.getHeaderFooterRef<T>('footer');
      if (component != null) {
        components.push(component);
      }
    }
  }
  return components;
}

function getPreferredRichTextBoxComponentRef(element: RichTextBoxElement) {
  const target = preferredRichTextBoxFocusTarget.value;

  if (target == null || target.element !== element) {
    return undefined;
  }

  return getPageContent(
    target.pageIndex,
  )?.getHeaderFooterRef<RichTextBoxComponent>(target.region);
}

function clearPreferredRichTextBoxFocusTarget(element?: RichTextBoxElement) {
  const target = preferredRichTextBoxFocusTarget.value;

  if (target == null || element == null || target.element === element) {
    preferredRichTextBoxFocusTarget.value = null;
  }
}

function getAnnotationComponentRef(annotation: AnnotationElement) {
  return getAnnotationContext(annotation)?.component;
}

function getAnnotationContext(annotation: AnnotationElement) {
  for (const element of allElements.value) {
    if (!isSyllableElement(element)) {
      continue;
    }

    const annotationIndex = element.annotations.indexOf(annotation);

    if (annotationIndex >= 0) {
      const component = scorePageContents.value
        ?.map((page) => page.getAnnotationRef(element, annotationIndex))
        .find((component) => component != null);

      return { component, parent: element };
    }
  }

  return undefined;
}

function isTextInputFocused() {
  return (
    document.activeElement instanceof HTMLInputElement ||
    document.activeElement instanceof HTMLTextAreaElement ||
    (document.activeElement instanceof HTMLElement &&
      document.activeElement.isContentEditable)
  );
}

const toolbarInteractionKeyCodes = new Set([
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'ArrowUp',
  'End',
  'Enter',
  'Home',
  'Space',
  'Tab',
]);

type WorkspaceTabNavigationDirection = 'previous' | 'next';

function isEditorShortcutIgnored(event: KeyboardEvent) {
  return (
    event.target instanceof Element &&
    (event.target.closest('[data-editor-shortcuts="ignore"]') != null ||
      (toolbarInteractionKeyCodes.has(event.code) &&
        event.target.closest('[role="toolbar"], [data-slot="toolbar"]') !=
          null))
  );
}

function onEditorViewportResize() {
  if (zoomFitMode.value != null) {
    performZoomToFit();
  }
}

function onScroll() {
  calculatePageNumber();
}

type ZoomWheelAnchor =
  | {
      kind: 'page';
      pageElement: HTMLElement;
      clientX: number;
      clientY: number;
      pageX: number;
      pageY: number;
    }
  | {
      kind: 'scroll';
      scrollX: number;
      scrollY: number;
      viewportOffsetX: number;
      viewportOffsetY: number;
    };

function resetZoomWheelDelta() {
  zoomWheelDelta = 0;
  clearZoomWheelDeltaReset();
}

function clearZoomWheelDeltaReset() {
  if (zoomWheelResetTimeout == null) {
    return;
  }

  window.clearTimeout(zoomWheelResetTimeout);
  zoomWheelResetTimeout = null;
}

function scheduleZoomWheelDeltaReset() {
  clearZoomWheelDeltaReset();

  zoomWheelResetTimeout = window.setTimeout(() => {
    zoomWheelDelta = 0;
    zoomWheelResetTimeout = null;
  }, ZOOM_WHEEL_DELTA_RESET_DELAY_MS);
}

function createZoomWheelAnchor(
  event: WheelEvent,
  pageBackgroundElement: HTMLElement,
  zoomValue: number,
): ZoomWheelAnchor {
  const pageElement =
    event.target instanceof Element ? event.target.closest('.page') : null;

  if (
    pageElement instanceof HTMLElement &&
    pageBackgroundElement.contains(pageElement)
  ) {
    const pageRect = pageElement.getBoundingClientRect();

    return {
      kind: 'page',
      pageElement,
      clientX: event.clientX,
      clientY: event.clientY,
      pageX: (event.clientX - pageRect.left) / zoomValue,
      pageY: (event.clientY - pageRect.top) / zoomValue,
    };
  }

  // Fallback for gutters/padding between pages. Fixed page margins and
  // container padding do not scale, so this only approximately preserves the
  // cursor position when the wheel event is not over a page.
  const backgroundRect = pageBackgroundElement.getBoundingClientRect();
  const computedStyle = getComputedStyle(pageBackgroundElement);
  const viewportOffsetX =
    event.clientX - backgroundRect.left - parseFloat(computedStyle.paddingLeft);
  const viewportOffsetY =
    event.clientY - backgroundRect.top - parseFloat(computedStyle.paddingTop);

  return {
    kind: 'scroll',
    scrollX: pageBackgroundElement.scrollLeft + viewportOffsetX,
    scrollY: pageBackgroundElement.scrollTop + viewportOffsetY,
    viewportOffsetX,
    viewportOffsetY,
  };
}

function restoreZoomWheelAnchor(
  anchor: ZoomWheelAnchor,
  pageBackgroundElement: HTMLElement,
  previousZoom: number,
) {
  nextTick(() => {
    if (!pageBackgroundElement.isConnected) {
      return;
    }

    if (anchor.kind === 'page') {
      if (!pageBackgroundElement.contains(anchor.pageElement)) {
        return;
      }

      const pageRect = anchor.pageElement.getBoundingClientRect();
      pageBackgroundElement.scrollLeft +=
        pageRect.left + anchor.pageX * zoom.value - anchor.clientX;
      pageBackgroundElement.scrollTop +=
        pageRect.top + anchor.pageY * zoom.value - anchor.clientY;
    } else {
      const zoomRatio = zoom.value / previousZoom;

      if (!Number.isFinite(zoomRatio) || zoomRatio <= 0) {
        return;
      }

      pageBackgroundElement.scrollLeft =
        anchor.scrollX * zoomRatio - anchor.viewportOffsetX;
      pageBackgroundElement.scrollTop =
        anchor.scrollY * zoomRatio - anchor.viewportOffsetY;
    }

    calculatePageNumber();
  });
}

function applyZoomWheelStep(
  event: WheelEvent,
  pageBackgroundElement: HTMLElement,
  direction: 1 | -1,
) {
  const previousZoom = zoom.value;
  const anchor = createZoomWheelAnchor(
    event,
    pageBackgroundElement,
    previousZoom,
  );

  if (zoomToNearestStep(direction)) {
    restoreZoomWheelAnchor(anchor, pageBackgroundElement, previousZoom);
  }
}

function onPageBackgroundWheel(event: WheelEvent) {
  const isZoomWheelShortcut =
    event.ctrlKey || (platformService.isMac && event.metaKey);

  if (event.defaultPrevented || !isZoomWheelShortcut) {
    return;
  }

  const pageBackgroundElement =
    event.currentTarget instanceof HTMLElement
      ? event.currentTarget
      : pageBackgroundRef.value;

  if (pageBackgroundElement == null) {
    return;
  }

  const { deltaY } = event;

  if (deltaY === 0) {
    return;
  }

  // This is a vertical Ctrl/Cmd+wheel over the document: suppress the browser's
  // native zoom even if we decline to zoom below (e.g. while a dialog is open).
  event.preventDefault();

  if (dialogOpen.value) {
    return;
  }

  // Discrete wheels (e.g. Firefox in line/page mode) deliver one notch per
  // event, so zoom a single step immediately. The accumulator below is tuned
  // for high-resolution pixel deltas (mice and trackpad pinch in Chromium);
  // accumulating discrete notches would require several to cross the
  // threshold, making one deliberate notch feel unresponsive.
  if (event.deltaMode !== WheelEvent.DOM_DELTA_PIXEL) {
    resetZoomWheelDelta();
    applyZoomWheelStep(event, pageBackgroundElement, deltaY < 0 ? 1 : -1);
    return;
  }

  if (zoomWheelDelta !== 0 && Math.sign(zoomWheelDelta) !== Math.sign(deltaY)) {
    zoomWheelDelta = 0;
  }

  zoomWheelDelta += deltaY;

  if (Math.abs(zoomWheelDelta) < ZOOM_WHEEL_DELTA_THRESHOLD) {
    scheduleZoomWheelDeltaReset();
    return;
  }

  const direction = zoomWheelDelta < 0 ? 1 : -1;

  resetZoomWheelDelta();
  applyZoomWheelStep(event, pageBackgroundElement, direction);
}

function onKeydown(event: KeyboardEvent) {
  if (event.defaultPrevented) {
    return;
  }

  if (dialogOpen.value) {
    if (handleDialogEditShortcut(event)) {
      event.preventDefault();
    }

    return;
  }

  const editorShortcutIgnored = isEditorShortcutIgnored(event);

  if (platformService.isMac && isTextInputFocused()) {
    onKeydownMac(event);
  }

  if (event.defaultPrevented || editorShortcutIgnored) {
    return;
  }

  // Docked panes ignore editor shortcuts, so Escape there leaves the score
  // selection alone.
  if (event.code === 'Escape' && onEscape()) {
    event.preventDefault();
    return;
  }

  // Handle undo / redo
  // See https://github.com/electron/electron/issues/3682.
  if ((event.ctrlKey || event.metaKey) && !isTextInputFocused()) {
    if (event.code === 'KeyZ') {
      if (platformService.isMac && event.shiftKey) {
        throttled.onFileMenuRedo();
      } else {
        throttled.onFileMenuUndo();
      }
      event.preventDefault();
      return;
    } else if (event.code === 'KeyY') {
      if (!platformService.isMac) {
        throttled.onFileMenuRedo();
        event.preventDefault();
        return;
      }
    } else if (event.code === 'KeyX') {
      throttled.onCutScoreElements();
      event.preventDefault();
      return;
    } else if (event.code === 'KeyC') {
      if (event.shiftKey) {
        throttled.onFileMenuCopyAsHtml();
      } else {
        throttled.onCopyScoreElements();
      }
      event.preventDefault();
      return;
    } else if (event.code === 'KeyV') {
      const includeLyrics = event.shiftKey;
      throttled.onPasteScoreElements(includeLyrics);
      event.preventDefault();
      return;
    } else if (event.code === 'KeyA' && !event.shiftKey) {
      throttled.onSelectAllScoreElements();
      event.preventDefault();
      return;
    } else if (event.code === 'KeyB') {
      // Also keeps the browser's bookmark shortcuts out of the web build.
      const role = event.shiftKey ? BarRole.Subdivision : BarRole.MeasureEdge;
      if (event.altKey) {
        throttled.toggleBarBeforeSelection(role);
      } else {
        throttled.toggleBar(role);
      }
      event.preventDefault();
      return;
    } else if (event.code === 'Home' && !event.shiftKey) {
      goToStartOfStaff();
      event.preventDefault();
      return;
    } else if (event.code === 'End' && !event.shiftKey) {
      goToEndOfStaff();
      event.preventDefault();
      return;
    } else if (event.code === 'KeyI' && !event.shiftKey) {
      switch (entryMode.value) {
        case EntryMode.Auto:
          updateEntryMode(EntryMode.Insert);
          break;
        case EntryMode.Insert:
          updateEntryMode(EntryMode.Edit);
          break;
        case EntryMode.Edit:
          updateEntryMode(EntryMode.Auto);
          break;
      }
      return;
    } else if (event.code === 'KeyU' && !event.shiftKey) {
      switch (entryMode.value) {
        case EntryMode.Auto:
          updateEntryMode(EntryMode.Edit);
          break;
        case EntryMode.Edit:
          updateEntryMode(EntryMode.Insert);
          break;
        case EntryMode.Insert:
          updateEntryMode(EntryMode.Auto);
          break;
      }
      return;
    }
  }

  if (selectedLyrics.value != null) {
    return onKeydownLyrics(event);
  }

  // A text element that is selected but not being edited is handled like any
  // other element.
  if (isTextInputFocused()) {
    if (selectedElement.value?.elementType === ElementType.DropCap) {
      return onKeydownDropCap(event);
    }

    if (selectedElement.value?.elementType === ElementType.TextBox) {
      return onKeydownTextBox(event);
    }

    return;
  }

  if (event.code === 'Enter' && resumeTextEditing()) {
    event.preventDefault();
    return;
  }

  return onKeydownNeume(event);
}

// Escape steps out one level: stop editing a text element (it stays selected),
// then clear the selection, then leave the active footnote.
function onEscape() {
  if (selectedLyrics.value != null) {
    return false;
  }

  if (isTextInputFocused()) {
    // A text input outside the page handles its own Escape.
    if (!pageBackgroundRef.value?.contains(document.activeElement)) {
      return false;
    }
    leaveTextEditing();
    return true;
  }

  if (!isNothingSelected()) {
    clearSelection();
    return true;
  }

  if (selectedWorkspace.value.activeFootnoteId !== null) {
    activateFootnote(null);
    return true;
  }

  return false;
}

function resumeTextEditing() {
  const element = selectedElement.value;

  if (element instanceof RichTextBoxElement) {
    focusSelectedRichTextBoxEditor(element);
    return true;
  }

  if (element instanceof TextBoxElement || element instanceof DropCapElement) {
    getElementComponentForElement<
      InstanceType<typeof DropCap | typeof TextBox>
    >(element)?.focus();
    return true;
  }

  return false;
}

// The browser also clicks the page when a press on an element is released on
// blank space, so remember whether the press itself was on blank space.
let pageBackgroundPressed = false;

function onPageMouseDown(event: MouseEvent) {
  pageBackgroundPressed = event.target === event.currentTarget;
}

// Clicking blank page space reaches the end of the main staff. A drag that
// selects text and ends on blank space also clicks the page, so skip it.
function onPageBackgroundClick() {
  if (
    printMode.value ||
    !pageBackgroundPressed ||
    !(window.getSelection()?.isCollapsed ?? true)
  ) {
    return;
  }
  activateFootnote(null);
}

// Make a footnote (or the main staff, for null) the active staff with nothing
// selected, so that typing appends to it.
function activateFootnote(id: string | null) {
  const workspace = selectedWorkspace.value;
  if (workspace.activeFootnoteId !== id) {
    flushPendingRichTextEditors(workspace);
    flushLyricsAssignment(workspace);
  }
  clearSelection();
  workspace.activeFootnoteId = id;
}

function onKeydownNeume(event: KeyboardEvent) {
  let handled = false;

  if (event.shiftKey) {
    switch (event.code) {
      case 'ArrowLeft':
        throttled.moveSelectionLeft();
        handled = true;
        break;
      case 'ArrowRight':
        throttled.moveSelectionRight();
        handled = true;
        break;
    }
  } else if (
    (event.ctrlKey || event.metaKey) &&
    (event.code === 'ArrowLeft' || event.code === 'ArrowRight')
  ) {
    throttled.jumpToBar((event.code === 'ArrowRight') !== rtl.value);
    handled = true;
  } else {
    switch (event.code) {
      case 'End':
        if (selectedWorkspace.value.activeFootnoteId !== null) {
          goToEndOfStaff();
          handled = true;
        }
        break;
      case 'ArrowLeft':
        if (!rtl.value) {
          throttled.moveLeft();
        } else {
          throttled.moveForward();
        }
        handled = true;
        break;
      case 'ArrowRight':
        if (!rtl.value) {
          throttled.moveForward();
        } else {
          throttled.moveLeft();
        }
        handled = true;
        break;
      case 'ArrowDown': {
        const element = selectedElement.value;
        if (
          (event.ctrlKey || event.metaKey) &&
          element != null &&
          isSyllableElement(element)
        ) {
          void focusSelectedNoteLyrics(element);
          handled = true;
        }
        break;
      }
      case 'Space':
        if (!event.repeat) {
          if (audioService.state === AudioState.Stopped || event.ctrlKey) {
            playAudio();
          } else {
            pauseAudio();
          }
          handled = true;
        }
        break;
      case 'Backspace':
        handled = true;
        throttled.deletePreviousElement();
        break;
      case 'Delete':
        handled = true;
        throttled.deleteSelectedElement();
        break;
    }
  }

  if (canInsertElement() && !event.ctrlKey && !event.metaKey && !event.altKey) {
    if (neumeKeyboard.isModifier(event.code)) {
      keyboardModifier.value = event.code;
      handled = true;
    }

    const quantitativeMapping = neumeKeyboard.findQuantitativeMapping(
      event,
      keyboardModifier.value,
    );

    if (quantitativeMapping != null) {
      handled = true;

      if (quantitativeMapping.acceptsLyricsOption != null) {
        if (selectedElement.value?.elementType === ElementType.Note) {
          throttled.updateNoteAndSave(selectedElement.value as NoteElement, {
            acceptsLyrics: quantitativeMapping.acceptsLyricsOption,
          });
        }
      } else {
        throttled.addQuantitativeNeume(
          quantitativeMapping.neume as QuantitativeNeume,
        );
      }
    }

    const tempoMapping = neumeKeyboard.findTempoMapping(
      event,
      keyboardModifier.value,
    );

    if (tempoMapping != null) {
      handled = true;
      throttled.addTempo(tempoMapping.neume as TempoSign);
    }

    if (
      keyboardModifier.value == null &&
      neumeKeyboard.isMartyria(event.code)
    ) {
      handled = true;
      throttled.addAutoMartyria(event.shiftKey);
    }

    const martyriaConfigMapping = neumeKeyboard.findMartyriaConfigMapping(
      event,
      keyboardModifier.value,
    );

    if (martyriaConfigMapping != null) {
      if (martyriaConfigMapping.note != null) {
        handled = true;

        throttled.addAutoMartyria(
          martyriaConfigMapping.martyriaAlignmentToggle,
          martyriaConfigMapping.note,
        );
      }
    }

    const measureBarMapping = neumeKeyboard.findMeasureBarMapping(
      event,
      keyboardModifier.value,
    );

    if (measureBarMapping != null) {
      handled = true;
      if (!event.repeat) {
        throttled.setBarType(measureBarMapping.neume as MeasureBar);
      }
    }

    // With an alternate line selected, shortcuts modify its last neume, as the
    // neume toolbar does.
    const targetElement = selectedElementForNeumeToolbar.value;

    if (targetElement?.elementType === ElementType.Note && !event.repeat) {
      const noteElement = targetElement as NoteElement;

      const gorgonMapping = neumeKeyboard.findGorgonMapping(
        event,
        keyboardModifier.value,
      );

      if (gorgonMapping != null) {
        handled = true;
        const gorgonNeumes = gorgonMapping.neumes as GorgonNeume[];
        const secondaryGorgonNeume = getSecondaryGorgonNeume(gorgonNeumes);

        if (
          toolbarInnerNeume.value === 'Secondary' &&
          noteElement.quantitativeNeume !== QuantitativeNeume.Hyporoe &&
          getSecondaryNeume(noteElement.quantitativeNeume) != null &&
          secondaryGorgonNeume != null
        ) {
          throttled.setSecondaryGorgon(noteElement, secondaryGorgonNeume);
        } else {
          throttled.setGorgon(noteElement, gorgonNeumes);
        }
      }

      const vocalExpressionMapping = neumeKeyboard.findVocalExpressionMapping(
        event,
        keyboardModifier.value,
      );

      if (vocalExpressionMapping != null) {
        handled = true;

        if (vocalExpressionMapping.neume === VocalExpressionNeume.Vareia) {
          throttled.updateNoteAndSave(noteElement, {
            vareia: !noteElement.vareia,
          });
        } else {
          throttled.setVocalExpression(
            noteElement,
            vocalExpressionMapping.neume as VocalExpressionNeume,
          );
        }
      }

      const tieMapping = neumeKeyboard.findTieMapping(
        event,
        keyboardModifier.value,
      );

      if (tieMapping != null) {
        handled = true;

        throttled.setTie(noteElement, tieMapping.neumes as Tie[]);
      }

      const fthoraMapping = neumeKeyboard.findFthoraMapping(
        event,
        keyboardModifier.value,
      );

      if (fthoraMapping != null) {
        handled = true;
        throttled.setFthoraNote(noteElement, fthoraMapping.neumes as Fthora[]);
      }

      const accidentalMapping = neumeKeyboard.findAccidentalMapping(
        event,
        keyboardModifier.value,
      );

      if (accidentalMapping != null) {
        handled = true;
        throttled.setAccidental(
          noteElement,
          accidentalMapping.neume as Accidental,
        );
      }

      const hapliMapping = neumeKeyboard.findHapliMapping(
        event,
        keyboardModifier.value,
      );

      if (hapliMapping != null) {
        handled = true;

        if (hapliMapping.neume === TimeNeume.Koronis) {
          throttled.updateNoteAndSave(noteElement, {
            koronis: !noteElement.koronis,
          });
        } else {
          throttled.setTimeNeume(noteElement, hapliMapping.neume as TimeNeume);
        }
      }

      const measureNumberMapping = neumeKeyboard.findMeasureNumberMapping(
        event,
        keyboardModifier.value,
      );

      if (measureNumberMapping != null) {
        handled = true;
        throttled.setMeasureNumber(
          noteElement,
          measureNumberMapping.neume as MeasureNumber,
        );
      }

      const isonMapping = neumeKeyboard.findIsonMapping(
        event,
        keyboardModifier.value,
      );

      if (isonMapping != null) {
        handled = true;
        throttled.setIson(noteElement, isonMapping.neume as Ison);
      }

      if (
        keyboardModifier.value == null &&
        neumeKeyboard.isKlasma(event.code)
      ) {
        throttled.setKlasma(noteElement);
      } else if (
        keyboardModifier.value == null &&
        neumeKeyboard.isNoteIndicator(event.code)
      ) {
        throttled.updateNoteAndSave(noteElement, {
          noteIndicator: !noteElement.noteIndicator,
        });
      }
    } else if (
      targetElement?.elementType === ElementType.Martyria &&
      !event.repeat
    ) {
      const martyriaElement = targetElement as MartyriaElement;

      const fthoraMapping = neumeKeyboard.findFthoraMapping(
        event,
        keyboardModifier.value,
      );

      if (fthoraMapping != null) {
        handled = true;
        throttled.setFthoraMartyria(
          martyriaElement,
          fthoraMapping.neumes as Fthora[],
        );
      }

      const tempoMapping = neumeKeyboard.findMartyriaTempoMapping(
        event,
        keyboardModifier.value,
      );

      if (tempoMapping != null) {
        handled = true;
        throttled.setMartyriaTempo(
          martyriaElement,
          tempoMapping.neume as TempoSign,
        );
      }

      const martyriaConfigMapping = neumeKeyboard.findMartyriaConfigMapping(
        event,
        keyboardModifier.value,
      );

      if (martyriaConfigMapping != null) {
        handled = true;

        if (martyriaConfigMapping.note != null) {
          // This case will not currently happen
          // because no keyboard mapping exist for it
          throttled.updateMartyria(martyriaElement, {
            note: martyriaConfigMapping.note,
            auto: false,
          });
        } else if (martyriaConfigMapping.scale != null) {
          if (martyriaElement.scale !== martyriaConfigMapping.scale) {
            throttled.updateMartyria(martyriaElement, {
              scale: martyriaConfigMapping.scale,
              auto: false,
            });
          }
        } else if (martyriaConfigMapping.martyriaAlignmentToggle === true) {
          throttled.updateMartyria(martyriaElement, {
            alignRight: !martyriaElement.alignRight,
          });
        } else if (martyriaConfigMapping.martyriaAutoToggle === true) {
          throttled.updateMartyria(martyriaElement, {
            auto: !martyriaElement.auto,
          });
        }
      }
    }
  }
  if (handled) {
    event.preventDefault();
  }
}

function onKeydownLyrics(event: KeyboardEvent) {
  let handled = false;

  // Do not allow enter key in lyrics
  if (event.code === 'Enter') {
    event.preventDefault();
    return;
  }

  switch (event.code) {
    case 'ArrowRight':
      if (event.shiftKey) {
        return;
      }

      if (event.ctrlKey || event.metaKey) {
        if (!rtl.value) {
          throttled.moveToNextLyricBox();
        } else {
          throttled.moveToPreviousLyricBox();
        }
        handled = true;
      } else if (
        !rtl.value &&
        getCursorPosition() === getLyricLength(selectedLyrics.value!)
      ) {
        throttled.moveToNextLyricBox();
        handled = true;
      } else if (rtl.value && getCursorPosition() === 0) {
        throttled.moveToPreviousLyricBox();
        handled = true;
      }
      break;
    case 'ArrowLeft':
      if (event.shiftKey) {
        return;
      }

      if (event.ctrlKey || event.metaKey) {
        if (!rtl.value) {
          throttled.moveToPreviousLyricBox();
        } else {
          throttled.moveToNextLyricBox();
        }
        handled = true;
      } else if (!rtl.value && getCursorPosition() === 0) {
        throttled.moveToPreviousLyricBox();
        handled = true;
      } else if (
        rtl.value &&
        getCursorPosition() === getLyricLength(selectedLyrics.value!)
      ) {
        throttled.moveToNextLyricBox();
        handled = true;
      }
      break;
    case 'ArrowUp':
      if (event.shiftKey) {
        return;
      }

      if (event.ctrlKey || event.metaKey) {
        selectedElement.value = selectedLyrics.value;
        blurActiveElement();
        window.getSelection()?.removeAllRanges();
        handled = true;
      }
      break;
    case 'Space':
      // Ctrl + Space should add a normal space character
      if (event.ctrlKey || event.metaKey) {
        document.execCommand('insertText', false, ' ');
      } else {
        throttled.moveToNextLyricBox(true);
      }
      handled = true;
      break;
    case 'Tab':
      // The browser's Tab picks its target before the blur commits the
      // lyric, and the resulting layout can remount that target, which
      // drops focus. Move like the arrow keys instead, which commit first
      // in both directions. Past the first or last lyric, Tab keeps its
      // default and leaves the score.
      if (event.ctrlKey || event.metaKey || event.altKey) {
        return;
      }
      // An input method can use Tab itself, e.g. to step through candidates.
      if (event.isComposing) {
        return;
      }
      // The lyric stays selected after focus leaves it, e.g. for a drop cap.
      if (
        getLyricsComponentForElement(selectedLyrics.value!)?.htmlElement !==
        document.activeElement
      ) {
        return;
      }
      if (getAdjacentLyricBoxIndex(event.shiftKey ? -1 : 1) >= 0) {
        // Throttle only a held key. Delaying a separate press would send
        // text typed right after it to the lyric being left.
        const move = event.repeat
          ? throttled
          : { moveToPreviousLyricBox, moveToNextLyricBox };
        if (event.shiftKey) {
          move.moveToPreviousLyricBox();
        } else {
          move.moveToNextLyricBox();
        }
        handled = true;
      }
      break;
    case 'Minus': {
      if (event.shiftKey) {
        document.execCommand('insertText', false, '_');
      } else {
        document.execCommand('insertText', false, '-');
      }

      // Ctrl key overrides the "go to next lyrics" (Alt key for mac)
      const overridden =
        (platformService.isMac && event.altKey) ||
        (!platformService.isMac && event.ctrlKey);

      if (
        !overridden &&
        getCursorPosition() === getLyricLength(selectedLyrics.value!)
      ) {
        if (getAdjacentLyricBoxIndex(1) >= 0) {
          throttled.moveToNextLyricBox();
        } else {
          // If this is the last lyric box, blur
          // so that the melisma is registered and
          // the user doesn't accidentally type more
          // characters into box
          const index = activeElements.value.indexOf(selectedLyrics.value!);
          getLyricsComponent(index)!.blur();
        }
      }

      handled = true;
      break;
    }
    case 'KeyJ': {
      if (!rtl.value) {
        return;
      }
      if (event.shiftKey) {
        document.execCommand('insertText', false, TATWEEL);
      } else {
        return;
      }

      // Ctrl key overrides the "go to next lyrics" (Alt key for mac)
      const overridden =
        (platformService.isMac && event.altKey) ||
        (!platformService.isMac && event.ctrlKey);

      if (
        !overridden &&
        getCursorPosition() === getLyricLength(selectedLyrics.value!)
      ) {
        if (getAdjacentLyricBoxIndex(1) >= 0) {
          throttled.moveToNextLyricBox();
        } else {
          // If this is the last lyric box, blur
          // so that the melisma is registered and
          // the user doesn't accidentally type more
          // characters into box
          const index = activeElements.value.indexOf(selectedLyrics.value!);
          getLyricsComponent(index)!.blur();
        }
      }

      handled = true;
      break;
    }
  }

  if (handled) {
    event.preventDefault();
  }
}

function onKeydownDropCap(event: KeyboardEvent) {
  const index = activeElements.value.indexOf(selectedElement.value!);
  const htmlElement = getElementComponent<InstanceType<typeof DropCap>>(index);
  if (htmlElement === undefined) {
    return;
  }

  let handled = false;
  switch (event.code) {
    case 'Enter':
      // Do not allow enter key in drop caps
      handled = true;
      break;
    case 'Tab':
      throttled.moveRight();
      handled = true;
      break;
    case 'ArrowLeft':
      if (!rtl.value && getCursorPosition() === 0) {
        throttled.moveLeft();
        handled = true;
      } else if (
        rtl.value &&
        getCursorPosition() === htmlElement.textElement.getInnerText().length
      ) {
        throttled.moveRight();
        handled = true;
      }
      break;
    case 'ArrowRight':
      if (
        !rtl.value &&
        getCursorPosition() === htmlElement.textElement.getInnerText().length
      ) {
        throttled.moveRight();
        handled = true;
      } else if (rtl.value && getCursorPosition() === 0) {
        throttled.moveLeft();
        handled = true;
      }
      break;
  }

  if (handled) {
    event.preventDefault();
  }
}

function onKeydownTextBox(event: KeyboardEvent) {
  const index = activeElements.value.indexOf(selectedElement.value!);
  const htmlElement = getElementComponent<InstanceType<typeof TextBox>>(index);
  if (htmlElement === undefined) {
    return;
  }

  let handled = false;
  switch (event.code) {
    case 'Tab':
      throttled.moveRight();
      handled = true;
      break;
    case 'ArrowLeft':
      if (!rtl.value && getCursorPosition() === 0) {
        throttled.moveLeft();
        handled = true;
      } else if (
        rtl.value &&
        getCursorPosition() ===
          htmlElement.getTextElement().getInnerText().length
      ) {
        throttled.moveRight();
        handled = true;
      }
      break;
    case 'ArrowRight':
      if (
        !rtl.value &&
        getCursorPosition() ===
          htmlElement.getTextElement().getInnerText().length
      ) {
        throttled.moveRight();
        handled = true;
      } else if (rtl.value && getCursorPosition() === 0) {
        throttled.moveLeft();
        handled = true;
      }
      break;
  }

  if (handled) {
    event.preventDefault();
  }
}

function onKeydownMac(event: KeyboardEvent) {
  if (handleEditShortcut(event)) {
    event.preventDefault();
  }
}

function handleEditShortcut(event: KeyboardEvent, canPaste: boolean = true) {
  if (!isPlatformShortcutPressed(event)) {
    return false;
  }

  switch (event.code) {
    case 'KeyA':
      document.execCommand('selectAll');
      return true;
    case 'KeyC':
      document.execCommand('copy');
      return true;
    case 'KeyV':
      if (!canPaste) {
        return false;
      }

      void pasteTextFromClipboard();
      return true;
    case 'KeyX':
      document.execCommand('cut');
      return true;
    case 'KeyY':
      if (!platformService.isMac) {
        document.execCommand('redo');
        return true;
      }

      return false;
    case 'KeyZ':
      if (platformService.isMac && event.shiftKey) {
        document.execCommand('redo');
        return true;
      }

      if (!event.shiftKey) {
        document.execCommand('undo');
        return true;
      }

      return false;
    default:
      return false;
  }
}

function handleDialogEditShortcut(event: KeyboardEvent) {
  return handleEditShortcut(
    event,
    isElectron() || isContentEditableTarget(event.target),
  );
}

function isPlatformShortcutPressed(event: KeyboardEvent) {
  return platformService.isMac ? event.metaKey : event.ctrlKey && !event.altKey;
}

function isContentEditableTarget(target: EventTarget | null) {
  const element =
    target instanceof Element
      ? target
      : target instanceof Node
        ? target.parentElement
        : null;

  return (
    element != null &&
    ((element instanceof HTMLElement && element.isContentEditable) ||
      element.closest(
        '[contenteditable="true"], [contenteditable="plaintext-only"]',
      ) != null)
  );
}

function onKeyup(event: KeyboardEvent) {
  let handled = false;

  if (keyboardModifier.value === event.code) {
    keyboardModifier.value = null;
    handled = true;
  }

  if (handled) {
    event.preventDefault();
  }
}

/**
 * THE gate for putting score elements on the clipboard.
 *
 * Rich-text box content lives in the live CKEditor instance and is only synced
 * into `element.content` by an explicit flush (see `flushPendingRichTextEditors`).
 * `clone()` reads `element.content`, so we MUST flush before cloning or the
 * clipboard captures pre-edit content whenever the editor was never blurred.
 * Routing every copy/cut clone through here keeps the flush and the clone
 * inseparable -- a new clipboard path cannot forget the flush.
 */
function flushAndCloneForClipboard(
  elementsToClone: ScoreElement[],
): ScoreElement[] {
  flushPendingRichTextEditors(selectedWorkspace.value);
  return elementsToClone.map((x) => x.clone());
}

function createClipboardState(elementsToCopy: ScoreElement[]): ClipboardState {
  const elements = flushAndCloneForClipboard(elementsToCopy);
  // Interior bars are copied; the bar after the last element is an edge of
  // the selection, not part of it.
  const last = elements.at(-1);
  if (last !== undefined) {
    last.barAfter = null;
  }
  const footnotes = captureFootnotes(score.value, elementsToCopy);
  const content = [
    ...elementsToCopy,
    ...footnotes.flatMap((body) => body.staff.elements),
  ];
  const initialMartyriaStyles =
    collectClipboardInitialMartyriaStylesFromElements(
      content,
      score.value.initialMartyriaStyles,
    );
  return {
    elements,
    barStyle: pickBarStyle(score.value.pageSetup),
    footnotes,
    paragraphStyleIds: collectClipboardParagraphStyleIdsFromElements(
      content,
      initialMartyriaStyles,
    ),
    paragraphStyles: collectClipboardParagraphStylesFromElements(
      content,
      initialMartyriaStyles,
      score.value.paragraphStyles,
    ),
    initialMartyriaStyles,
  };
}

const canCutCopySelected = computed(() =>
  selectionRange.value != null
    ? selectedRangeElements.value.size > 0
    : selectedElement.value != null,
);

const canPasteSelected = computed(
  () => clipboard.value.elements.length > 0 && canInsertElement(),
);

const canSelectAllElements = computed(() => activeElements.value.length > 0);

function getSelectedElements() {
  if (selectionRange.value != null) {
    return [...selectedRangeElements.value];
  }

  if (selectedElement.value != null) {
    return [selectedElement.value];
  }

  return [];
}

function onCutScoreElements() {
  if (selectionRange.value != null) {
    const start = Math.min(
      selectionRange.value.start,
      selectionRange.value.end,
    );

    const elementsToCut = getSelectedElements();

    clipboard.value = createClipboardState(elementsToCut);

    commandService.value.executeAsBatch(
      removalCommands(elementsToCut, activeStaff.value, {
        moveMeasureNumbers: false,
      }),
    );

    refreshStaffLyrics();

    selectionRange.value = null;
    selectedElement.value = activeElements.value[start] ?? null;

    save();
  } else if (selectedElement.value != null) {
    const currentIndex = selectedElementIndex.value;

    clipboard.value = createClipboardState([selectedElement.value]);

    removeScoreElement(selectedElement.value);

    selectedElement.value = activeElements.value[currentIndex] ?? null;

    save();
  }
}

function onCopyScoreElements() {
  const elementsToCopy = getSelectedElements();

  if (elementsToCopy.length > 0) {
    clipboard.value = createClipboardState(elementsToCopy);
  }
}

function cloneClipboardForPaste(
  includeLyrics: boolean,
  importedStyles: ImportedClipboardStyles,
) {
  const elements = clipboard.value.elements.map((element) => {
    const clone = element.clone({ includeLyrics });
    rewriteClipboardElementStyleReferences(clone, importedStyles);
    return clone;
  });
  const index = insertionIndexAfterSelection();
  const capturedFootnotes = fitCopiedMeasures(
    elements,
    clipboard.value.footnotes,
    clipboard.value.barStyle,
    score.value.pageSetup,
    {
      destination: activeStaff.value,
      index,
      beforeBar: insertsBeforeSelectedBar(index),
    },
  );
  const footnotes = prepareFootnotePaste(elements, capturedFootnotes);
  for (const footnote of footnotes) {
    footnote.staff.elements.forEach((element) =>
      rewriteClipboardElementStyleReferences(element, importedStyles),
    );
  }
  return { elements, footnotes };
}

function collectClipboardParagraphStylesForPaste(includeLyrics: boolean) {
  return collectClipboardParagraphStylesForPassageAndFootnotes(
    clipboard.value.elements,
    clipboard.value.footnotes.flatMap((body) => body.staff.elements),
    includeLyrics,
    clipboard.value.paragraphStyles,
    clipboard.value.initialMartyriaStyles,
  );
}

// Resolves every style the clipboard carries against the score, and clones
// the clipboard content with its references rewritten to match.
function resolveClipboardStylesForPaste(includeLyrics: boolean) {
  const importedStyles = importClipboardStyles(
    {
      paragraphStyles: collectClipboardParagraphStylesForPaste(includeLyrics),
      paragraphStyleIds: clipboard.value.paragraphStyleIds,
      initialMartyriaStyles: clipboard.value.initialMartyriaStyles,
    },
    score.value,
  );

  return {
    importedStylesCommand: createImportedStylesCommand(importedStyles.imported),
    pastedElements: cloneClipboardForPaste(includeLyrics, importedStyles),
  };
}

function createImportedStylesCommand(imported: ScoreStyles): Command | null {
  const newValues = getScoreStyleAdditions(score.value, imported);

  return newValues == null
    ? null
    : scoreCommandFactory.create('update-properties', {
        target: score.value,
        newValues,
      });
}

function footnotePasteCommands(footnotes: Footnote[]): Command[] {
  if (footnotes.length === 0) {
    return [];
  }
  return [
    new CommandFactory<Footnote>().create('add-to-collection', {
      collection: score.value.footnotes,
      elements: footnotes,
    }),
  ];
}

function onPasteScoreElements(includeLyrics: boolean) {
  if (!isMainStaff.value && clipboard.value.footnotes.length > 0) {
    toast.error(t(($) => $.menu.footnotes.nested, { ns: 'menu' }));
    return;
  }
  if (clipboard.value.elements.length > 0 && canInsertElement()) {
    // The start of the staff is a gap before the first element, so the first
    // paste inserts there in every entry mode, as at the end of the staff.
    if (selectedWorkspace.value.insertAtStart) {
      onPasteScoreElementsInsert(includeLyrics);
      return;
    }

    switch (entryMode.value) {
      case EntryMode.Insert:
        onPasteScoreElementsInsert(includeLyrics);
        break;
      case EntryMode.Auto:
        onPasteScoreElementsAuto(includeLyrics);
        break;
      case EntryMode.Edit:
        onPasteScoreElementsEdit(includeLyrics);
        break;
    }
  }
}

function onPasteScoreElementsInsert(includeLyrics: boolean) {
  if (clipboard.value.elements.length === 0) {
    return;
  }

  const insertAtIndex = insertionIndexAfterSelection();

  const {
    importedStylesCommand,
    pastedElements: { elements: newElements, footnotes },
  } = resolveClipboardStylesForPaste(includeLyrics);
  const commands: Command[] = footnotePasteCommands(footnotes);

  if (importedStylesCommand != null) {
    commands.push(importedStylesCommand);
  }

  commands.push(
    ...barMoveCommandsForInsertion(insertAtIndex, newElements),
    scoreElementCommandFactory.create('add-to-collection', {
      elements: newElements,
      collection: activeElements.value,
      insertAtIndex,
    }),
  );

  runWithResizableParagraphStyleRecalc(() => {
    commandService.value.executeAsBatch(commands);
  });

  refreshStaffLyrics();

  selectedElement.value = newElements.at(-1)!;
  scrollElementIntoView(selectedElement.value);
  save();
}

function onPasteScoreElementsEdit(includeLyrics: boolean) {
  if (clipboard.value.elements.length === 0) {
    return;
  }

  const commands: Command[] = [];
  const {
    importedStylesCommand,
    pastedElements: { elements: pastedElements, footnotes },
  } = resolveClipboardStylesForPaste(includeLyrics);
  commands.push(...footnotePasteCommands(footnotes));

  if (importedStylesCommand != null) {
    commands.push(importedStylesCommand);
  }

  let currentIndex = insertionIndexOrSelection();

  for (const clipboardElement of pastedElements) {
    const currentElement = activeElements.value[currentIndex];
    if (
      currentElement instanceof FootnoteAnchorElement &&
      clipboardElement instanceof FootnoteAnchorElement &&
      clipboardElement.footnoteId === null
    ) {
      transferFootnoteReference(currentElement, clipboardElement);
    } else if (currentElement !== undefined) {
      commands.push(...footnoteRemovalCommands(score.value, [currentElement]));
    }

    if (currentIndex >= activeElements.value.length) {
      commands.push(
        scoreElementCommandFactory.create('add-to-collection', {
          elements: [clipboardElement],
          collection: activeElements.value,
          insertAtIndex: currentIndex,
        }),
      );
    } else {
      if (currentElement.elementType === clipboardElement.elementType) {
        switch (currentElement.elementType) {
          case ElementType.Note:
            if (
              !shallowEquals(
                (currentElement as NoteElement).getClipboardProperties(
                  includeLyrics,
                ),
                (clipboardElement as NoteElement).getClipboardProperties(
                  includeLyrics,
                ),
              )
            ) {
              commands.push(
                noteElementCommandFactory.create('update-properties', {
                  target: currentElement as NoteElement,
                  newValues: (
                    clipboardElement as NoteElement
                  ).getClipboardProperties(includeLyrics),
                }),
              );
            }
            break;
          case ElementType.Tempo:
            if (
              !shallowEquals(
                (currentElement as TempoElement).getClipboardProperties(),
                (clipboardElement as TempoElement).getClipboardProperties(),
              )
            ) {
              commands.push(
                tempoCommandFactory.create('update-properties', {
                  target: currentElement as TempoElement,
                  newValues: (
                    clipboardElement as TempoElement
                  ).getClipboardProperties(),
                }),
              );
            }
            break;
          case ElementType.Martyria:
            if (
              !shallowEquals(
                (currentElement as MartyriaElement).getClipboardProperties(),
                (clipboardElement as MartyriaElement).getClipboardProperties(),
              )
            ) {
              commands.push(
                martyriaCommandFactory.create('update-properties', {
                  target: currentElement as MartyriaElement,
                  newValues: (
                    clipboardElement as MartyriaElement
                  ).getClipboardProperties(),
                }),
              );
            }
            break;
          case ElementType.DropCap:
            if (
              !shallowEquals(
                (currentElement as DropCapElement).getClipboardProperties(),
                (clipboardElement as DropCapElement).getClipboardProperties(),
              )
            ) {
              commands.push(
                dropCapCommandFactory.create('update-properties', {
                  target: currentElement as DropCapElement,
                  newValues: (
                    clipboardElement as DropCapElement
                  ).getClipboardProperties(),
                }),
              );
            }
            break;
          case ElementType.ModeKey:
            if (
              !shallowEquals(
                (currentElement as ModeKeyElement).getClipboardProperties(),
                (clipboardElement as ModeKeyElement).getClipboardProperties(),
              )
            ) {
              commands.push(
                modeKeyCommandFactory.create('update-properties', {
                  target: currentElement as ModeKeyElement,
                  newValues: (
                    clipboardElement as ModeKeyElement
                  ).getClipboardProperties(),
                }),
              );
            }
            break;
          case ElementType.TextBox:
            if (
              !shallowEquals(
                (currentElement as TextBoxElement).getClipboardProperties(),
                (clipboardElement as TextBoxElement).getClipboardProperties(),
              )
            ) {
              commands.push(
                textBoxCommandFactory.create('update-properties', {
                  target: currentElement as TextBoxElement,
                  newValues: (
                    clipboardElement as TextBoxElement
                  ).getClipboardProperties(),
                }),
              );
            }
            break;
          case ElementType.RichTextBox:
            if (
              !shallowEquals(
                (currentElement as RichTextBoxElement).getClipboardProperties(),
                (
                  clipboardElement as RichTextBoxElement
                ).getClipboardProperties(),
              )
            ) {
              commands.push(
                new CommandFactory<RichTextBoxElement>().create(
                  'update-properties',
                  {
                    target: currentElement as RichTextBoxElement,
                    newValues: (
                      clipboardElement as RichTextBoxElement
                    ).getClipboardProperties(),
                  },
                ),
              );
            }
            break;
        }
      } else {
        commands.push(
          scoreElementCommandFactory.create('replace-element-in-collection', {
            element: clipboardElement,
            collection: activeElements.value,
            replaceAtIndex: currentIndex,
          }),
        );
      }
    }

    currentIndex++;
  }

  const workspace = selectedWorkspace.value;
  const revision = workspace.contentRevision;
  if (commands.length > 0) {
    runWithResizableParagraphStyleRecalc(() => {
      if (commands.length > 1) {
        commandService.value.executeAsBatch(commands);
      } else {
        commandService.value.execute(commands[0]);
      }
    });
  }
  const changed = workspace.contentRevision !== revision;
  if (changed) {
    refreshStaffLyrics();
  }

  if (selectedElement.value == null) {
    selectedElement.value = pastedElements.at(-1)!;
  }
  scrollElementIntoView(selectedElement.value);

  // A paste can move the selection without editing the score. Only request
  // layout when a command changed the content.
  if (changed) {
    save();
  }
}

function onPasteScoreElementsAuto(includeLyrics: boolean) {
  moveRight();
  const currentIndex = insertionIndexOrSelection();

  onPasteScoreElementsEdit(includeLyrics);

  // Set the selected element to the last element that was pasted
  selectedElement.value =
    activeElements.value[currentIndex + clipboard.value.elements.length - 1];
  scrollElementIntoView(selectedElement.value);
}

function getLyricLength(element: NoteElement) {
  return getLyricsComponent(
    activeElements.value.indexOf(element),
  )!.getInnerText().length;
}

function getNextScoreElement(element: ScoreElement) {
  return activeElements.value[element.index + 1] ?? null;
}

function isNavigableElement(element: ScoreElement) {
  return (
    navigableElements.includes(element.elementType) ||
    (selectedWorkspace.value.activeFootnoteId !== null &&
      element.elementType === ElementType.RichTextBox)
  );
}

function moveLeft() {
  // From a bar, to the neume before it or the start of the staff.
  const barOwner = selectedBarOwner.value;
  if (barOwner != null) {
    if (barOwner instanceof Staff) {
      goToStartOfStaff();
    } else {
      selectElementByKeyboard(barOwner);
    }
    return true;
  }

  let index = -1;

  if (selectedElement.value) {
    index = activeElements.value.indexOf(selectedElement.value);
  } else if (selectionRange.value) {
    index = selectionRange.value.end;
  } else if (isNothingSelected()) {
    index = insertionSlotIndex();
  }

  // Moving left from the first element reaches the bar before it, if any,
  // then the start of the staff.
  if (index === 0 && selectedElement.value != null) {
    blurSelectedTextElement(index);
    if (activeStaff.value.startBar != null) {
      selectBar(activeStaff.value);
    } else {
      goToStartOfStaff();
    }
    return true;
  }

  // Stop on the bar before the selection or the insertion slot.
  const previous = activeElements.value[index - 1];
  if (
    previous !== undefined &&
    getOwnedBar(previous) != null &&
    selectionRange.value == null &&
    !(index === 0 && selectedWorkspace.value.insertAtStart)
  ) {
    blurSelectedTextElement(index);
    selectBar(previous);
    return true;
  }

  if (index - 1 >= 0 && isNavigableElement(activeElements.value[index - 1])) {
    blurSelectedTextElement(index);
    selectElementByKeyboard(activeElements.value[index - 1]);
    return true;
  }

  return false;
}

// Arrow key navigation toward the end of the staff. From the start of the
// staff, this selects the first element. moveRight() is also used by entry
// modes, so it never moves from the start.
function moveForward() {
  // From a bar, to the neume after it or the end of the staff.
  if (selectedBarOwner.value != null) {
    const next = activeElements.value[indexOfSelectedBar() + 1];
    if (next === undefined) {
      clearSelection();
      scrollInsertionCaretIntoView();
    } else if (isNavigableElement(next)) {
      selectElementByKeyboard(next);
    }
    return;
  }

  // Stop on the bar after the selected element.
  if (
    selectedElement.value != null &&
    getOwnedBar(selectedElement.value) != null
  ) {
    blurSelectedTextElement(selectedElementIndex.value);
    selectBar(selectedElement.value);
    return;
  }

  if (!selectedWorkspace.value.insertAtStart) {
    moveRight();
    return;
  }

  if (activeStaff.value.startBar != null) {
    selectBar(activeStaff.value);
    return;
  }

  const element = activeElements.value[0];
  if (element !== undefined && isNavigableElement(element)) {
    selectElementByKeyboard(element);
  }
}

// If the selected element is a drop cap or text box, blur it before the
// selection moves.
function blurSelectedTextElement(index: number) {
  if (selectedElement.value?.elementType === ElementType.DropCap) {
    getElementComponent<InstanceType<typeof DropCap>>(index)!.blur();
  } else if (selectedElement.value?.elementType === ElementType.TextBox) {
    getElementComponent<InstanceType<typeof TextBox>>(index)!.blur();
  }
}

// The start and end of the staff have no position on the page, so the
// element's page may be offscreen and unmounted. Text elements are focused
// once their page has mounted.
function selectElementByKeyboard(element: ScoreElement) {
  const fromSlot = isNothingSelected();
  selectedElement.value = element;

  if (element instanceof DropCapElement || element instanceof TextBoxElement) {
    // focusTextElement() reveals the element itself.
    void focusTextElement(element);
    return;
  }

  if (fromSlot) {
    void revealElement(element);
  }

  if (element instanceof RichTextBoxElement) {
    focusSelectedRichTextBoxEditor(element);
  }
}

function moveRight() {
  let index = -1;

  if (selectedElement.value) {
    index = activeElements.value.indexOf(selectedElement.value);
  } else if (selectionRange.value) {
    index = selectionRange.value.end;
  }

  const isLast = index === activeElements.value.length - 1;

  if (
    index >= 0 &&
    (isLast || isNavigableElement(activeElements.value[index + 1]))
  ) {
    blurSelectedTextElement(index);

    // Moving right from the last element reaches the end of the staff.
    if (isLast) {
      clearSelection();
      scrollInsertionCaretIntoView();
      return true;
    }

    selectedElement.value = activeElements.value[index + 1];

    // If the newly selected element is a drop cap, focus it
    if (selectedElement.value.elementType === ElementType.DropCap) {
      getElementComponent<InstanceType<typeof DropCap>>(index + 1)!.focus();
    } else if (selectedElement.value.elementType === ElementType.TextBox) {
      getElementComponent<InstanceType<typeof TextBox>>(index + 1)!.focus();
    } else if (selectedElement.value instanceof RichTextBoxElement) {
      focusSelectedRichTextBoxEditor(selectedElement.value);
    }

    return true;
  }

  return false;
}

function moveSelectionLeft() {
  if (selectionRange.value != null) {
    if (
      selectionRange.value.end > 0 &&
      navigableElements.includes(
        activeElements.value[selectionRange.value.end - 1].elementType,
      )
    ) {
      setSelectionRange(activeElements.value[selectionRange.value.end - 1]);
    }
  } else if (
    selectedElement.value != null &&
    selectedElementIndex.value > 0 &&
    navigableElements.includes(
      activeElements.value[selectedElementIndex.value - 1].elementType,
    )
  ) {
    setSelectionRange(activeElements.value[selectedElementIndex.value - 1]);
  } else if (isNothingSelected() && !selectedWorkspace.value.insertAtStart) {
    // From the end of the staff, start the range on the last element.
    startSelectionRangeAt(activeElements.value.length - 1);
  }
}

function moveSelectionRight() {
  if (selectionRange.value != null) {
    if (
      selectionRange.value.end + 1 < activeElements.value.length &&
      navigableElements.includes(
        activeElements.value[selectionRange.value.end + 1].elementType,
      )
    ) {
      setSelectionRange(activeElements.value[selectionRange.value.end + 1]);
    }
  } else if (
    selectedElement.value != null &&
    selectedElementIndex.value + 1 < activeElements.value.length &&
    navigableElements.includes(
      activeElements.value[selectedElementIndex.value + 1].elementType,
    )
  ) {
    setSelectionRange(activeElements.value[selectedElementIndex.value + 1]);
  } else if (selectedWorkspace.value.insertAtStart) {
    // From the start of the staff, start the range on the first element.
    startSelectionRangeAt(0);
  }
}

function startSelectionRangeAt(index: number) {
  const element = activeElements.value[index];
  if (
    element === undefined ||
    !navigableElements.includes(element.elementType)
  ) {
    return;
  }
  selectionRange.value = { start: index, end: index };
  void revealElement(element);
}

function getAdjacentLyricBoxIndex(step: 1 | -1) {
  if (selectedLyrics.value) {
    const elements = activeElements.value;
    const currentIndex = elements.indexOf(selectedLyrics.value);

    // Find the index of the nearest note in this direction
    for (
      let i = currentIndex + step;
      i >= 0 && i < elements.length;
      i += step
    ) {
      if (elements[i].elementType === ElementType.Note) {
        return i;
      }
    }
  }

  return -1;
}

function moveToAdjacentLyricBox(step: 1 | -1, clearMelisma = false) {
  const current = selectedLyrics.value;
  const index = getAdjacentLyricBoxIndex(step);
  if (current === null || index < 0) {
    return false;
  }
  return moveToLyricBox(current, activeElements.value[index], clearMelisma);
}

function moveToNextLyricBox(clearMelisma: boolean = false) {
  return moveToAdjacentLyricBox(1, clearMelisma);
}

function moveToPreviousLyricBox() {
  return moveToAdjacentLyricBox(-1);
}

function moveToLyricBox(
  current: NoteElement,
  destination: ScoreElement,
  clearMelisma = false,
) {
  const currentBox = getLyricsComponentForElement(current);
  if (currentBox === undefined) {
    return false;
  }

  // Commit before moving focus. Repagination can remount the destination.
  const workspace = selectedWorkspace.value;
  const source = currentBox.htmlElement;
  const initialFocus = document.activeElement;
  updateLyrics(current, currentBox.getContent(), clearMelisma);

  const isCurrent = () =>
    workspace === selectedWorkspace.value &&
    selectedLyrics.value === current &&
    activeElements.value.includes(destination);
  // When repagination replaces the edited lyric's control, focus is either
  // lost to the body or restored to the replacement by restoreLyricSelection.
  const canMoveFocus = () =>
    isCurrent() &&
    document.hasFocus() &&
    (document.activeElement === initialFocus ||
      (!source.isConnected &&
        (document.activeElement === document.body ||
          document.activeElement ===
            getLyricsComponentForElement(current)?.htmlElement)));
  const focusDestination = () => {
    const component = getLyricsComponentForElement(destination);
    component?.focus(true);
    return component !== undefined;
  };
  const revealDestinationPage = async () => {
    const page = pages.value[destination.page - 1];
    if (page !== undefined && !page.isVisible) {
      page.isVisible = true;
      await nextTick();
    }
  };
  nextTick(async () => {
    if (!canMoveFocus() || focusDestination()) {
      return;
    }
    await revealDestinationPage();
    if (canMoveFocus()) {
      focusDestination();
    }
  });

  return true;
}

function calculatePageNumber() {
  let maxPercentage = 0;
  let maxPercentageIndex = -1;

  const viewportHeight =
    window.innerHeight || document.documentElement.clientHeight;

  for (let pageIndex = 0; pageIndex < pageCount.value; pageIndex++) {
    const rect = (pagesRef.value as Element[])[
      pageIndex
    ].getBoundingClientRect();

    const percentage =
      Math.max(
        0,
        rect.top > 0
          ? Math.min(rect.height, viewportHeight - rect.top)
          : rect.bottom < viewportHeight
            ? rect.bottom
            : viewportHeight,
      ) / rect.height;

    if (percentage > maxPercentage) {
      maxPercentage = percentage;
      maxPercentageIndex = pageIndex;
    }
  }

  if (maxPercentageIndex >= 0) {
    currentPageNumber.value = maxPercentageIndex + 1;
  }
}

function layoutOptions() {
  return { collectDiagnostics: shouldCollectLayoutDiagnostics.value };
}

async function runLiveSettlement(
  workspace: Workspace,
  { isCurrent, measure, waitForIdleInput }: LiveLayoutTrial,
): Promise<LiveLayoutOutcome> {
  const source = toRaw(workspace);
  const { score } = source;
  const owner = selectedRichTextBoxElement.value;
  // Include in-progress typing without committing it into score history.
  const liveContent = owner == null ? {} : getPendingRichTextBoxUpdates(owner);
  if (
    owner !== null &&
    isActiveEditorForOwner(owner) &&
    hasPendingFootnotePaste(owner, liveContent)
  ) {
    return 'deferred';
  }
  const rawOwner = owner == null ? null : toRaw(owner);
  const contentKeys = RICH_TEXT_BOX_CONTENT_KEYS.filter(
    (key) => liveContent[key] !== undefined,
  );
  const options = layoutOptions();
  const result = await measure(
    { ...options, forceFull: forceFullLayout },
    (copies) => {
      const trialOwner = rawOwner == null ? undefined : copies.get(rawOwner);
      if (trialOwner instanceof RichTextBoxElement) {
        for (const key of contentKeys) {
          trialOwner[key] = liveContent[key] ?? trialOwner[key];
        }
      }
    },
    contentKeys.length > 0,
  );
  // Record the replay below so that the next edit can reuse it, unless it
  // lays out draft content: the committed content is restored afterward, and
  // a record of the draft geometry would outlive an undo of the draft.
  // Without pending changes, the last layout of the originals differs only
  // in measured heights, so the replay reuses its paragraphs if it has them.
  const replayOptions = () => ({
    ...options,
    breaksBefore: result.breaksBefore,
    incremental:
      contentKeys.length === 0
        ? {
            changes: null,
            heightsOnly: layoutChanges?.size === 0,
            forceFull: forceFullLayout,
          }
        : undefined,
  });
  // Publishing re-renders every page, so do not interrupt input with it.
  await waitForIdleInput(
    !LayoutService.canReuseAllParagraphs(source, replayOptions()),
  );
  if (!isCurrent()) {
    return 'superseded';
  }

  // Keep focused plain-text editors mounted until blur commits their drafts.
  const focused = document.activeElement;
  if (
    focused?.matches('.drop-cap, .text-box') &&
    pageBackgroundRef.value?.contains(focused)
  ) {
    return 'deferred';
  }

  const activeBox = selectedRichTextBoxElement.value;
  if (
    !printMode.value &&
    activeBox != null &&
    isActiveEditorForOwner(activeBox)
  ) {
    const activeRaw = toRaw(activeBox);
    const trialBox = result.copies.get(activeRaw);
    // The live component is keyed under its page and line. Defer moves
    // until blur so publishing cannot destroy the active CKEditor.
    const pageIndex = activeRaw.page - 1;
    const lineIndex =
      pages.value[pageIndex]?.allLines.findIndex((line) =>
        line.elements.some((element) => toRaw(element) === activeRaw),
      ) ?? -1;
    if (
      score.headersAndFooters.includes(activeRaw) ||
      (lineIndex >= 0 &&
        (trialBox === undefined ||
          !result.pages[pageIndex]?.allLines[lineIndex]?.elements.includes(
            trialBox,
          )))
    ) {
      return 'deferred';
    }
  }

  const lyricSelection = captureSelectedLyricSelection(true);
  const resized = result.applyHeights();
  // Replay only the settled pass on the original elements. Preserve their
  // identities and compare update flags with the last published geometry.
  const trialOwner = rawOwner == null ? undefined : result.copies.get(rawOwner);
  const previousContent =
    rawOwner == null ? [] : contentKeys.map((key) => rawOwner[key]);
  const endReplay = startSpan('settlement.replay');
  let processedPages: Page[];
  try {
    if (rawOwner !== null && trialOwner instanceof RichTextBoxElement) {
      for (const key of contentKeys) {
        rawOwner[key] = trialOwner[key];
      }
    }
    processedPages = LayoutService.processPages(source, replayOptions());
  } finally {
    if (rawOwner !== null) {
      contentKeys.forEach((key, index) => {
        rawOwner[key] = previousContent[index];
      });
    }
  }
  for (const box of resized) {
    box.updated = true;
  }
  profile('editor.publishLayout', () =>
    publishLayout(processedPages, activeBox, lyricSelection),
  );
  endReplay();
  profileRender(processedPages.length);
  return 'settled';
}

function save() {
  // Settling scores used to publish only through settlement, which keeps an
  // uncommitted lyric draft across a remount. Keep that for them; other scores
  // keep their previous synchronous behavior, which never restored drafts.
  publishAndSettleLayout(settleFootnoteReferences.value);
}

// After a lyric commit, the focused box no longer holds a draft. Its committed
// text can differ from the typed text (e.g. locked lyrics reassign syllables),
// so restoring the typed text would overwrite the model.
function saveCommittedLyrics() {
  publishAndSettleLayout(false);
}

function publishAndSettleLayout(preserveLyricDraft: boolean) {
  const endLayout = startSpan('editor.layout');
  // Always publish a layout immediately. Settlement only refines it.
  const workspace = toRaw(selectedWorkspace.value);
  const lyricSelection = captureSelectedLyricSelection(preserveLyricDraft);
  const options = {
    ...layoutOptions(),
    breaksBefore: liveLayout.carriedBreaks(workspace),
  };
  const finishVerification = layoutVerificationEnabled
    ? beginLayoutVerification(workspace, options)
    : null;
  const changes = layoutChanges;
  layoutChanges = new Set();
  const processedPages = LayoutService.processPages(workspace, {
    ...options,
    incremental: {
      changes,
      forceFull: forceFullLayout,
      report: reportLayoutReuse ? recordLayoutResult : undefined,
    },
  });
  finishVerification?.(processedPages);
  profile('editor.publishLayout', () =>
    publishLayout(processedPages, null, lyricSelection),
  );
  // Layout works out the bars that close numbered measures, so only now is it
  // known whether the selected bar is still there, whatever made the edit.
  selectedWorkspace.value.reselectMovedBar();
  profile('editor.liveLayoutSchedule', () => liveLayout.schedule());

  profile('editor.persistLayoutRecovery', () =>
    persistEditorRecovery(workspace),
  );
  endLayout();
  profileRender(processedPages.length);
}

function recordLayoutResult(result: LayoutReuseResult) {
  layoutResults.push(result);
  if (layoutResults.length > 128) {
    layoutResults.shift();
  }
}

// Time Vue's patch of the published pages and the next painted frame.
function profileRender(pageCount: number) {
  if (!layoutProfilingEnabled) {
    return;
  }
  const start = performance.now();
  nextTick(() => {
    recordAsyncSpan('editor.render', start, { pages: pageCount });
    requestAnimationFrame(() =>
      setTimeout(() => recordAsyncSpan('editor.frame', start)),
    );
  });
}

function publishLayout(
  processedPages: Page[],
  activeBox: RichTextBoxElement | null,
  lyricSelection: ReturnType<typeof captureSelectedLyricSelection>,
) {
  const visiblePages = pages.value
    .map((_, i) => i)
    .filter((i) => pages.value[i].isVisible);
  const activeRaw = activeBox === null ? null : toRaw(activeBox);

  if (
    inspectorContext.value.kind === 'martyria' &&
    inspectorContext.value.element.updated
  ) {
    toolbarMartyriaLayoutRevision.value++;
  }

  // Set page visibility for the newly processed pages
  processedPages.forEach(
    (x, index) => (x.isVisible = visiblePages.includes(index)),
  );
  if (lyricSelection?.draft !== undefined) {
    const lyricPage = processedPages[lyricSelection.element.page - 1];
    if (lyricPage !== undefined) {
      lyricPage.isVisible = true;
    }
  }

  // Only re-render elements that are visible and that have been updated by processPages
  processedPages
    .filter((x) => x.isVisible)
    .forEach((page) => {
      page.allLines.forEach((line) =>
        line.elements
          .filter((x) => x.updated && x !== activeRaw)
          .forEach((element) => {
            element.keyHelper++;
          }),
      );
    });

  // Re-render headers and footers if they changed
  score.value.headersAndFooters
    .filter((x) => x.updated && toRaw(x) !== activeRaw)
    .forEach((element) => {
      element.keyHelper++;
    });

  pages.value = processedPages;

  if (lyricSelection != null) {
    nextTick(() => {
      restoreLyricSelection(lyricSelection);
    });
  }
}

function persistEditorRecovery(workspace: Workspace) {
  // Persist a background recovery snapshot. This deliberately serializes
  // WITHOUT flushing the live rich-text editors: `save()` runs frequently --
  // often via the 250 ms-debounced `saveDebounced` (e.g. on every height change
  // while editing) -- and flushing here would force a getData() + full layout
  // round-trip each time (updateRichTextBox calls save(), so it would also
  // re-enter). The trade is intentional -- the snapshot may lag the in-editor
  // text by one flush, which is corrected on the next blur or explicit save;
  // the authoritative save (saveWorkspace ->
  // prepareWorkspaceForSerialization) always flushes first.
  if (isBrowser.value) {
    const workspaceLocalStorage = {
      id: workspace.id,
      score: JSON.stringify(SaveService.SaveScoreToJson(workspace.score)),
      filePath: workspace.filePath,
      tempFileName: workspace.tempFileName,
      hasUnsavedChanges: workspace.hasUnsavedChanges,
    } as WorkspaceLocalStorage;

    localStorage.setItem(
      `workspace-${workspace.id}`,
      JSON.stringify(workspaceLocalStorage),
    );
  } else {
    if (workspace.hasUnsavedChanges) {
      scheduleRecoverySnapshot(workspace);
    } else if (!workspace.isRecovered) {
      void discardRecoverySnapshot(workspace.id);
    }
  }
}

async function load() {
  if (isBrowser.value) {
    Object.keys(localStorage).forEach((key) => {
      if (key.startsWith('workspace-')) {
        try {
          const localStorageWorkspace: WorkspaceLocalStorage = JSON.parse(
            localStorage.getItem(key)!,
          );
          const workspace = new Workspace();
          workspace.id = localStorageWorkspace.id;
          const { score, repairedFootnoteReferences } =
            SaveService.LoadScoreFromJsonWithRepairs(
              JSON.parse(localStorageWorkspace.score),
            );
          workspace.hasUnsavedChanges =
            localStorageWorkspace.hasUnsavedChanges ||
            repairedFootnoteReferences;
          workspace.filePath = localStorageWorkspace.filePath;
          workspace.tempFileName = localStorageWorkspace.tempFileName;
          workspace.score = score;

          addWorkspace(workspace);
        } catch (error) {
          // We couldn't load this workspace for some reason. Remove it from storage.
          localStorage.removeItem(key);
          console.error(error);
        }
      }
    });

    if (workspaces.value.length > 0) {
      selectedWorkspace.value = workspaces.value[0] as Workspace;
      return;
    }
  }

  // First, try to load files passed in on the command line.
  // If there are none, then create a default workspace.
  const openWorkspaceResults = await ipcService.openWorkspaceFromArgv();

  if (openWorkspaceResults.silentPdf) {
    for (const file of openWorkspaceResults.files.filter((x) => x.success)) {
      if (!openScore(file)) {
        continue;
      }
      await onFileMenuExportAsPdf();
      removeWorkspace(selectedWorkspace.value);
    }
  }

  if (openWorkspaceResults.silentHtml) {
    for (const file of openWorkspaceResults.files.filter((x) => x.success)) {
      if (!openScore(file)) {
        continue;
      }
      await onFileMenuExportAsHtml();
      removeWorkspace(selectedWorkspace.value);
    }
  }

  if (openWorkspaceResults.silentLatex) {
    for (const file of openWorkspaceResults.files.filter((x) => x.success)) {
      const options = new LatexExporterOptions();
      options.includeModeKeys =
        openWorkspaceResults.silentLatexIncludeModeKeys ?? false;
      options.includeTextBoxes =
        openWorkspaceResults.silentLatexIncludeTextBoxes ?? false;
      if (!openScore(file)) {
        continue;
      }
      await nextTick();
      const workspace = selectedWorkspace.value;
      await ipcService.exportWorkspaceAsLatex(
        workspace,
        workspace.score.footnotes.length > 0
          ? null
          : JSON.stringify(
              latexExporter.export(
                pages.value,
                workspace.score.pageSetup,
                workspace.score.paragraphStyles,
                workspace.score,
                options,
              ),
              null,
              2,
            ),
      );
      removeWorkspace(selectedWorkspace.value);
    }
  }

  if (
    openWorkspaceResults.silentPdf ||
    openWorkspaceResults.silentLatex ||
    openWorkspaceResults.silentHtml
  ) {
    await ipcService.exitApplication();
  }

  openWorkspaceResults.files
    .filter((x) => x.success)
    .forEach((x) => openScore(x));

  if (
    !openWorkspaceResults.silentPdf &&
    !openWorkspaceResults.silentHtml &&
    !openWorkspaceResults.silentLatex
  ) {
    const recoveryResults = await ipcService.listRecoveryCandidates();
    const { autoRecoveryCandidates, pendingRecoveryCandidates } =
      classifyRecoveryCandidates(recoveryResults.candidates);

    if (autoRecoveryCandidates.length > 0) {
      for (const candidate of autoRecoveryCandidates) {
        const workspace = openRecoveryCandidate(candidate);

        if (
          workspace != null &&
          candidate.sourceMatches &&
          !workspace.hasUnsavedChanges
        ) {
          workspace.isRecovered = false;
          await discardRecoverySnapshot(workspace.id);
        }
      }
    }

    recoveryCandidates.value = pendingRecoveryCandidates;
    recoveryDialogIsOpen.value = pendingRecoveryCandidates.length > 0;
  }

  // Select the first restored workspace that lays out. One that cannot is
  // dropped, like any other workspace that fails to open. Detaching never
  // selects a replacement: the next pass, or the new score below, does.
  for (const workspace of [...workspaces.value] as Workspace[]) {
    try {
      selectWorkspaceOrRestore(workspace, () => detachWorkspace(workspace));
      return;
    } catch (error) {
      showOpenFailedToast(error);
    }
  }

  const workspace = new Workspace();
  workspace.tempFileName = getTempFilename();
  workspace.score = createDefaultScore();

  addWorkspace(workspace);
  selectedWorkspace.value = workspace;
}

/**
 * THE gate for explicit serialization -- save, save-as, print, and the
 * PDF/PNG/HTML/MusicXML/LaTeX exporters all route through here. Rich-text content
 * is live in the editor and stale in `element.content` until flushed, so any path
 * that serializes the score for persistence or export MUST call this first.
 *
 * The debounced autosave in `save()` deliberately does NOT come through here -- see
 * the comment there.
 */
function prepareWorkspaceForSerialization(workspace: Workspace) {
  flushPendingRichTextEditors(workspace);
  flushLyricsAssignment(workspace);

  for (const staff of workspace.score.staves) {
    if (!staff.lyrics.locked) {
      extractStaffLyrics(workspace, staff);
    }
  }
}

function getRecoverySnapshotArgs(workspace: Workspace): RecoverySnapshotArgs {
  return {
    workspaceId: workspace.id,
    filePath: workspace.filePath,
    tempFileName: workspace.tempFileName,
    hasUnsavedChanges: workspace.hasUnsavedChanges,
    preserveCurrentSnapshot: workspace.isRecovered,
    score: profile('editor.recoverySnapshot.serialize', () =>
      JSON.stringify(SaveService.SaveScoreToJson(workspace.score)),
    ),
    sourceMtimeMs: workspace.sourceMtimeMs,
    sourceSize: workspace.sourceSize,
  };
}

function scheduleRecoverySnapshot(workspace: Workspace) {
  if (
    isBrowser.value ||
    workspace == null ||
    editorAutomation.ownsPrivateWorkspace(workspace)
  ) {
    return;
  }

  clearRecoverySnapshotTimer(workspace.id);

  recoverySnapshotTimers.set(
    workspace.id,
    window.setTimeout(() => {
      recoverySnapshotTimers.delete(workspace.id);
      void persistRecoverySnapshot(workspace);
    }, 1500),
  );
}

function clearRecoverySnapshotTimer(workspaceId: string) {
  const existingTimer = recoverySnapshotTimers.get(workspaceId);

  if (existingTimer != null) {
    window.clearTimeout(existingTimer);
    recoverySnapshotTimers.delete(workspaceId);
  }
}

async function persistRecoverySnapshot(workspace: Workspace) {
  if (editorAutomation.ownsPrivateWorkspace(workspace)) {
    return;
  }
  if (isBrowser.value) {
    return;
  }

  const snapshot = getRecoverySnapshotArgs(workspace);

  if (!snapshot.hasUnsavedChanges && !workspace.isRecovered) {
    await ipcService.discardRecoverySnapshot(workspace.id);
    return;
  }

  const result = await ipcService.saveRecoverySnapshot(snapshot);

  if (!result.success) {
    console.error(result.errorMessage ?? 'Unable to save recovery snapshot.');
  }
}

async function discardRecoverySnapshot(workspaceId: string) {
  if (isBrowser.value) {
    return true;
  }

  clearRecoverySnapshotTimer(workspaceId);

  const result = await ipcService.discardRecoverySnapshot(workspaceId);

  if (!result.success) {
    console.error(
      result.errorMessage ?? 'Unable to discard recovery snapshot.',
    );
  }
  return result.success;
}

function saveWorkspace(workspace: Workspace) {
  return saveWorkspaceWithRevision(workspace, () =>
    ipcService.saveWorkspace(workspace),
  );
}

function saveWorkspaceAs(workspace: Workspace) {
  return saveWorkspaceWithRevision(workspace, () =>
    ipcService.saveWorkspaceAs(workspace),
  );
}

async function saveWorkspaceWithRevision<T extends DocumentSaveResult>(
  workspace: Workspace,
  persist: () => Promise<T>,
) {
  if (pendingRichTextBoxRecalculations.has(workspace)) {
    await awaitRichTextBoxRecalculation(workspace, { requireHeights: false });
  }
  return saveDocument(workspace, persist, {
    prepare: prepareWorkspaceForSerialization,
    saved: async (workspace) => {
      await discardRecoverySnapshot(workspace.id);
    },
    recover: persistRecoverySnapshot,
  });
}

const closingWorkspaceIds = new Set<string>();
async function closeWorkspace(workspace: Workspace) {
  if (closingWorkspaceIds.has(workspace.id)) {
    return false;
  }
  closingWorkspaceIds.add(workspace.id);
  try {
    return await closeWorkspaceImpl(workspace);
  } finally {
    closingWorkspaceIds.delete(workspace.id);
  }
}

async function closeWorkspaceImpl(workspace: Workspace) {
  let shouldClose = true;
  let shouldDiscardRecoverySnapshot = false;
  let savedDuringClose = false;

  flushPendingRichTextEditors(workspace);

  if (workspace.hasUnsavedChanges) {
    prepareWorkspaceForSerialization(workspace);
    await persistRecoverySnapshot(workspace);
  }

  if (workspace.hasUnsavedChanges) {
    const fileName =
      workspace.filePath != null
        ? getFileNameFromPath(workspace.filePath)
        : workspace.tempFileName;

    let dialogResult: ShowMessageBoxReplyArgs;

    if (ipcService.isShowMessageBoxSupported()) {
      dialogResult = await ipcService.showMessageBox({
        title: import.meta.env.VITE_TITLE,
        message: `Do you want to save the changes you made to ${fileName}?`,
        detail: "Your changes will be lost if you don't save them.",
        type: 'warning',
        buttons: ['Save', "Don't Save", 'Cancel'],
      });
    } else {
      dialogResult = {
        response: confirm(
          `${fileName} has unsaved changes. Are you sure you want to close it?`,
        )
          ? 1
          : 2,
        checkboxChecked: false,
      };
    }

    if (dialogResult.response === 0) {
      // User chose "Save"
      try {
        const saveResult =
          workspace.filePath != null
            ? await saveWorkspace(workspace)
            : await saveWorkspaceAs(workspace);

        // A completed write must not close over edits made while saving.
        shouldClose = saveResult.success && saveResult.savedContentUnchanged;
        savedDuringClose = shouldClose;

        if (!saveResult.success && !saveResult.canceled) {
          showReplyErrorToast(
            t(($) => $.toast.editor.saveFailed, { ns: 'toast' }),
            saveResult,
            t(($) => $.toast.editor.saveFailedDescription, { ns: 'toast' }),
          );
        }
      } catch (error) {
        console.error(error);
        shouldClose = false;
        showErrorToast(
          t(($) => $.toast.editor.saveFailed, { ns: 'toast' }),
          error,
          {
            fallback: t(($) => $.toast.editor.saveFailedDescription, {
              ns: 'toast',
            }),
          },
        );
      }
    } else if (dialogResult.response === 1) {
      // User chose "Don't Save", so discard any recovery snapshot.
      shouldDiscardRecoverySnapshot = true;
    } else if (dialogResult.response === 2) {
      // User chose "Cancel", so don't close the workspace.
      shouldClose = false;
    }
  }

  if (shouldClose) {
    // Successful saves already cleaned up recovery and checked for newer edits.
    if (
      !savedDuringClose &&
      (shouldDiscardRecoverySnapshot || !workspace.isRecovered)
    ) {
      await discardRecoverySnapshot(workspace.id);
    }

    // If using the browser, remove the item from local storage
    if (isBrowser.value) {
      localStorage.removeItem(`workspace-${workspace.id}`);
    }

    // If the last tab has closed, then exit
    if (workspaces.value.length == 1) {
      await ipcService.exitApplication();
    }

    removeWorkspace(workspace);
  }

  return shouldClose;
}

async function onCloseWorkspaces(args: CloseWorkspacesArgs) {
  const workspacesToClose: Workspace[] = workspaces.value.filter(
    (workspace) => {
      const index: number = tabs.value.findIndex((x) => x.key === workspace.id);

      const pivot: number = args.workspaceId
        ? tabs.value.findIndex((x) => x.key === args.workspaceId)
        : tabs.value.findIndex((x) => x.key === selectedWorkspace.value.id);

      switch (args.disposition) {
        case CloseWorkspacesDisposition.SELF:
          return index === pivot;
        case CloseWorkspacesDisposition.OTHERS:
          return index !== pivot;
        case CloseWorkspacesDisposition.LEFT:
          return index < pivot;
        case CloseWorkspacesDisposition.RIGHT:
          return index > pivot;
        default:
          throw new Error(`Error: Unknown disposition ${args.disposition}.`);
      }
    },
  ) as Workspace[];

  for (const workspaceToClose of workspacesToClose) {
    if (!(await closeWorkspace(workspaceToClose))) {
      // The user vetoed the operation.
      break;
    }
  }
}

async function onCloseApplication() {
  flushPendingRichTextEditors(selectedWorkspace.value);

  // Give the user a chance to save their changes before exiting
  const unsavedWorkspaces = workspaces.value.filter(
    (x) => x.hasUnsavedChanges,
  ) as Workspace[];

  for (const workspace of unsavedWorkspaces) {
    if (!(await closeWorkspace(workspace))) {
      await ipcService.cancelExit();
      return false;
    }
  }

  for (const workspace of [...workspaces.value]) {
    if (!workspace.isRecovered) {
      await discardRecoverySnapshot(workspace.id);
    }
  }

  saveEditorEnvironment();
  await ipcService.exitApplication();
}

function setKlasma(element: NoteElement) {
  if (onlyTakesBottomKlasma(element.quantitativeNeume)) {
    if (element.timeNeume === TimeNeume.Klasma_Bottom) {
      updateNoteAndSave(element, { timeNeume: null });
    } else {
      updateNoteAndSave(element, {
        timeNeume: TimeNeume.Klasma_Bottom,
      });
    }
    return;
  } else if (onlyTakesTopKlasma(element.quantitativeNeume)) {
    if (element.timeNeume === TimeNeume.Klasma_Top) {
      updateNoteAndSave(element, { timeNeume: null });
    } else {
      updateNoteAndSave(element, {
        timeNeume: TimeNeume.Klasma_Top,
      });
    }
    return;
  } else if (element.timeNeume == null) {
    updateNoteAndSave(element, {
      timeNeume: TimeNeume.Klasma_Top,
    });
  } else if (element.timeNeume === TimeNeume.Klasma_Top) {
    updateNoteAndSave(element, {
      timeNeume: TimeNeume.Klasma_Bottom,
    });
  } else if (element.timeNeume === TimeNeume.Klasma_Bottom) {
    updateNoteAndSave(element, { timeNeume: null });
  }
}

function setGorgon(element: NoteElement, neumes: GorgonNeume | GorgonNeume[]) {
  let equivalent = false;

  // Force neumes to be an array if it's not
  neumes = Array.isArray(neumes) ? neumes : [neumes];

  for (const neume of neumes) {
    if (
      neume === GorgonNeume.Gorgon_Bottom &&
      onlyTakesTopGorgon(element.quantitativeNeume)
    ) {
      continue;
    }

    // If previous neume was matched, set to the next neume in the cycle
    if (equivalent) {
      updateNoteAndSave(element, { gorgonNeume: neume });
      return;
    }

    equivalent = element.gorgonNeume === neume;
  }

  // We've cycled through all the neumes.
  // If we got to the end of the cycle, remove all
  // gorgon neumes. Otherwise set gorgon to the first neume
  // in the cycle.
  if (equivalent) {
    updateNoteAndSave(element, { gorgonNeume: null });
  } else {
    updateNoteAndSave(element, { gorgonNeume: neumes[0] });
  }
}

function setSecondaryGorgon(element: NoteElement, neume: GorgonNeume) {
  if (element.secondaryGorgonNeume === neume) {
    updateNoteAndSave(element, { secondaryGorgonNeume: null });
  } else {
    updateNoteAndSave(element, { secondaryGorgonNeume: neume });
  }
}

function getNextFthora(
  current: Fthora | null,
  variations: Fthora[],
): Fthora | null {
  const currentIndex = current == null ? -1 : variations.indexOf(current);

  return currentIndex === -1
    ? variations[0]
    : (variations[currentIndex + 1] ?? null);
}

function setFthoraNote(element: NoteElement, neumes: Fthora[]) {
  updateNoteFthora(element, getNextFthora(element.fthora, neumes));
}

function setSecondaryFthora(element: NoteElement, neume: Fthora) {
  if (element.secondaryFthora === neume) {
    updateNoteFthoraSecondary(element, null);
  } else {
    updateNoteFthoraSecondary(element, neume);
  }
}

function setTertiaryFthora(element: NoteElement, neume: Fthora) {
  if (element.tertiaryFthora === neume) {
    updateNoteFthoraTertiary(element, null);
  } else {
    updateNoteFthoraTertiary(element, neume);
  }
}

function setFthoraMartyria(element: MartyriaElement, neumes: Fthora[]) {
  if (
    toolbarInnerNeume.value === NeumeSelection.Secondary &&
    element.alignRight &&
    element.quantitativeNeume != null
  ) {
    updateMartyriaQuantitativeNeumeFthora(
      element,
      getNextFthora(element.quantitativeNeumeFthora, neumes),
    );
    return;
  }

  const neume = neumes[0];

  if (element.fthora === neume) {
    updateMartyriaFthora(element, null);
  } else {
    updateMartyriaFthora(element, neume);
  }
}

function setMartyriaTempoLeft(element: MartyriaElement, neume: TempoSign) {
  if (element.tempoLeft === neume) {
    updateMartyriaTempoLeft(element, null);
  } else {
    updateMartyriaTempoLeft(element, neume);
  }
}

function setMartyriaTempo(element: MartyriaElement, neume: TempoSign) {
  if (element.tempo === neume) {
    updateMartyriaTempo(element, null);
  } else {
    updateMartyriaTempo(element, neume);
  }
}

function setMartyriaTempoRight(element: MartyriaElement, neume: TempoSign) {
  if (element.tempoRight === neume) {
    updateMartyriaTempoRight(element, null);
  } else {
    updateMartyriaTempoRight(element, neume);
  }
}

function setModeKeyTempo(element: ModeKeyElement, neume: TempoSign) {
  if (element.tempo === neume) {
    updateModeKeyTempo(element, null);
  } else {
    updateModeKeyTempo(element, neume);
  }
}

function setMartyriaQuantitativeNeume(
  element: MartyriaElement,
  neume: QuantitativeNeume,
) {
  if (element.quantitativeNeume === neume) {
    toolbarInnerNeume.value = NeumeSelection.Primary;
    updateMartyria(element, {
      quantitativeNeume: null,
      quantitativeNeumeFthora: null,
      quantitativeNeumeChromaticFthoraNote: null,
      quantitativeNeumeFthoraCarry: null,
    });
  } else {
    updateMartyria(element, { quantitativeNeume: neume });
  }
}

function setAccidental(element: NoteElement, neume: Accidental) {
  if (element.accidental != null && element.accidental === neume) {
    updateNoteAndSave(element, { accidental: null });
  } else {
    updateNoteAndSave(element, { accidental: neume });
  }
}

function setSecondaryAccidental(element: NoteElement, neume: Accidental) {
  if (
    element.secondaryAccidental != null &&
    element.secondaryAccidental === neume
  ) {
    updateNoteAndSave(element, { secondaryAccidental: null });
  } else {
    updateNoteAndSave(element, { secondaryAccidental: neume });
  }
}

function setTertiaryAccidental(element: NoteElement, neume: Accidental) {
  if (
    element.tertiaryAccidental != null &&
    element.tertiaryAccidental === neume
  ) {
    updateNoteAndSave(element, { tertiaryAccidental: null });
  } else {
    updateNoteAndSave(element, { tertiaryAccidental: neume });
  }
}

function setTimeNeume(element: NoteElement, neume: TimeNeume) {
  if (element.timeNeume === neume) {
    updateNoteAndSave(element, { timeNeume: null });
  } else {
    updateNoteAndSave(element, { timeNeume: neume });
  }
}

// Where numbers start measures, a number makes one (see toggleTypedNumber).
// Otherwise it goes on the neume, and choosing it again removes it. Where beat
// numbers are counted, any number draws the count, so any removes it.
function setMeasureNumber(element: NoteElement, neume: MeasureNumber) {
  if (numbersStartMeasures(score.value.pageSetup)) {
    const alternateLine = selectedWorkspace.value.selectedAlternateLineElement;
    const list =
      alternateLine != null && alternateLine.elements.length > 0
        ? alternateLine
        : activeStaff.value;
    applyMeasureEdit(
      toggleTypedNumber(
        toRaw(list),
        getLastBarAnalysis(toRaw(list.elements)),
        toRaw(element),
        neume,
      ),
    );
    return;
  }
  const isChosen = beatNumbersAreCounted(score.value.pageSetup)
    ? element.measureNumber != null
    : element.measureNumber === neume;
  updateNoteAndSave(element, { measureNumber: isChosen ? null : neume });
}

// Each bar action is one undo step.
function applyBarEdit(changes: readonly BarChange[]) {
  applyMeasureEdit({ bars: [...changes], numbers: [] });
}

function applyMeasureEdit(edit: NumberedMeasureEdit) {
  if (edit.bars.length === 0 && edit.numbers.length === 0) {
    return;
  }
  commandService.value.executeAsBatch(createNumberedMeasureCommands(edit));
  save();
}

// The measures of the active staff from the last layout, where numbers start
// measures; null in other styles.
function getNumberedMeasures() {
  return numbersStartMeasures(score.value.pageSetup)
    ? getLastBarAnalysis(toRaw(activeElements.value))
    : null;
}

// Bar (Ctrl/Cmd+B) and Subdivision (Ctrl/Cmd+Shift+B), after the selected
// element. The element stays selected, so it can still be edited and pressing
// again moves or removes the bar (see cycleBar). With a range selected, Bar
// makes the range a measure.
//
// Where the user marks measures, or numbers start them, Bar always acts on
// measures: it makes the selected neumes one, or removes the one they are.
// Subdivision divides them.
function toggleBar(role: BarRole) {
  if (
    !canInsertBar.value ||
    selectedWorkspace.value.selectedAlternateLineElement != null
  ) {
    return;
  }

  if (measuresAreMarked(score.value.pageSetup.barStylePreset)) {
    toggleMarkedBar(role);
    return;
  }
  if (numbersStartMeasures(score.value.pageSetup)) {
    toggleNumberedBar(role);
    return;
  }

  const { barHeight } = score.value.pageSetup;
  if (selectionRange.value != null) {
    if (role === BarRole.MeasureEdge) {
      const { start, end } = selectionRange.value;
      applyBarEdit(
        groupAsMeasure(
          activeStaff.value,
          Math.min(start, end),
          Math.max(start, end),
          barHeight,
        ),
      );
    }
    return;
  }

  if (selectedBar.value != null) {
    // Subdivision switches the selected bar's role; Bar turns a subdivision
    // into a bar.
    if (
      role === BarRole.Subdivision ||
      selectedBar.value.role !== BarRole.MeasureEdge
    ) {
      applyBarEdit(
        switchBarRole(activeStaff.value, {
          index: indexOfSelectedBar(),
          position: 'after',
        }),
      );
    }
    return;
  }

  const element = selectedElement.value;
  if (element != null) {
    applyBarEdit(cycleBar(activeStaff.value, element, role, barHeight));
  }
}

// The measures come from the last layout of the active staff.
function toggleNumberedBar(role: BarRole) {
  const list = toRaw(activeStaff.value);
  const element = selectedBarOwner.value == null ? selectedElement.value : null;
  if (role === BarRole.Subdivision) {
    if (selectionRange.value == null && element != null) {
      applyBarEdit(
        cycleNumberedSubdivision(list, toRaw(element), score.value.pageSetup),
      );
    }
    return;
  }
  const analysis = getLastBarAnalysis(toRaw(list.elements));
  if (analysis == null) {
    return;
  }
  if (selectionRange.value != null) {
    const { start, end } = selectionRange.value;
    applyMeasureEdit(
      toggleNumberedMeasure(
        list,
        analysis,
        Math.min(start, end),
        Math.max(start, end),
      ),
    );
  } else if (element != null) {
    const index = list.elements.indexOf(toRaw(element));
    applyMeasureEdit(toggleNumberedMeasure(list, analysis, index, index));
  }
}

function toggleMarkedBar(role: BarRole) {
  const element = selectedBarOwner.value == null ? selectedElement.value : null;
  if (role === BarRole.Subdivision) {
    if (selectionRange.value == null && element != null) {
      applyBarEdit(cycleMarkedSubdivision(activeStaff.value, element));
    }
    return;
  }
  if (selectionRange.value != null) {
    const { start, end } = selectionRange.value;
    applyBarEdit(
      toggleMarkedMeasure(
        activeStaff.value,
        Math.min(start, end),
        Math.max(start, end),
      ),
    );
  } else if (element != null) {
    const index = activeElements.value.indexOf(element);
    applyBarEdit(toggleMarkedMeasure(activeStaff.value, index, index));
  }
}

// Bar Before (Ctrl/Cmd+Alt+B) and Subdivision Before (Ctrl/Cmd+Alt+Shift+B).
// The element stays selected, so pressing again removes the bar. Where Bar
// acts on measures, there are no single bars to put before an element.
function toggleBarBeforeSelection(role: BarRole) {
  const element = selectedElement.value;
  if (
    canInsertBar.value &&
    element != null &&
    selectedWorkspace.value.selectedAlternateLineElement == null
  ) {
    if (measuresAreMarked(score.value.pageSetup.barStylePreset)) {
      if (role === BarRole.Subdivision) {
        applyBarEdit(toggleMarkedSubdivisionBefore(activeStaff.value, element));
      }
      return;
    }
    if (numbersStartMeasures(score.value.pageSetup)) {
      if (role === BarRole.Subdivision) {
        applyBarEdit(
          toggleNumberedSubdivisionBefore(
            toRaw(activeStaff.value),
            toRaw(element),
            score.value.pageSetup,
          ),
        );
      }
      return;
    }
    applyBarEdit(
      toggleBarBefore(
        activeStaff.value,
        element,
        role,
        score.value.pageSetup.barHeight,
      ),
    );
  }
}

// The bar types of the toolbar and the W shortcuts. Only Bars Only lets the
// user choose them; in the other styles the style decides. The element stays
// selected, so pressing again moves the bar (see cycleBarType).
function setBarType(glyph: MeasureBar) {
  const { barStylePreset, barHeight } = score.value.pageSetup;
  if (
    !barTypesAreChosen(barStylePreset) ||
    selectedWorkspace.value.selectedAlternateLineElement != null
  ) {
    return;
  }

  const type = { glyph, barHeight };
  if (selectedBarOwner.value != null) {
    applyBarEdit(
      changeBarType(
        activeStaff.value,
        { index: indexOfSelectedBar(), position: 'after' },
        type,
      ),
    );
    return;
  }

  const element = selectedElement.value;
  if (element != null) {
    applyBarEdit(cycleBarType(activeStaff.value, element, type));
  }
}

function getBarDeletion(position: BeatBoundary): NumberedMeasureEdit {
  if (numbersStartMeasures(score.value.pageSetup)) {
    return deleteNumberedBar(
      toRaw(activeStaff.value),
      position,
      score.value.pageSetup,
    );
  }
  return {
    bars: measuresAreMarked(score.value.pageSetup.barStylePreset)
      ? deleteMarkedBar(activeStaff.value, position)
      : [toBarChange(activeStaff.value, position, null)],
    numbers: [],
  };
}

// Removes the selected bar and selects the neume before it, or goes to the
// start of the staff.
function deleteSelectedBar() {
  const owner = selectedBarOwner.value!;
  const changes = getBarDeletion({
    index: indexOfSelectedBar(),
    position: 'after',
  });
  if (owner instanceof Staff) {
    goToStartOfStaff();
  } else {
    selectedElement.value = owner;
  }
  applyMeasureEdit(changes);
}

// Ctrl/Cmd+Left/Right: select the previous or next bar, a measure at a time.
function jumpToBar(forward: boolean) {
  const elements = activeElements.value;
  const step = forward ? 1 : -1;
  // The first bar to try: the one after element `index`, or the start bar at
  // -1.
  let index: number;
  if (selectedBarOwner.value != null) {
    index = indexOfSelectedBar() + step;
  } else {
    let from: number;
    if (selectedElement.value != null) {
      from = selectedElementIndex.value;
    } else if (selectionRange.value != null) {
      // From the range's edge in the direction of travel; a range selected
      // backward has its end before its start.
      const { start, end } = selectionRange.value;
      from = forward ? Math.max(start, end) : Math.min(start, end);
    } else {
      from = selectedWorkspace.value.insertAtStart ? -1 : elements.length;
    }
    index = forward ? from : from - 1;
  }

  // Raw, because a long score can have no bar for many elements.
  const raw = toRaw(elements);
  while (
    index >= -1 &&
    index < elements.length &&
    getOwnedBar(index < 0 ? activeStaff.value : raw[index]) == null
  ) {
    index += step;
  }
  if (index >= -1 && index < elements.length) {
    blurSelectedTextElement(selectedElementIndex.value);
    selectBar(index < 0 ? activeStaff.value : elements[index]);
  }
}

function setIson(element: NoteElement, neume: Ison) {
  if (neume === element.ison) {
    updateNoteAndSave(element, { ison: null });
  } else {
    updateNoteAndSave(element, { ison: neume });
  }
}

function setVocalExpression(element: NoteElement, neume: VocalExpressionNeume) {
  if (
    element.vocalExpressionNeume != null &&
    areVocalExpressionsEquivalent(neume, element.vocalExpressionNeume)
  ) {
    updateNoteExpression(element, null);
  } else {
    updateNoteExpression(element, neume);
  }
}

function setTie(element: NoteElement, neumes: Tie[]) {
  let equivalent = false;

  for (const neume of neumes) {
    // If previous neume was matched, set to the next neume in the cycle
    if (equivalent) {
      updateNoteAndSave(element, { tie: neume });
      return;
    }

    equivalent = element.tie === neume;
  }

  // We've cycled through all the neumes.
  // If we got to the end of the cycle, remove all
  // fthora neumes. Otherwise set fthora to the first neume
  // in the cycle.
  if (equivalent) {
    updateNoteAndSave(element, { tie: null });
  } else {
    updateNoteAndSave(element, { tie: neumes[0] });
  }
}

function addScoreElement(
  element: ScoreElement,
  insertAtIndex?: number,
  collection?: ScoreElement[],
) {
  commandService.value.execute(
    scoreElementCommandFactory.create('add-to-collection', {
      elements: [element],
      collection: collection ?? activeElements.value,
      insertAtIndex,
    }),
  );

  refreshStaffLyrics();
}

function replaceScoreElement(element: ScoreElement, replaceAtIndex: number) {
  const previousElement = activeElements.value[replaceAtIndex];
  const commands: Command[] = [];
  if (
    previousElement instanceof FootnoteAnchorElement &&
    element instanceof FootnoteAnchorElement
  ) {
    transferFootnoteReference(previousElement, element);
  } else {
    commands.push(...footnoteRemovalCommands(score.value, [previousElement]));
  }
  commands.push(
    ...createBarChangeCommands(
      getBarChangesForReplacement(activeStaff.value, previousElement, element),
    ),
    scoreElementCommandFactory.create('replace-element-in-collection', {
      element,
      collection: activeElements.value,
      replaceAtIndex,
    }),
  );
  commandService.value.executeAsBatch(commands);
  if (selectedElement.value === previousElement) {
    selectedElement.value = element;
  }
  refreshStaffLyrics();
}

// A cut keeps typed measure numbers on the cut neumes, so that pasting them
// back does not leave a second copy on the next neume.
function removalCommands(
  removed: ScoreElement[],
  list: Staff | AlternateLineElement = activeStaff.value,
  { moveMeasureNumbers = true } = {},
): Command[] {
  // Deleting neumes never moves bars; a typed measure number moves to the
  // next neume (Simonos Petras).
  // This reads the whole list, which is slow through proxies.
  const changes = getRemovalChanges(
    toRaw(list),
    removed.map((element) => toRaw(element)),
    score.value.pageSetup,
  );
  const numbers = moveMeasureNumbers ? changes.numbers : [];
  return [
    ...createBarChangeCommands(changes.bars),
    ...numbers.map(({ note, values }) =>
      noteElementCommandFactory.create('update-properties', {
        target: reactive(note) as NoteElement,
        newValues: values,
      }),
    ),
    ...footnoteRemovalCommands(score.value, removed),
    ...removed.map((element) =>
      scoreElementCommandFactory.create('remove-from-collection', {
        element,
        collection: list.elements,
      }),
    ),
  ];
}

function removeScoreElement(
  element: ScoreElement,
  list?: Staff | AlternateLineElement,
) {
  commandService.value.executeAsBatch(removalCommands([element], list));
  refreshStaffLyrics();
}

function updatePageVisibility(page: Page, isVisible: boolean) {
  page.isVisible = isVisible;
}

function updateNoteAndSave(
  element: NoteElement,
  newValues: Partial<NoteElement>,
) {
  if (updateNote(element, newValues)) {
    save();
  }
}

function updateNote(element: NoteElement, newValues: Partial<NoteElement>) {
  const workspace = selectedWorkspace.value;
  const revision = workspace.contentRevision;
  const barChanges =
    newValues.quantitativeNeume === undefined
      ? []
      : getBarChangesForNeumeChange(
          // The note's own list: the inspector can edit a note outside the
          // active staff, and alternate-line notes are in no staff.
          staffForElement(element) ??
            selectedWorkspace.value.selectedAlternateLineElement ??
            activeStaff.value,
          element,
          newValues.quantitativeNeume,
        );
  commandService.value.executeAsBatch([
    ...createBarChangeCommands(barChanges),
    noteElementCommandFactory.create('update-properties', {
      target: element,
      newValues: newValues,
    }),
  ]);

  // History records no edit when the submitted values leave the note unchanged.
  // Return false so updateNoteAndSave() skips a full layout.
  if (workspace.contentRevision === revision) {
    return false;
  }

  // Force the element to update so that the neume toolbar updates
  element.keyHelper++;

  // If we change certain fields, we need to refresh the staff lyrics
  if (
    newValues.quantitativeNeume !== undefined ||
    newValues.tie !== undefined ||
    newValues.acceptsLyrics !== undefined
  ) {
    refreshStaffLyrics();
  }
  return true;
}

function updateNoteFthora(element: NoteElement, fthora: Fthora | null) {
  updateNote(element, getFthoraChange('fthora', fthora));
  save();
}

function updateNoteFthoraSecondary(
  element: NoteElement,
  secondaryFthora: Fthora | null,
) {
  updateNote(element, getFthoraChange('secondaryFthora', secondaryFthora));
  save();
}

function updateNoteFthoraTertiary(
  element: NoteElement,
  tertiaryFthora: Fthora | null,
) {
  updateNote(element, getFthoraChange('tertiaryFthora', tertiaryFthora));
  save();
}

function updateNoteExpression(
  element: NoteElement,
  vocalExpressionNeume: VocalExpressionNeume | null,
) {
  // Replace the psifiston with a slanted psifiston if the previous neume
  // contains a long heteron
  if (vocalExpressionNeume === VocalExpressionNeume.Psifiston) {
    const index = getElementIndex(element);

    if (index > 0) {
      const previousElement = activeElements.value[index - 1];

      if (previousElement.elementType === ElementType.Note) {
        const previousNote = previousElement as NoteElement;

        if (
          previousNote.vocalExpressionNeume ===
          VocalExpressionNeume.HeteronConnectingLong
        ) {
          vocalExpressionNeume = VocalExpressionNeume.PsifistonSlanted;
        }
      }
    }
  }

  updateNote(element, { vocalExpressionNeume });
  save();
}

function assignAcceptsLyricsFromCurrentLyrics() {
  const commands: Command[] = [];

  lyricService.assignAcceptsLyricsFromCurrentLyrics(
    activeElements.value,
    score.value.pageSetup.disableGreekMelismata,
    (note, acceptsLyrics) => {
      commands.push(
        noteElementCommandFactory.create('update-properties', {
          target: note,
          newValues: {
            acceptsLyrics,
          },
        }),
      );
    },
  );

  if (commands.length > 0) {
    commandService.value.executeAsBatch(commands);
    refreshStaffLyrics();
    save();
  }
}

function updateLyrics(
  element: NoteElement,
  lyrics: string,
  clearMelisma: boolean = false,
) {
  const staff = staffForElement(element);
  if (staff === undefined) {
    return;
  }
  const newValues = lyricService.getLyricUpdateValues(
    element,
    lyrics,
    staff.elements,
    rtl.value,
    (note, lyrics) => getLyricsComponentForElement(note)?.setContent(lyrics),
    clearMelisma,
  );

  if (newValues != null) {
    commandService.value.execute(
      noteElementCommandFactory.create('update-properties', {
        target: element,
        newValues,
      }),
    );
    if (staff.lyrics.locked) {
      assignLyrics(selectedWorkspace.value, staff);
    } else {
      extractStaffLyrics(selectedWorkspace.value, staff);
    }
    saveCommittedLyrics();
  }
}

function initializeStaffLyricsPane() {
  flushLyricsAssignment(selectedWorkspace.value);

  // Locked text can include syllables that do not yet fit on the staff.
  // Display it as saved without reassigning lyrics just to open the pane.
  if (!lyricsLocked.value) {
    extractStaffLyrics(selectedWorkspace.value);
  }
}

function refreshStaffLyrics() {
  flushLyricsAssignment(selectedWorkspace.value);

  if (lyricsLocked.value) {
    assignLyrics();
  } else if (isLyricsManagerOpen.value) {
    extractStaffLyrics(selectedWorkspace.value);
  }
}

function refreshLyricsAfterHistoryReplay() {
  const workspace = selectedWorkspace.value;

  // History can edit any staff regardless of the current selection.
  for (const staff of workspace.score.staves) {
    if (staff.lyrics.locked) {
      assignLyrics(workspace, staff, false);
    }
  }

  if (!lyricsLocked.value && isLyricsManagerOpen.value) {
    extractStaffLyrics(workspace);
  }
}

function updateAnnotation(
  element: AnnotationElement,
  newValues: Partial<AnnotationElement>,
) {
  const annotationContext = getAnnotationContext(element);

  // Unmounting after removal can flush an editor update. It must not create
  // a command for a detached element or replace the history's redo entries.
  if (annotationContext == null) {
    return;
  }

  if (
    newValues.text != null &&
    !hasMeaningfulRichTextHtmlContent(newValues.text)
  ) {
    removeAnnotation(annotationContext.parent, element);

    return;
  }

  if (newValues.text == null && annotationContext.component != null) {
    const currentText = annotationContext.component.getCurrentText();

    if (!hasMeaningfulRichTextHtmlContent(currentText)) {
      removeAnnotation(annotationContext.parent, element);
      return;
    }

    if (element.text !== currentText) {
      newValues = {
        ...newValues,
        text: currentText,
      };
    }
  }

  commandService.value.execute(
    annotationCommandFactory.create('update-properties', {
      target: element,
      newValues: newValues,
    }),
  );

  save();
}

function removeAnnotation(
  note: NoteElement,
  annotation: AnnotationElement,
  noHistory: boolean = false,
) {
  commandService.value.execute(
    annotationCommandFactory.create('remove-from-collection', {
      element: annotation,
      collection: note.annotations,
    }),
    noHistory,
  );

  selectedWorkspace.value.selectedAnnotationElement = null;

  save();
}

function updateAlternateLine(
  element: AlternateLineElement,
  newValues: Partial<AlternateLineElement>,
) {
  commandService.value.execute(
    alternateLineCommandFactory.create('update-properties', {
      target: element,
      newValues: newValues,
    }),
  );

  save();
}

function removeAlternateLine(
  note: NoteElement,
  annotation: AlternateLineElement,
  noHistory: boolean = false,
) {
  commandService.value.execute(
    alternateLineCommandFactory.create('remove-from-collection', {
      element: annotation,
      collection: note.alternateLines,
    }),
    noHistory,
  );

  selectedWorkspace.value.selectedAlternateLineElement = null;

  save();
}

function updateRichTextBox(
  element: RichTextBoxElement,
  newValues: Partial<RichTextBoxElement>,
) {
  // Removed boxes can emit a final content update while their editors unmount.
  if (
    !allElements.value.includes(element) &&
    !score.value.headersAndFooters.includes(element)
  ) {
    return;
  }

  newValues = {
    ...getPendingRichTextBoxUpdates(element),
    ...newValues,
  };

  if (settleFootnoteReferences.value) {
    delete newValues.height;
    if (Object.keys(newValues).length === 0) {
      return;
    }
  }

  // Measured height is a cache, not a content edit or undo step.
  if (Object.keys(newValues).length === 1 && newValues.height !== undefined) {
    element.height = newValues.height;
    recordMeasuredHeightChange(element);
    save();
    return;
  }

  commitRichTextFootnotes(element, newValues);

  const modeChangeProp: keyof RichTextBoxElement = 'modeChange';
  const richTextContentProps = new Set<keyof RichTextBoxElement>(
    RICH_TEXT_BOX_CONTENT_KEYS,
  );

  if (
    modeChangeProp in newValues ||
    Object.keys(newValues).some((key) =>
      richTextContentProps.has(key as keyof RichTextBoxElement),
    )
  ) {
    refreshStaffLyrics();
  }

  save();
}

function getPendingRichTextBoxUpdates(element: RichTextBoxElement) {
  const updates: Partial<RichTextBoxElement> = {};

  for (const component of getRichTextBoxComponentRefs(element)) {
    Object.assign(updates, component.getPendingUpdates() ?? {});
  }

  return updates;
}

/**
 * Low-level flush primitive: sync the live editors' content into the model for
 * the selected workspace. Prefer the gates that wrap it --
 * `prepareWorkspaceForSerialization` (serialize/export) and
 * `flushAndCloneForClipboard` (copy/cut). Only the selected workspace has live
 * editors; a non-selected one was already flushed when it was switched away.
 */
function flushPendingRichTextEditors(workspace: Workspace) {
  if (workspace !== selectedWorkspace.value) {
    return;
  }

  flushPendingRichTextBoxEditor();
  flushPendingAnnotationEditor();
}

function flushPendingRichTextBoxEditor() {
  const element = selectedRichTextBoxElement.value;

  if (element == null) {
    return;
  }

  const updates = getPendingRichTextBoxUpdates(element);

  if (Object.keys(updates).length > 0) {
    updateRichTextBox(element, updates);
  }
}

function flushPendingAnnotationEditor() {
  const annotation = selectedWorkspace.value.selectedAnnotationElement;

  if (annotation == null) {
    return;
  }

  const component = getAnnotationComponentRef(annotation);

  if (component == null) {
    return;
  }

  const updates = component.getPendingUpdates();
  const currentText = updates.text ?? component.getCurrentText();

  if (!hasMeaningfulRichTextHtmlContent(currentText)) {
    updateAnnotation(annotation, { text: currentText });
    return;
  }

  if (Object.keys(updates).length > 0) {
    updateAnnotation(annotation, updates);
  }
}

function recordMeasuredHeightChange(element: ScoreElement) {
  layoutChanges?.add(toRaw(element));
  if (layoutProfilingEnabled) {
    performance.mark('editor.textBoxHeightWrite', { detail: element.id });
  }
}

function updateRichTextBoxHeight(element: RichTextBoxElement, height: number) {
  if (settleFootnoteReferences.value) {
    return;
  }
  // The height could be updated by many rich text box elements at once
  // (e.g. if PageSetup changes) so we debounce the save.
  element.height = height;
  recordMeasuredHeightChange(element);
  saveDebounced();
}

function updateTextBox(
  element: TextBoxElement,
  newValues: Partial<TextBoxElement>,
) {
  // Measured height is a cache, not a content edit or undo step.
  if (Object.keys(newValues).length === 1 && newValues.height !== undefined) {
    if (settleFootnoteReferences.value) {
      return;
    }
    element.height = newValues.height;
    recordMeasuredHeightChange(element);
    save();
    return;
  }

  commandService.value.execute(
    textBoxCommandFactory.create('update-properties', {
      target: element,
      newValues: newValues,
    }),
  );

  save();
}

function resumeLayoutAfterTextBlur() {
  if (liveLayout.waitingForBlur) {
    liveLayout.schedule();
  }
}

function updateTextBoxHeight(element: TextBoxElement, height: number) {
  if (settleFootnoteReferences.value) {
    return;
  }
  // The height could be updated by many text box elements at once
  // (e.g. if PageSetup changes) so we debounce the save.
  element.height = height;
  recordMeasuredHeightChange(element);
  textBoxCalculationCount.value++;
  saveDebounced();
}

function updateModeKey(
  element: ModeKeyElement,
  newValues: Partial<ModeKeyElement>,
) {
  commandService.value.execute(
    modeKeyCommandFactory.create('update-properties', {
      target: element,
      newValues: newValues,
    }),
  );

  save();
}

function updateModeKeyTempo(element: ModeKeyElement, tempo: TempoSign | null) {
  let bpm = element.bpm;

  if (tempo != null) {
    bpm =
      editorPreferences.value.getDefaultTempo(tempo) ??
      TempoElement.getDefaultBpm(tempo);
  }

  updateModeKey(element, { tempo, bpm });
}

function updateModeKeyFromTemplate(
  element: ModeKeyElement,
  template: ModeKeyElement,
) {
  updateModeKey(element, getModeKeyTemplateUpdates(template));
}

function getModeKeyTemplateUpdates(
  template: ModeKeyElement,
): Partial<ModeKeyElement> {
  return Object.fromEntries(
    modeKeyTemplateFields.map((key) => [key, template[key]]),
  );
}

function applyModeKeyDialogTemplate(template: ModeKeyElement) {
  const target = modeKeyDialogTarget.value;

  if (target == null) {
    return;
  }

  if (target.kind === 'standalone') {
    updateModeKeyFromTemplate(target.element, template);
    return;
  }

  Object.assign(target.element, getModeKeyTemplateUpdates(template));
  target.editor.execute(
    target.kind === 'rich-text-insert'
      ? INSERT_MODE_KEY_COMMAND
      : UPDATE_MODE_KEY_ATTRIBUTES_COMMAND,
    target.kind === 'rich-text-insert'
      ? { element: target.element }
      : target.element,
  );
}

function updateMartyria(
  element: MartyriaElement,
  newValues: Partial<MartyriaElement>,
) {
  const values =
    newValues.alignRight === undefined
      ? newValues
      : {
          ...newValues,
          ...getMartyriaAlignmentChange(
            element.alignRight,
            newValues.alignRight,
          ),
        };

  commandService.value.execute(
    martyriaCommandFactory.create('update-properties', {
      target: element,
      newValues: values,
    }),
  );

  save();
}

function updateMartyriaFthora(element: MartyriaElement, fthora: Fthora | null) {
  updateMartyria(element, getFthoraChange('fthora', fthora));
}

function updateMartyriaQuantitativeNeumeFthora(
  element: MartyriaElement,
  quantitativeNeumeFthora: Fthora | null,
) {
  updateMartyria(
    element,
    getFthoraChange('quantitativeNeumeFthora', quantitativeNeumeFthora),
  );
}

function updateMartyriaTempoLeft(
  element: MartyriaElement,
  tempoLeft: TempoSign | null,
) {
  let bpm = element.bpm;

  if (tempoLeft != null) {
    bpm =
      editorPreferences.value.getDefaultTempo(tempoLeft) ??
      TempoElement.getDefaultBpm(tempoLeft);
  }

  updateMartyria(element, {
    tempoLeft,
    bpm,
    tempo: null,
    tempoRight: null,
  });
}

function updateMartyriaTempo(
  element: MartyriaElement,
  tempo: TempoSign | null,
) {
  let bpm = element.bpm;

  if (tempo != null) {
    bpm =
      editorPreferences.value.getDefaultTempo(tempo) ??
      TempoElement.getDefaultBpm(tempo);
  }

  updateMartyria(element, {
    tempo,
    bpm,
    tempoLeft: null,
    tempoRight: null,
  });
}

function updateMartyriaTempoRight(
  element: MartyriaElement,
  tempoRight: TempoSign | null,
) {
  let bpm = element.bpm;

  if (tempoRight != null) {
    bpm =
      editorPreferences.value.getDefaultTempo(tempoRight) ??
      TempoElement.getDefaultBpm(tempoRight);
  }

  updateMartyria(element, {
    tempoRight,
    bpm,
    tempoLeft: null,
    tempo: null,
  });
}

function updateTempo(element: TempoElement, newValues: Partial<TempoElement>) {
  commandService.value.execute(
    tempoCommandFactory.create('update-properties', {
      target: element,
      newValues: newValues,
    }),
  );

  save();
}

function updateDropCap(
  element: DropCapElement,
  newValues: Partial<DropCapElement>,
) {
  commandService.value.execute(
    dropCapCommandFactory.create('update-properties', {
      target: element,
      newValues: newValues,
    }),
  );

  save();
}

function updateDropCapContent(element: DropCapElement, content: string) {
  if (element.content === content) {
    resumeLayoutAfterTextBlur();
    return;
  }

  // Replace newlines. This should only happen if the user pastes
  // text containing new lines.
  const sanitizedContent = content.replace(/(?:\r\n|\r|\n)/g, ' ');
  if (sanitizedContent !== content) {
    content = sanitizedContent;

    // Force the lyrics to re-render
    element.keyHelper++;
  }

  if (content === '') {
    const index = activeElements.value.indexOf(element);

    if (index > -1) {
      if (selectedElement.value === element) {
        selectedElement.value = null;
      }

      removeScoreElement(element);
    }
  } else if (element.content !== content) {
    commandService.value.execute(
      dropCapCommandFactory.create('update-properties', {
        target: element,
        newValues: { content },
      }),
    );

    refreshStaffLyrics();
  }

  save();
}

function updateImageBox(
  element: ImageBoxElement,
  newValues: Partial<ImageBoxElement>,
) {
  commandService.value.execute(
    imageBoxCommandFactory.create('update-properties', {
      target: element,
      newValues: newValues,
    }),
  );

  save();
}

function deleteSelectedElement() {
  if (
    selectedWorkspace.value.selectedAnnotationElement != null &&
    selectedElement.value?.elementType === ElementType.Note
  ) {
    removeAnnotation(
      selectedElement.value as NoteElement,
      selectedWorkspace.value.selectedAnnotationElement,
    );

    return;
  }

  if (
    selectedWorkspace.value.selectedAlternateLineElement != null &&
    selectedElement.value?.elementType === ElementType.Note
  ) {
    removeAlternateLine(
      selectedElement.value as NoteElement,
      selectedWorkspace.value.selectedAlternateLineElement,
    );

    return;
  }

  if (selectedBarOwner.value != null) {
    deleteSelectedBar();
    return;
  }

  if (selectedElement.value != null) {
    const index = selectedElementIndex.value;

    removeScoreElement(selectedElement.value);

    selectedElement.value = activeElements.value[index] ?? null;

    save();
  } else if (selectionRange.value != null) {
    const elementsToDelete = getSelectedElements();

    commandService.value.executeAsBatch(removalCommands(elementsToDelete));

    refreshStaffLyrics();

    const start = Math.min(
      selectionRange.value.start,
      selectionRange.value.end,
    );

    selectionRange.value = null;
    selectedElement.value = activeElements.value[start] ?? null;

    save();
  }
}

function deletePreviousElement() {
  if (selectedWorkspace.value.selectedAlternateLineElement) {
    const line = selectedWorkspace.value.selectedAlternateLineElement;
    removeScoreElement(line.elements[line.elements.length - 1], line);

    return;
  }

  if (selectedBarOwner.value != null) {
    deleteSelectedBar();
    return;
  }

  const index = canInsertElement() ? insertionIndexOrSelection() : -1;

  // Backspace right after a bar deletes the bar. The insertion slot at the
  // start of the staff is before the bar there.
  const position: BeatBoundary = { index: index - 1, position: 'after' };
  if (
    (index > 0 || (index === 0 && selectedElement.value != null)) &&
    getOwnedBar(
      index === 0 ? activeStaff.value : activeElements.value[index - 1],
    ) != null
  ) {
    applyMeasureEdit(getBarDeletion(position));
    return;
  }

  if (index > 0 && isNavigableElement(activeElements.value[index - 1])) {
    // Deleting the trailing page break removes the blank page the caret is
    // on, so follow the caret back to the new last element.
    const wasOnTrailingPage = insertionCaret.value?.kind === 'page';
    removeScoreElement(activeElements.value[index - 1]);

    save();
    if (wasOnTrailingPage) {
      scrollInsertionCaretIntoView();
    }
  }
}

const resolvedAnnotationStyle = computed(() =>
  resolveParagraphStyle(
    score.value.paragraphStyles,
    BUILT_IN_PARAGRAPH_STYLE_IDS.Annotation,
  ),
);

const resolvedDefaultParagraphStyle = computed(() =>
  resolveParagraphStyle(
    score.value.paragraphStyles,
    BUILT_IN_PARAGRAPH_STYLE_IDS.DefaultText,
  ),
);

// Global stylesheet for the rich text paragraph classes. Rendered once here
// rather than per editor instance; the CSS depends only on score-level state
// and applies to every .ck-content in the document, including print.
const richTextParagraphStyleCss = computed(() =>
  buildRichTextParagraphStyleCss(score.value.paragraphStyles, '.ck-content'),
);

function getDefaultLyricsFont() {
  return resolveFontCss(resolvedDefaultLyricsStyle.value);
}

type ResizableParagraphStyleSnapshot = Map<string, ResolvedParagraphStyle>;

function getResizableParagraphStyleSnapshot(
  currentScore: Score,
): ResizableParagraphStyleSnapshot {
  const snapshot: ResizableParagraphStyleSnapshot = new Map();

  for (const style of currentScore.paragraphStyles) {
    snapshot.set(
      style.id,
      resolveParagraphStyle(currentScore.paragraphStyles, style.id),
    );
  }

  return snapshot;
}

function resizableParagraphStylesChanged(
  previous: ResizableParagraphStyleSnapshot,
  current: ResizableParagraphStyleSnapshot,
) {
  if (previous.size !== current.size) {
    return true;
  }

  for (const [styleId, previousStyle] of previous) {
    const currentStyle = current.get(styleId);

    if (currentStyle == null || !shallowEquals(previousStyle, currentStyle)) {
      return true;
    }
  }

  return false;
}

// Brackets an operation that may change paragraph styles and recalculates the
// text box heights that depend on the resolved styles when they changed.
function runWithResizableParagraphStyleRecalc(operation: () => void) {
  const previousResizableParagraphStyles = getResizableParagraphStyleSnapshot(
    score.value,
  );

  operation();

  if (
    resizableParagraphStylesChanged(
      previousResizableParagraphStyles,
      getResizableParagraphStyleSnapshot(score.value),
    )
  ) {
    recalculateRichTextBoxHeights();
    recalculateTextBoxHeights();
  }
}

// New scores start with the last bar style chosen in Page Setup. Other page
// setup updates (Insert Header, say) carry the score's style unchanged and
// do not count as a choice.
function updatePageSetupFromDialog(pageSetup: PageSetup) {
  const style = JSON.stringify(getBarStyle(pageSetup));
  if (style !== JSON.stringify(getBarStyle(score.value.pageSetup))) {
    try {
      localStorage.setItem(barStyleLastUsedKey, style);
    } catch (error) {
      console.error(error);
    }
  }
  updatePageSetup(pageSetup);
}

function updatePageSetup(pageSetup: PageSetup) {
  const currentPageSetup = score.value.pageSetup;

  // Counted beat numbers and saved bar glyphs are rewritten before the bar
  // style changes.
  const updateCommands: Command[] = [
    ...createBarStyleChangeCommands(toRaw(score.value), pageSetup),
    pageSetupCommandFactory.create('update-properties', {
      target: currentPageSetup,
      newValues: pageSetup,
    }),
  ];

  if (pageSetup.richHeaderFooter !== currentPageSetup.richHeaderFooter) {
    pushHeaderFooterReplacementCommands(
      updateCommands,
      score.value,
      createGeneratedHeaderFooterTemplates(
        pageSetup,
        pageSetup.richHeaderFooter,
      ),
    );
  } else if (
    generatedHeaderFooterDefaultsChanged(currentPageSetup, pageSetup)
  ) {
    const oldGeneratedTemplates = createGeneratedHeaderFooterTemplates(
      currentPageSetup,
      currentPageSetup.richHeaderFooter,
    );
    const newGeneratedTemplates = createGeneratedHeaderFooterTemplates(
      pageSetup,
      pageSetup.richHeaderFooter,
    );

    for (const slot of headerFooterSlots) {
      const currentElement = getHeaderFooterSlotElement(score.value, slot);
      const oldGeneratedElement = getHeaderFooterTemplateSlotElement(
        oldGeneratedTemplates,
        slot,
      );

      if (
        currentElement != null &&
        areGeneratedHeaderFooterElementsEqual(
          currentElement,
          oldGeneratedElement,
        )
      ) {
        updateCommands.push(
          createHeaderFooterReplacementCommand(
            score.value,
            slot,
            getHeaderFooterTemplateSlotElement(newGeneratedTemplates, slot),
          ),
        );
      }
    }
  }

  commandService.value.executeAsBatch(updateCommands);

  save();
}

/*
 * Every mode key of the score, in the staves and embedded in rich text, by
 * the style it names: null when it follows the score's default style.
 */
function getInitialMartyriaStyleUsage() {
  const counts: Record<string, number> = {};
  let defaultCount = 0;
  const count = (styleId: string | null) => {
    if (styleId == null) {
      defaultCount++;
    } else {
      counts[styleId] = (counts[styleId] ?? 0) + 1;
    }
  };

  for (const element of getScoreModeKeyHosts(score.value)) {
    getModeKeyStyleReferences(element).forEach(count);
  }

  return { counts, defaultCount };
}

const initialMartyriaStyleUsage = computed(() =>
  initialMartyriaStylesDialogIsOpen.value
    ? getInitialMartyriaStyleUsage()
    : { counts: {}, defaultCount: 0 },
);

function confirmInitialMartyriaStyles(payload: InitialMartyriaStyleUpdate) {
  if (replaceInitialMartyriaStyles(selectedWorkspace.value, payload)) {
    save();
  }
}

function updateDocumentProperties(documentProperties: DocumentProperties) {
  commandService.value.execute(
    documentPropertiesCommandFactory.create('update-properties', {
      target: score.value.documentProperties,
      newValues: documentProperties,
    }),
  );

  save();
}

function updateParagraphStyles(paragraphStyles: ParagraphStyle[]) {
  flushPendingRichTextEditors(selectedWorkspace.value);

  runWithResizableParagraphStyleRecalc(() =>
    commandService.value.executeAsBatch(
      createParagraphStyleUpdateCommands(score.value, paragraphStyles),
    ),
  );

  save();
}

function updatePageSetupUseOptionalDiatonicFthoras(
  useOptionalDiatonicFthoras: boolean,
) {
  commandService.value.execute(
    pageSetupCommandFactory.create('update-properties', {
      target: score.value.pageSetup,
      newValues: { useOptionalDiatonicFthoras },
    }),
  );

  save();
}

function createRegularHeaderFooter(
  left: string,
  center: string,
  right: string,
) {
  const textbox = new TextBoxElement();
  textbox.multipanel = true;
  textbox.contentLeft = left;
  textbox.contentCenter = center;
  textbox.contentRight = right;
  return textbox;
}

type HeaderFooterKind = 'header' | 'footer';
type HeaderFooterVariant =
  'default' | 'firstPage' | 'odd' | 'even' | 'chapterOpening';
type HeaderFooterSlot = {
  kind: HeaderFooterKind;
  variant: HeaderFooterVariant;
};
type HeaderFooterTemplateElement = TextBoxElement | RichTextBoxElement;
type HeaderFooterTemplateGroup<T> = Record<HeaderFooterVariant, T>;
type HeaderFooterTemplates<T> = Record<
  HeaderFooterKind,
  HeaderFooterTemplateGroup<T>
>;

const headerFooterVariants: HeaderFooterVariant[] = [
  'default',
  'firstPage',
  'odd',
  'even',
  'chapterOpening',
];

const headerFooterSlots: HeaderFooterSlot[] = [
  { kind: 'header', variant: 'default' },
  { kind: 'header', variant: 'firstPage' },
  { kind: 'header', variant: 'odd' },
  { kind: 'header', variant: 'even' },
  { kind: 'header', variant: 'chapterOpening' },
  { kind: 'footer', variant: 'default' },
  { kind: 'footer', variant: 'firstPage' },
  { kind: 'footer', variant: 'odd' },
  { kind: 'footer', variant: 'even' },
  { kind: 'footer', variant: 'chapterOpening' },
];

function getDefaultHeaderFooterPanels(
  pageSetup: PageSetup,
  kind: HeaderFooterKind,
  variant: HeaderFooterVariant,
) {
  if (!pageSetup.facingPages) {
    return kind === 'header'
      ? { left: '', center: '', right: '' }
      : { left: '', center: '$p', right: '' };
  }

  if (variant === 'chapterOpening') {
    return kind === 'header'
      ? { left: '', center: '', right: '' }
      : { left: '', center: '$p', right: '' };
  }

  if (kind === 'footer') {
    return { left: '', center: '', right: '' };
  }

  let isRightHandTemplatePage: boolean;

  if (variant === 'default' || variant === 'firstPage') {
    isRightHandTemplatePage = isRightHandPage(pageSetup, 1);
  } else if (!pageSetup.facingPages) {
    isRightHandTemplatePage = variant === 'odd';
  } else if (pageSetup.direction === 'rtl') {
    isRightHandTemplatePage = variant === 'even';
  } else {
    isRightHandTemplatePage = variant === 'odd';
  }

  return {
    left: isRightHandTemplatePage ? '' : '$p',
    center: isRightHandTemplatePage ? '$:section' : '$:chapter',
    right: isRightHandTemplatePage ? '$p' : '',
  };
}

function createRichHeaderFooter(
  left: string,
  center: string,
  right: string,
  paragraphStyleId: string,
) {
  const textbox = new RichTextBoxElement();
  textbox.multipanel = true;
  const className = richTextParagraphStyleClassName(paragraphStyleId);
  textbox.contentLeft = `<p class="${className}">${left}</p>`;
  textbox.contentCenter = `<p class="${className}" style="text-align:center;">${center}</p>`;
  textbox.contentRight = `<p class="${className}" style="text-align:right;">${right}</p>`;
  return textbox;
}

function createDefaultRegularHeaderFooter(
  pageSetup: PageSetup,
  kind: HeaderFooterKind,
  variant: HeaderFooterVariant,
) {
  const panel = getDefaultHeaderFooterPanels(pageSetup, kind, variant);
  const textbox = createRegularHeaderFooter(
    panel.left,
    panel.center,
    panel.right,
  );
  textbox.paragraphStyleId =
    kind === 'header'
      ? BUILT_IN_PARAGRAPH_STYLE_IDS.Header
      : BUILT_IN_PARAGRAPH_STYLE_IDS.Footer;
  return textbox;
}

function createDefaultRichHeaderFooter(
  pageSetup: PageSetup,
  kind: HeaderFooterKind,
  variant: HeaderFooterVariant,
) {
  const panel = getDefaultHeaderFooterPanels(pageSetup, kind, variant);
  const paragraphStyleId =
    kind === 'header'
      ? BUILT_IN_PARAGRAPH_STYLE_IDS.Header
      : BUILT_IN_PARAGRAPH_STYLE_IDS.Footer;
  const textbox = createRichHeaderFooter(
    panel.left,
    panel.center,
    panel.right,
    paragraphStyleId,
  );

  if (pageSetup.melkiteRtl || pageSetup.numerals === 'easternArabic') {
    setRichTextLanguage(textbox, 'ar', 'rtl');
  }

  return textbox;
}

function createDefaultHeaderFooterElement(
  pageSetup: PageSetup,
  richHeaderFooter: boolean,
  kind: HeaderFooterKind,
  variant: HeaderFooterVariant,
) {
  return richHeaderFooter
    ? createDefaultRichHeaderFooter(pageSetup, kind, variant)
    : createDefaultRegularHeaderFooter(pageSetup, kind, variant);
}

function createGeneratedHeaderFooterTemplates(
  pageSetup: PageSetup,
  richHeaderFooter: boolean,
): HeaderFooterTemplates<HeaderFooterTemplateElement> {
  return {
    header: Object.fromEntries(
      headerFooterVariants.map((variant) => [
        variant,
        createDefaultHeaderFooterElement(
          pageSetup,
          richHeaderFooter,
          'header',
          variant,
        ),
      ]),
    ) as HeaderFooterTemplateGroup<HeaderFooterTemplateElement>,
    footer: Object.fromEntries(
      headerFooterVariants.map((variant) => [
        variant,
        createDefaultHeaderFooterElement(
          pageSetup,
          richHeaderFooter,
          'footer',
          variant,
        ),
      ]),
    ) as HeaderFooterTemplateGroup<HeaderFooterTemplateElement>,
  };
}

function getHeaderFooterSlotCollection(score: Score, slot: HeaderFooterSlot) {
  return slot.kind === 'header'
    ? score.headers[slot.variant].elements
    : score.footers[slot.variant].elements;
}

function getHeaderFooterSlotElement(score: Score, slot: HeaderFooterSlot) {
  return getHeaderFooterSlotCollection(score, slot)[0] as
    HeaderFooterTemplateElement | undefined;
}

function getHeaderFooterTemplateSlotElement(
  templates: HeaderFooterTemplates<HeaderFooterTemplateElement>,
  slot: HeaderFooterSlot,
) {
  return templates[slot.kind][slot.variant];
}

function createHeaderFooterReplacementCommand(
  score: Score,
  slot: HeaderFooterSlot,
  element: HeaderFooterTemplateElement,
) {
  return scoreElementCommandFactory.create('replace-element-in-collection', {
    collection: getHeaderFooterSlotCollection(score, slot),
    element,
    replaceAtIndex: 0,
  });
}

function pushHeaderFooterReplacementCommands(
  updateCommands: Command[],
  score: Score,
  templates: HeaderFooterTemplates<HeaderFooterTemplateElement>,
) {
  for (const slot of headerFooterSlots) {
    updateCommands.push(
      createHeaderFooterReplacementCommand(
        score,
        slot,
        getHeaderFooterTemplateSlotElement(templates, slot),
      ),
    );
  }
}

function areGeneratedHeaderFooterElementsEqual(
  left: HeaderFooterTemplateElement,
  right: HeaderFooterTemplateElement,
) {
  if (left.elementType !== right.elementType) {
    return false;
  }

  return (
    left.multipanel === right.multipanel &&
    left.contentLeft === right.contentLeft &&
    left.contentCenter === right.contentCenter &&
    left.contentRight === right.contentRight
  );
}

function generatedHeaderFooterDefaultsChanged(
  previous: PageSetup,
  current: PageSetup,
) {
  return !shallowEquals(
    {
      facingPages: previous.facingPages,
      direction: previous.direction,
      headerDifferentOddEven: previous.headerDifferentOddEven,
      headerFooterDifferentChapterOpening:
        previous.headerFooterDifferentChapterOpening,
      richHeaderFooter: previous.richHeaderFooter,
    },
    {
      facingPages: current.facingPages,
      direction: current.direction,
      headerDifferentOddEven: current.headerDifferentOddEven,
      headerFooterDifferentChapterOpening:
        current.headerFooterDifferentChapterOpening,
      richHeaderFooter: current.richHeaderFooter,
    },
  );
}

function initializeDefaultHeaderFooters(score: Score) {
  const templates = createGeneratedHeaderFooterTemplates(
    score.pageSetup,
    score.pageSetup.richHeaderFooter,
  );

  for (const slot of headerFooterSlots) {
    getHeaderFooterSlotCollection(score, slot)[0] =
      getHeaderFooterTemplateSlotElement(templates, slot);
  }
}

function updateEntryMode(mode: EntryMode) {
  entryMode.value = mode;
}

// Remember the current zoom settings so newly opened documents inherit the last
// user-selected zoom command rather than whichever tab or page setup recalculated
// zoom-fit most recently.
function rememberZoomDefault() {
  if (
    editorEnvironment.value.defaultZoom === zoom.value &&
    editorEnvironment.value.defaultZoomFitMode === zoomFitMode.value
  ) {
    return;
  }

  editorEnvironment.value.defaultZoom = zoom.value;
  editorEnvironment.value.defaultZoomFitMode = zoomFitMode.value;
  saveEditorEnvironmentDebounced();
}

function rememberZoomFitModeDefault(mode: ZoomFitMode) {
  if (editorEnvironment.value.defaultZoomFitMode === mode) {
    return;
  }

  editorEnvironment.value.defaultZoomFitMode = mode;
  saveEditorEnvironmentDebounced();
}

let pendingZoomFitDefaultUpdate: {
  mode: ZoomFitMode;
  workspaceId: string;
} | null = null;

function updateZoom(newZoom: number) {
  if (newZoom < MIN_ZOOM || newZoom > MAX_ZOOM) {
    toast.error(
      t(($) => $.toast.editor.rangeOverflow, { ns: 'toast' }),
      {
        description: t(($) => $.toolbar.main.invalidZoom, {
          ns: 'toolbar',
          minZoom: formatZoomPercent(MIN_ZOOM),
          maxZoom: formatZoomPercent(MAX_ZOOM),
        }),
      },
    );
  } else {
    pendingZoomFitDefaultUpdate = null;
    zoom.value = newZoom;
    zoomFitMode.value = null;
    rememberZoomDefault();
  }
}

function zoomToNearestStep(direction: 1 | -1) {
  const zoomStepEpsilon = 0.000001;
  const zoomStep =
    direction > 0
      ? ZOOM_LEVELS.find((option) => option > zoom.value + zoomStepEpsilon)
      : [...ZOOM_LEVELS]
          .reverse()
          .find((option) => option < zoom.value - zoomStepEpsilon);

  if (zoomStep != null) {
    updateZoom(zoomStep);
    return true;
  }

  return false;
}

function updateZoomFitMode(mode: ZoomFitMode) {
  pendingZoomFitDefaultUpdate = {
    mode,
    workspaceId: selectedWorkspace.value.id,
  };
  rememberZoomFitModeDefault(mode);

  if (zoomFitMode.value === mode) {
    performZoomToFit();
    return;
  }

  zoomFitMode.value = mode;
}

function performZoomToFit() {
  const mode = zoomFitMode.value;

  if (mode == null) {
    return;
  }

  const pageBackgroundElement = pageBackgroundRef.value;

  if (pageBackgroundElement == null) {
    return;
  }

  const computedStyle = getComputedStyle(pageBackgroundElement);

  const availableWidth =
    pageBackgroundElement.clientWidth -
    parseFloat(computedStyle.paddingLeft) -
    parseFloat(computedStyle.paddingRight);
  const availableHeight =
    pageBackgroundElement.clientHeight -
    parseFloat(computedStyle.paddingTop) -
    parseFloat(computedStyle.paddingBottom);

  const pageSetup = score.value.pageSetup;
  const zoomForPageWidth = availableWidth / pageSetup.pageWidth;
  const fitZoom =
    mode === 'text-width'
      ? availableWidth / pageSetup.innerPageWidth
      : mode === 'whole-page'
        ? Math.min(zoomForPageWidth, availableHeight / pageSetup.pageHeight)
        : zoomForPageWidth;

  if (!Number.isFinite(fitZoom) || fitZoom <= 0) {
    return;
  }

  const newZoom = clamp(fitZoom, MIN_ZOOM, MAX_ZOOM);
  zoom.value = newZoom;
  alignZoomFitScroll(mode, newZoom);

  if (
    pendingZoomFitDefaultUpdate?.workspaceId === selectedWorkspace.value.id &&
    pendingZoomFitDefaultUpdate.mode === mode
  ) {
    pendingZoomFitDefaultUpdate = null;
    rememberZoomDefault();
  }
}

function getCurrentPhysicalPageNumber() {
  if (pages.value.length === 0) {
    return 1;
  }

  const pageIndex = clamp(currentPageNumber.value, 1, pages.value.length) - 1;

  return pages.value[pageIndex].physicalPageNumber;
}

function alignZoomFitScroll(mode: ZoomFitMode, zoomValue: number) {
  nextTick(() => {
    const pageBackgroundElement = pageBackgroundRef.value;

    if (pageBackgroundElement == null) {
      return;
    }

    pageBackgroundElement.scrollLeft =
      mode === 'text-width'
        ? resolvePageMargins(
            score.value.pageSetup,
            getCurrentPhysicalPageNumber(),
          ).contentLeft * zoomValue
        : 0;
  });
}

async function playAudio() {
  try {
    if (audioService.state === AudioState.Stopped) {
      playbackEvents.value = playbackService.computePlaybackSequence(
        score.value.staff.elements,
        audioOptions,
        score.value.pageSetup.chrysanthineAccidentals,
      );

      if (playbackEvents.value.length === 0) {
        return;
      }

      const startAt = playbackEvents.value.find(
        (x) =>
          x.elementIndex >=
          (isMainStaff.value ? selectedElementIndex.value : 0),
      );

      await audioService.play(playbackEvents.value, audioOptions, startAt);

      if (startAt) {
        selectedWorkspace.value.playbackTime = startAt.absoluteTime;
      }

      startPlaybackClock();
    } else {
      pauseAudio();
    }
  } catch (error) {
    console.error(error);
    showErrorToast(
      t(($) => $.toast.editor.playbackFailed, { ns: 'toast' }),
      error,
      {
        fallback: t(($) => $.toast.editor.playbackStartFailed, {
          ns: 'toast',
        }),
      },
    );
  }
}

function stopAudio() {
  try {
    audioService.stop();

    playbackEvents.value = [];

    stopPlaybackClock();
  } catch (error) {
    console.error(error);
    showErrorToast(
      t(($) => $.toast.editor.stopPlaybackFailed, { ns: 'toast' }),
      error,
      {
        fallback: t(($) => $.toast.editor.stopPlaybackFailedDescription, {
          ns: 'toast',
        }),
      },
    );
  }
}

function pauseAudio() {
  try {
    audioService.togglePause();

    if (audioService.state === AudioState.Paused) {
      audioElement.value = null;
      stopPlaybackClock();
    } else {
      startPlaybackClock();
    }
  } catch (error) {
    console.error(error);
    showErrorToast(
      t(($) => $.toast.editor.playbackFailed, { ns: 'toast' }),
      error,
      {
        fallback: t(($) => $.toast.editor.playbackToggleFailed, {
          ns: 'toast',
        }),
      },
    );
  }
}

function startPlaybackClock() {
  stopPlaybackClock();

  playbackTimeInterval.value = setInterval(() => {
    selectedWorkspace.value.playbackTime += 0.1;
  }, 100);
}

function stopPlaybackClock() {
  if (playbackTimeInterval.value != null) {
    clearInterval(playbackTimeInterval.value);
  }
}

async function playTestTone() {
  try {
    await audioService.playTestTone(audioOptions.frequencyDi);
  } catch (error) {
    console.error(error);
    showErrorToast(
      t(($) => $.toast.editor.testToneFailed, { ns: 'toast' }),
      error,
      {
        fallback: t(($) => $.toast.editor.testToneFailedDescription, {
          ns: 'toast',
        }),
      },
    );
  }
}

function updateAudioOptionsSpeed(speed: number) {
  if (audioService.state === AudioState.Paused) {
    stopAudio();
  }

  speed = Math.max(0.1, speed);
  speed = Math.min(3, speed);
  speed = +speed.toFixed(2);

  selectedWorkspace.value.playbackBpm /= audioOptions.speed;
  selectedWorkspace.value.playbackBpm *= speed;

  audioOptions.speed = speed;

  saveAudioOptions();
}

function saveAudioOptions() {
  localStorage.setItem('audioOptionsDefault', JSON.stringify(audioOptions));
}

function onAudioServiceEventPlay(event: PlaybackSequenceEvent) {
  if (audioService.state === AudioState.Playing) {
    selectedWorkspace.value.playbackTime = event.absoluteTime;
    selectedWorkspace.value.playbackBpm = event.bpm;

    audioElement.value = score.value.staff.elements[event.elementIndex];

    // Scroll the currently playing element into view
    const lyrics = getLyricsComponentForElement(audioElement.value)!;

    const neumeBox = getElementComponentForElement<any>(audioElement.value)!;

    if ((lyrics?.htmlElement as any)?.scrollIntoViewIfNeeded) {
      (lyrics?.htmlElement as any).scrollIntoViewIfNeeded(false);
    }

    if (neumeBox?.scrollIntoViewIfNeeded) {
      neumeBox.scrollIntoViewIfNeeded(false);
    }
  }
}

function onAudioServiceStop() {
  audioElement.value = null;

  stopPlaybackClock();
}

function cancelRichTextBoxRecalculation() {
  richTextBoxCalculation = undefined;
  richTextBoxMeasurement.cancel();
}

// Output needs current measured heights: the workspace must stay selected and
// the measurement must succeed. Saving does not: it writes the last measured
// heights when the workspace is in the background or the measurement fails,
// and the workspace stays pending, so it is measured again later.
async function awaitRichTextBoxRecalculation(
  workspace: Workspace,
  { requireHeights }: { requireHeights: boolean },
) {
  while (pendingRichTextBoxRecalculations.has(workspace)) {
    if (workspace !== selectedWorkspace.value) {
      if (requireHeights) {
        throw new Error('LAYOUT_CONFLICT');
      }
      return;
    }
    if (richTextBoxCalculation?.workspace !== workspace) {
      recalculateRichTextBoxHeights();
    }
    if ((await richTextBoxCalculation?.done) === 'failed') {
      if (requireHeights) {
        throw new Error('TEXT_BOX_MEASUREMENT_FAILED');
      }
      return;
    }
  }
}

function recalculateRichTextBoxHeights() {
  const workspace = selectedWorkspace.value;
  cancelRichTextBoxRecalculation();
  if (
    settleFootnoteReferences.value ||
    resizableRichTextBoxElements.value.length === 0
  ) {
    pendingRichTextBoxRecalculations.delete(workspace);
    return;
  }

  pendingRichTextBoxRecalculations.add(workspace);
  const request = { workspace, done: measure() };
  richTextBoxCalculation = request;

  async function measure(): Promise<'settled' | 'superseded' | 'failed'> {
    const { score, contentRevision } = workspace;
    const elements = resizableRichTextBoxElements.value;
    const isCurrent = () =>
      richTextBoxCalculation === request &&
      selectedWorkspace.value === workspace;
    const contentIsCurrent = () =>
      workspace.score === score &&
      workspace.contentRevision === contentRevision;

    try {
      const heights = await richTextBoxMeasurement.start(
        workspace,
        undefined,
        new Set(elements),
      );

      if (!isCurrent() || !contentIsCurrent()) {
        return 'superseded';
      }

      const previousHeights = new Map<
        RichTextBoxElement | TextBoxElement,
        number
      >();
      for (const { element, height } of heights) {
        if (Math.abs(element.height - height) > 0.001) {
          previousHeights.set(element, element.height);
          element.height = height;
          recordMeasuredHeightChange(element);
        }
      }
      if (previousHeights.size > 0) {
        saveDebounced.cancel({ upcomingOnly: true });
        try {
          save();
        } catch (error) {
          for (const [element, height] of previousHeights) {
            element.height = height;
            recordMeasuredHeightChange(element);
          }
          throw error;
        }
      }
      pendingRichTextBoxRecalculations.delete(workspace);
      return 'settled';
    } catch (error) {
      if (!isCurrent() || !contentIsCurrent()) {
        return 'superseded';
      }
      console.error(error);
      return 'failed';
    } finally {
      if (isCurrent()) {
        richTextBoxCalculation = undefined;
        if (workspace.score !== score) {
          pendingRichTextBoxRecalculations.delete(workspace);
        } else if (!contentIsCurrent()) {
          recalculateRichTextBoxHeights();
        }
      }
    }
  }
}

function recalculateTextBoxHeights() {
  if (settleFootnoteReferences.value) {
    return;
  }
  if (textBoxCalculation.value) {
    textBoxCalculation.value = false;
  }

  nextTick(async () => {
    const expectedCount = resizableTextBoxElements.value.length;
    textBoxCalculationCount.value = 0;
    textBoxCalculation.value = true;

    const maxTries = 4 * 30; // 30 seconds
    let tries = 1;
    let lastCount = 0;

    // Wait until all text boxes have updated
    const poll = (resolve: (value: unknown) => void) => {
      if (
        textBoxCalculationCount.value === expectedCount ||
        tries >= maxTries ||
        textBoxCalculationCount.value < lastCount
      ) {
        resolve(true);
      } else {
        tries++;
        lastCount = textBoxCalculationCount.value;
        setTimeout(() => poll(resolve), 250);
      }
    };

    await new Promise(poll);

    textBoxCalculation.value = false;
    saveDebounced();
  });
}

function onFileMenuNewScore() {
  const workspace = new Workspace();
  workspace.tempFileName = getTempFilename();
  workspace.score = createDefaultScore();

  addWorkspace(workspace);

  selectedWorkspace.value = workspace;

  save();
}

async function onFileMenuOpenScore(args: FileMenuOpenScoreArgs) {
  if (!dialogOpen.value && args.success) {
    openScore(args);
  }
}

function onFileMenuImportOcr(args: FileMenuImportOcrArgs) {
  if (!dialogOpen.value && args.success) {
    try {
      const elements = ocrImporter.import(args.data);

      const workspace = new Workspace();
      workspace.tempFileName = getTempFilename();
      workspace.score = new Score();
      workspace.score.staff.elements.unshift(...elements);
      workspace.hasUnsavedChanges = true;

      addAndSelectWorkspace(workspace);

      currentFilePath.value = null;
    } catch (error) {
      console.error(error);

      showErrorToast(
        t(($) => $.toast.editor.ocrImportFailed, { ns: 'toast' }),
        error,
        {
          fallback: t(($) => $.toast.editor.unexpectedError, { ns: 'toast' }),
        },
      );
    }
  }
}

function onFileMenuPageSetup() {
  pageSetupDialogIsOpen.value = true;
}

function onFileMenuParagraphStyles() {
  openParagraphStylesDialog();
}

function onFileMenuInitialMartyriaStyles() {
  openInitialMartyriaStyleDialog(null);
}

function openInitialMartyriaStyleDialog(element: ModeKeyElement | null) {
  initialMartyriaStylesDialogStyleId.value =
    element?.initialMartyriaStyleId ?? null;
  initialMartyriaStylesDialogIsOpen.value = true;
}

function onFileMenuDocumentProperties() {
  documentPropertiesDialogIsOpen.value = true;
}

async function awaitBrowserOutputLayout(workspace: Workspace) {
  const source = toRaw(workspace);
  const score = source.score;
  if (source !== toRaw(selectedWorkspace.value)) {
    throw new Error('LAYOUT_CONFLICT');
  }
  if (settleFootnoteReferences.value) {
    invalidateLiveLayout();
    const outcome = await awaitSettledLayout(workspace);
    if (outcome !== 'settled') {
      throw new Error('LAYOUT_CONFLICT');
    }
  } else {
    await awaitRichTextBoxRecalculation(workspace, { requireHeights: true });
    await nextTick();
  }
  if (source !== toRaw(selectedWorkspace.value) || source.score !== score) {
    throw new Error('LAYOUT_CONFLICT');
  }
}

async function awaitBrowserPrintPages(workspace: Workspace) {
  const printScore = workspace.score;
  const revision = workspace.contentRevision;
  const isScoreCurrent = () =>
    workspace === selectedWorkspace.value &&
    printScore === workspace.score &&
    revision === workspace.contentRevision;

  await awaitBrowserOutputLayout(workspace);
  if (!settleFootnoteReferences.value) {
    return isScoreCurrent;
  }

  const deadline = Promise.withResolvers<never>();
  // A rich-text editor that fails to initialize may never report readiness.
  const timer = setTimeout(
    () => deadline.reject(new Error('PRINT_RENDER_TIMEOUT')),
    45_000,
  );
  try {
    while (isScoreCurrent()) {
      const layout = pages.value;
      const isLayoutCurrent = () =>
        isScoreCurrent() &&
        layout === pages.value &&
        (!settleFootnoteReferences.value || liveLayout.isSettled);
      if (layout.some((page) => page.footnoteOverflow)) {
        return isLayoutCurrent;
      }
      const pageContents = scorePageContents.value ?? [];
      if (pageContents.length !== pages.value.length) {
        break;
      }

      // Mounting offscreen pages for print can change measured box heights.
      const interrupted = Promise.withResolvers<void>();
      const stop = watch(
        [pages, selectedWorkspace, score, () => workspace.contentRevision],
        () => interrupted.resolve(),
      );
      try {
        await Promise.race([
          Promise.all(pageContents.map((page) => page.whenReady())),
          interrupted.promise,
          deadline.promise,
        ]);
      } finally {
        stop();
      }
      if (isLayoutCurrent()) {
        return isLayoutCurrent;
      }
      if (layout === pages.value) {
        break;
      }
      await nextTick();
    }
    throw new Error('LAYOUT_CONFLICT');
  } finally {
    clearTimeout(timer);
  }
}

function showBrowserPrintWarning(
  message = t(($) => $.menu.file.printLayoutPending, { ns: 'menu' }),
) {
  const warning = browserPrintWarning.value;
  if (warning === null) {
    return;
  }
  // beforeprint cannot wait for Vue to update the DOM.
  warning.textContent = message;
  warning.hidden = false;
  window.addEventListener(
    'afterprint',
    () => {
      warning.hidden = true;
    },
    { once: true },
  );
}

async function onFileMenuPrint(browserInitiated = false) {
  if (!isBrowser.value) {
    if (nativePrintInProgress) {
      return;
    }
    nativePrintInProgress = true;
    // Preparation can take a while for long scores; the main process reports
    // when the native print dialog is about to open.
    const toastId = toast.loading(
      t(($) => $.toast.editor.printLoading, { ns: 'toast' }),
    );
    const dismiss = () => toast.dismiss(toastId);
    EventBus.$on(IpcMainChannels.PrintWorkspacePrepared, dismiss);
    try {
      const workspace = selectedWorkspace.value;
      prepareWorkspaceForSerialization(workspace);
      await ipcService.printWorkspace(
        workspace,
        createScoreRenderSnapshot(workspace),
      );
    } catch (error) {
      console.error(error);
    } finally {
      EventBus.$off(IpcMainChannels.PrintWorkspacePrepared, dismiss);
      dismiss();
      nativePrintInProgress = false;
    }
    return;
  }
  if (browserInitiated && browserPrintPrepared) {
    return;
  }
  if (printMode.value || isLoading.value) {
    if (browserInitiated) {
      showBrowserPrintWarning();
    }
    return;
  }
  const workspace = selectedWorkspace.value;
  let activeElement: Element | null = null;

  try {
    prepareWorkspaceForSerialization(workspace);
    printMode.value = true;
    // Keep focus outlines and blinking cursors out of the printed page.
    activeElement = blurActiveElement();

    if (browserInitiated) {
      if (pendingRichTextBoxRecalculations.has(workspace)) {
        if (richTextBoxCalculation?.workspace !== workspace) {
          recalculateRichTextBoxHeights();
        }
        showBrowserPrintWarning();
        return;
      }
      if (settleFootnoteReferences.value && !liveLayout.isSettled) {
        showBrowserPrintWarning();
        return;
      }
    } else {
      const isLayoutCurrent = await awaitBrowserPrintPages(workspace);
      if (!isLayoutCurrent()) {
        throw new Error('LAYOUT_CONFLICT');
      }
    }
    if (pages.value.some((page) => page.footnoteOverflow)) {
      const message = t(($) => $.menu.footnotes.overflow, { ns: 'menu' });
      if (browserInitiated) {
        showBrowserPrintWarning(message);
      } else {
        toast.error(message);
      }
      return;
    }
    window.document.title = getFileName(workspace, false);
    const printed = ipcService.printWorkspace(
      workspace,
      createScoreRenderSnapshot(workspace),
    );
    if (!browserInitiated) {
      browserPrintPrepared = true;
      window.print();
    }
    await printed;
  } catch (error) {
    console.error(error);
    const message = t(($) => $.toast.editor.printFailed, { ns: 'toast' });
    if (browserInitiated) {
      showBrowserPrintWarning(message);
    } else {
      toast.error(message);
    }
  } finally {
    browserPrintPrepared = false;
    printMode.value = false;
    window.document.title = windowTitle.value;

    // Re-focus the active element
    focusElement(activeElement);
  }
}

function createScoreRenderSnapshot(workspace: Workspace): ScoreRenderSnapshot {
  return {
    score: SaveService.SaveScoreToJson(workspace.score),
    filePath: workspace.filePath,
    fileName: workspace.tempFileName,
    title: getFileName(workspace, false),
    editorLanguage: ckeditorLanguage.value,
    systemFonts: fontCatalog.snapshotSystemFonts(),
    overlays: { ...pageOverlaySettings.value },
  };
}

async function onFileMenuExportAsPdf() {
  if (pdfExportInProgress) {
    return;
  }
  pdfExportInProgress = true;
  const toastId = toast.loading(
    t(($) => $.toast.export.pdfLoading, { ns: 'toast' }),
  );

  try {
    const workspace = selectedWorkspace.value;
    prepareWorkspaceForSerialization(workspace);
    const snapshot = createScoreRenderSnapshot(workspace);
    const reply = await ipcService.exportWorkspaceAsPdf(workspace, snapshot);

    showExportReplyToast(
      reply,
      t(($) => $.toast.export.pdfSuccess, { ns: 'toast' }),
      t(($) => $.toast.export.pdfFailed, { ns: 'toast' }),
      t(($) => $.toast.export.pdfFailedDescription, { ns: 'toast' }),
      toastId,
    );
  } catch (error) {
    console.error(error);
    showErrorToast(
      t(($) => $.toast.export.pdfFailed, { ns: 'toast' }),
      error,
      {
        id: toastId,
        fallback: t(($) => $.toast.export.pdfFailedDescription, {
          ns: 'toast',
        }),
      },
    );
  } finally {
    pdfExportInProgress = false;
  }
}

async function onFileMenuExportAsImage() {
  exportFormat.value = ExportFormat.PNG;
  exportDialogIsOpen.value = true;
}

async function exportAsPng(args: ExportAsPngSettings) {
  let reply: ExportWorkspaceAsImageReplyArgs;
  const workspace = selectedWorkspace.value;
  let snapshot: ScoreRenderSnapshot;

  try {
    prepareWorkspaceForSerialization(workspace);
    snapshot = createScoreRenderSnapshot(workspace);
    reply = await ipcService.exportWorkspaceAsImage(workspace, 'png');

    if (!reply.success) {
      if (!reply.canceled) {
        showReplyErrorToast(
          t(($) => $.toast.export.pngFailed, { ns: 'toast' }),
          reply,
          t(($) => $.toast.export.pngStartFailedDescription, {
            ns: 'toast',
          }),
        );
      }
      return;
    }
  } catch (error) {
    console.error(error);
    showErrorToast(
      t(($) => $.toast.export.pngFailed, { ns: 'toast' }),
      error,
      {
        fallback: t(($) => $.toast.export.pngStartFailedDescription, {
          ns: 'toast',
        }),
      },
    );
    return;
  }

  printMode.value = isBrowser.value;
  exportInProgress.value = true;
  const toastId = toast.loading(
    t(($) => $.toast.export.pngLoading, { ns: 'toast' }),
    {
      description: t(($) => $.toast.export.pngLoadingDescription, {
        ns: 'toast',
      }),
    },
  );

  // Blur the active element so that focus outlines and
  // blinking cursors don't show up in the printed page
  const activeElement = isBrowser.value ? blurActiveElement() : null;

  try {
    let exportedPageCount = 0;
    let firstExportedPagePath = '';
    if (!isBrowser.value) {
      ({ exportedPageCount, firstExportedPagePath } =
        await ipcService.exportSnapshotAsPng({
          snapshot,
          filePath: reply.filePath,
          options: args,
        }));
    } else {
      await awaitBrowserOutputLayout(workspace);

      assertVisualExportFits(pages.value as Page[]);

      const pageElements = pagesRef.value as HTMLElement[];
      const selectedPages = pageElements
        .map((page, index) => ({ page, pageNumber: index + 1 }))
        .filter(
          ({ pageNumber }) =>
            args.pageNumbers == null || args.pageNumbers.includes(pageNumber),
        );
      if (selectedPages.length > 0) {
        const fontEmbedCSS =
          (await getFontEmbedCSS(selectedPages[0].page)) +
          fontCatalog.getExportFontFeatureValuesCss();

        for (const { page, pageNumber } of selectedPages) {
          const options = {
            fontEmbedCSS,
            pixelRatio: args.dpi / 96,
            style: { margin: '0' },
          } as any;

          if (args.transparentBackground) {
            options.style.backgroundColor = 'transparent';
          }

          const fileName = reply.filePath.replace(
            /\.png$/i,
            `-${pageNumber}.png`,
          );

          const data = (await toPng(page, options)).replace(
            /^data:image\/png;base64,/,
            '',
          );

          const pageReply = await ipcService.exportPageAsImage(fileName, data);

          if (!pageReply.success) {
            if (pageReply.skipped) {
              continue;
            }

            if (pageReply.canceled) {
              break;
            }

            throw new Error(
              pageReply.errorMessage ??
                t(($) => $.toast.export.pngFileFailedDescription, {
                  ns: 'toast',
                }),
            );
          }

          if (!firstExportedPagePath) {
            firstExportedPagePath = fileName;
          }

          exportedPageCount++;
        }
      }
    }

    if (exportedPageCount === 0) {
      toast.info(
        t(($) => $.toast.export.pngCanceled, { ns: 'toast' }),
        {
          id: toastId,
          description: t(($) => $.toast.export.pngCanceledDescription, {
            ns: 'toast',
          }),
        },
      );
      return;
    }

    if (args.openFolder && ipcService.isShowItemInFolderSupported()) {
      await ipcService.showItemInFolder(firstExportedPagePath);
    }

    toast.success(
      t(($) => $.toast.export.pngComplete, { ns: 'toast' }),
      {
        id: toastId,
        description: t(($) => $.toast.export.pngCompleteDescription, {
          ns: 'toast',
          count: exportedPageCount,
          path: firstExportedPagePath,
        }),
      },
    );
  } catch (error) {
    console.error(error);
    showErrorToast(
      t(($) => $.toast.export.pngFailed, { ns: 'toast' }),
      error,
      {
        id: toastId,
        fallback: t(($) => $.toast.export.pngFilesFailedDescription, {
          ns: 'toast',
        }),
      },
    );
  } finally {
    printMode.value = false;
    exportInProgress.value = false;
    closeExportDialog();
    // Re-focus the active element
    if (activeElement) {
      focusElement(activeElement);
    }
  }
}

async function onFileMenuExportAsHtml() {
  try {
    if (score.value.footnotes.length > 0) {
      throw new Error(
        t(($) => $.menu.footnotes.unsupportedExport, { ns: 'menu' }),
      );
    }
    prepareWorkspaceForSerialization(selectedWorkspace.value);

    const reply = await ipcService.exportWorkspaceAsHtml(
      selectedWorkspace.value,
      byzHtmlExporter.exportScore(score.value),
    );

    showExportReplyToast(
      reply,
      t(($) => $.toast.export.htmlSuccess, { ns: 'toast' }),
      t(($) => $.toast.export.htmlFailed, { ns: 'toast' }),
      t(($) => $.toast.export.htmlFailedDescription, { ns: 'toast' }),
    );
  } catch (error) {
    console.error(error);
    showErrorToast(
      t(($) => $.toast.export.htmlFailed, { ns: 'toast' }),
      error,
      {
        fallback: t(($) => $.toast.export.htmlFailedDescription, {
          ns: 'toast',
        }),
      },
    );
  }
}

function onFileMenuExportAsMusicXml() {
  exportFormat.value = ExportFormat.MusicXml;
  exportDialogIsOpen.value = true;
}

function onFileMenuExportAsLatex() {
  exportFormat.value = ExportFormat.Latex;
  exportDialogIsOpen.value = true;
}

async function exportAsMusicXml(args: ExportAsMusicXmlSettings) {
  try {
    if (score.value.footnotes.length > 0) {
      throw new Error(
        t(($) => $.menu.footnotes.unsupportedExport, { ns: 'menu' }),
      );
    }
    prepareWorkspaceForSerialization(selectedWorkspace.value);

    const reply = await ipcService.exportWorkspaceAsMusicXml(
      selectedWorkspace.value,
      musicXmlExporter.export(score.value, args.options),
      args.compressed,
      args.openFolder && ipcService.isShowItemInFolderSupported(),
    );

    showExportReplyToast(
      reply,
      t(($) => $.toast.export.musicXmlSuccess, { ns: 'toast' }),
      t(($) => $.toast.export.musicXmlFailed, { ns: 'toast' }),
      t(($) => $.toast.export.musicXmlFailedDescription, {
        ns: 'toast',
      }),
    );

    if (reply.success || reply.canceled) {
      closeExportDialog();
    }
  } catch (error) {
    console.error(error);
    showErrorToast(
      t(($) => $.toast.export.musicXmlFailed, { ns: 'toast' }),
      error,
      {
        fallback: t(($) => $.toast.export.musicXmlFailedDescription, {
          ns: 'toast',
        }),
      },
    );
  }
}

async function exportAsLatex(args: ExportAsLatexSettings) {
  try {
    if (score.value.footnotes.length > 0) {
      throw new Error(
        t(($) => $.menu.footnotes.unsupportedExport, { ns: 'menu' }),
      );
    }
    prepareWorkspaceForSerialization(selectedWorkspace.value);

    const reply = await ipcService.exportWorkspaceAsLatex(
      selectedWorkspace.value,
      JSON.stringify(
        latexExporter.export(
          pages.value,
          score.value.pageSetup,
          score.value.paragraphStyles,
          score.value,
          args.options,
        ),
        null,
        2,
      ),
    );

    showExportReplyToast(
      reply,
      t(($) => $.toast.export.latexSuccess, { ns: 'toast' }),
      t(($) => $.toast.export.latexFailed, { ns: 'toast' }),
      t(($) => $.toast.export.latexFailedDescription, { ns: 'toast' }),
    );

    if (reply.success || reply.canceled) {
      closeExportDialog();
    }
  } catch (error) {
    console.error(error);
    const description =
      error instanceof LatexFontFaceResolutionError
        ? t(($) => $.toast.export.latexFontFaceUnresolvedDescription, {
            ns: 'toast',
            fontFamily: error.fontFamily,
            fontStyle: error.fontStyle,
          })
        : error;

    showErrorToast(
      t(($) => $.toast.export.latexFailed, { ns: 'toast' }),
      description,
      {
        fallback: t(($) => $.toast.export.latexFailedDescription, {
          ns: 'toast',
        }),
      },
    );
  }
}

function blurActiveElement() {
  const activeElement = document.activeElement;

  if (activeElement instanceof HTMLElement) {
    activeElement.blur();
  }

  return activeElement;
}

function focusElement(element: Element | null) {
  if (element instanceof HTMLElement) {
    element.focus();
  }
}

function onFileMenuInsertAnnotation() {
  if (selectedElement.value?.elementType === ElementType.Note) {
    const el = new AnnotationElement();
    el.text = `<p class="${richTextParagraphStyleClassName(BUILT_IN_PARAGRAPH_STYLE_IDS.Annotation)}"></p>`;
    const fontHeight = TextMeasurementService.getFontHeight(
      getDefaultLyricsFont(),
    );
    el.x = 0;
    el.y = -fontHeight;
    commandService.value.execute(
      annotationCommandFactory.create('add-to-collection', {
        collection: (selectedElement.value as NoteElement).annotations,
        elements: [el],
      }),
      true,
    );
    selectedWorkspace.value.selectedAnnotationElement = el;
    save();
  }
}

function onFileMenuInsertAlternateLine() {
  if (selectedElement.value?.elementType === ElementType.Note) {
    const el = new AlternateLineElement();
    const fontHeight = TextMeasurementService.getFontHeight(
      getDefaultLyricsFont(),
    );
    el.x = 0;
    el.y = -fontHeight;
    commandService.value.execute(
      alternateLineCommandFactory.create('add-to-collection', {
        collection: (selectedElement.value as NoteElement).alternateLines,
        elements: [el],
      }),
      true,
    );
    selectedWorkspace.value.selectedAlternateLineElement = el;
    save();
  }
}

function onFileMenuInsertTextBox(args?: FileMenuInsertTextboxArgs) {
  const element = new TextBoxElement();
  element.inline = args?.inline ?? false;
  element.paragraphStyleId =
    selectedWorkspace.value.activeFootnoteId !== null
      ? BUILT_IN_PARAGRAPH_STYLE_IDS.FootnoteText
      : getTextBoxParagraphStyleFallbackId(element.inline);

  insertScoreElement(element);

  save();

  void focusTextElement(element);
}

function onFileMenuInsertRichTextBox() {
  const element = new RichTextBoxElement();
  const styleId =
    selectedWorkspace.value.activeFootnoteId !== null
      ? BUILT_IN_PARAGRAPH_STYLE_IDS.FootnoteText
      : BUILT_IN_PARAGRAPH_STYLE_IDS.DefaultText;
  element.content = `<p class="${richTextParagraphStyleClassName(styleId)}"></p>`;
  if (
    score.value.pageSetup.melkiteRtl ||
    score.value.pageSetup.numerals === 'easternArabic'
  ) {
    setRichTextLanguage(element, 'ar', 'rtl');
  }

  insertScoreElement(element);

  save();
}

function onFileMenuInsertModeKey() {
  const element = createDefaultModeKey(score.value.pageSetup);

  insertScoreElement(element);

  openModeKeyDialog();

  save();
}

function onFileMenuInsertBar() {
  toggleBar(BarRole.MeasureEdge);
}

function onFileMenuInsertSubdivision() {
  toggleBar(BarRole.Subdivision);
}

function onFileMenuInsertBarBefore() {
  toggleBarBeforeSelection(BarRole.MeasureEdge);
}

function onFileMenuInsertSubdivisionBefore() {
  toggleBarBeforeSelection(BarRole.Subdivision);
}

function onFileMenuInsertDropCapBefore() {
  addDropCap(false);
}

function onFileMenuInsertDropCapAfter() {
  addDropCap(true);
}

function onFileMenuInsertImage(args: FileMenuOpenImageArgs) {
  const element = new ImageBoxElement();

  element.data = args.data;
  element.imageWidth = args.imageWidth;
  element.imageHeight = args.imageHeight;

  insertScoreElement(element);

  save();
}

function onFileMenuInsertHeader() {
  if (score.value.pageSetup.showHeader) {
    return;
  }

  updatePageSetup(
    Object.assign(new PageSetup(), score.value.pageSetup, { showHeader: true }),
  );
}

function onFileMenuInsertFooter() {
  if (score.value.pageSetup.showFooter) {
    return;
  }

  updatePageSetup(
    Object.assign(new PageSetup(), score.value.pageSetup, { showFooter: true }),
  );
}

async function onFileMenuEditCopyElementLink() {
  if (selectedElement.value?.id != null) {
    try {
      await navigator.clipboard.writeText(
        '#element-' + selectedElement.value.id.toString(),
      );
      toast.success(
        t(($) => $.toast.editor.copyElementLinkSuccess, { ns: 'toast' }),
      );
    } catch (error) {
      console.error(error);
      showErrorToast(
        t(($) => $.toast.editor.copyFailed, { ns: 'toast' }),
        error,
        {
          fallback: t(($) => $.toast.editor.clipboardWriteFailed, {
            ns: 'toast',
          }),
        },
      );
    }
  }
}

async function onFileMenuSave() {
  const workspace = selectedWorkspace.value;

  try {
    if (workspace.filePath != null) {
      const result = await saveWorkspace(workspace);
      if (result.success) {
        toast.success(
          t(($) => $.toast.editor.saveSuccess, { ns: 'toast' }),
          {
            description: workspace.filePath,
          },
        );
      } else if (!result.canceled) {
        showReplyErrorToast(
          t(($) => $.toast.editor.saveFailed, { ns: 'toast' }),
          result,
          t(($) => $.toast.editor.saveFailedDescription, { ns: 'toast' }),
        );
      }
    } else {
      const result = await saveWorkspaceAs(workspace);
      if (result.success) {
        toast.success(
          t(($) => $.toast.editor.saveSuccess, { ns: 'toast' }),
          {
            description: result.filePath,
          },
        );
      } else if (!result.canceled) {
        showReplyErrorToast(
          t(($) => $.toast.editor.saveFailed, { ns: 'toast' }),
          result,
          t(($) => $.toast.editor.saveFailedDescription, { ns: 'toast' }),
        );
      }
    }
  } catch (error) {
    console.error(error);
    showErrorToast(
      t(($) => $.toast.editor.saveFailed, { ns: 'toast' }),
      error,
      {
        fallback: t(($) => $.toast.editor.saveFailedDescription, {
          ns: 'toast',
        }),
      },
    );
  }
}

async function onFileMenuSaveAs() {
  const workspace = selectedWorkspace.value;

  try {
    const result = await saveWorkspaceAs(workspace);
    if (result.success) {
      toast.success(
        t(($) => $.toast.editor.saveSuccess, { ns: 'toast' }),
        {
          description: result.filePath,
        },
      );
    } else if (!result.canceled) {
      showReplyErrorToast(
        t(($) => $.toast.editor.saveFailed, { ns: 'toast' }),
        result,
        t(($) => $.toast.editor.saveFailedDescription, { ns: 'toast' }),
      );
    }
  } catch (error) {
    console.error(error);
    showErrorToast(
      t(($) => $.toast.editor.saveFailed, { ns: 'toast' }),
      error,
      {
        fallback: t(($) => $.toast.editor.saveFailedDescription, {
          ns: 'toast',
        }),
      },
    );
  }
}

// If the selected element was removed by undo or redo, select the element now
// at its index, or the end of the staff.
function reselectAfterHistoryReplay(previousIndex: number) {
  if (previousIndex < 0) {
    return;
  }

  const element = activeElements.value[previousIndex] ?? null;

  if (selectedElement.value !== element) {
    selectedElement.value = element;
  }

  // History replay can affect the note display in the neume toolbar, so force
  // a refresh here.
  if (element != null) {
    element.keyHelper++;
  }
}

// Keep a selected bar only while it still exists.
function reselectBarAfterHistoryReplay(owner: ScoreElement | Staff | null) {
  if (owner == null) {
    return;
  }
  if (owner instanceof Staff) {
    if (owner.startBar == null) {
      goToStartOfStaff();
    }
  } else if (!activeElements.value.includes(owner)) {
    clearSelection();
  } else if (getOwnedBar(owner) == null) {
    selectedElement.value = owner;
  }
}

function onFileMenuUndo() {
  replayHistory('undo');
}

function onFileMenuRedo() {
  replayHistory('redo');
}

function trailingCaretPageNumber() {
  const caret = insertionCaret.value;
  return caret?.kind === 'page' && caret.pageNumber > 1
    ? caret.pageNumber
    : undefined;
}

function replayHistory(action: 'undo' | 'redo') {
  // Commit debounced lyrics before replay so they cannot overwrite restored notes.
  flushLyricsAssignment(selectedWorkspace.value);
  // Check after flushing because it can affect history. An unavailable action
  // has no edit to lay out.
  if (!(action === 'undo' ? canUndo.value : canRedo.value)) {
    return;
  }
  const previousTrailingPage = trailingCaretPageNumber();
  runWithResizableParagraphStyleRecalc(() => {
    const currentIndex = selectedElementIndex.value;

    commandService.value[action]();

    refreshLyricsAfterHistoryReplay();

    reselectAfterHistoryReplay(currentIndex);
  });

  // Layout selects the next neume when the bar is gone; here it is the one
  // before.
  const barOwner = selectedBarOwner.value;
  save();
  reselectBarAfterHistoryReplay(barOwner);
  if (trailingCaretPageNumber() !== previousTrailingPage) {
    scrollInsertionCaretIntoView();
  }
}

function onFileMenuCut() {
  if (!isTextInputFocused() && !dialogOpen.value) {
    onCutScoreElements();
  } else {
    document.execCommand('cut');
  }
}

function onFileMenuCopy() {
  if (!isTextInputFocused() && !dialogOpen.value) {
    onCopyScoreElements();
  } else {
    document.execCommand('copy');
  }
}

function onFileMenuCopyFormat() {
  if (selectedElement.value == null) {
    return;
  }

  if (selectedElement.value.elementType === ElementType.TextBox) {
    formatType.value = ElementType.TextBox;
    const format = (selectedElement.value as TextBoxElement).cloneFormat();
    const paragraphStyleId = format.paragraphStyleId;
    textBoxFormat.value = {
      format,
      paragraphStyleIds: paragraphStyleId == null ? [] : [paragraphStyleId],
      paragraphStyles:
        paragraphStyleId == null
          ? []
          : collectClipboardParagraphStylesFromStyleIds(
              [paragraphStyleId],
              score.value.paragraphStyles,
            ),
    };
  } else if (selectedElement.value.elementType === ElementType.Note) {
    formatType.value = ElementType.Note;
    const format = (selectedElement.value as NoteElement).cloneFormat();
    const lyricsParagraphStyleId = format.lyricsParagraphStyleId;
    noteFormat.value = {
      format,
      paragraphStyleIds:
        lyricsParagraphStyleId == null ? [] : [lyricsParagraphStyleId],
      paragraphStyles:
        lyricsParagraphStyleId == null
          ? []
          : collectClipboardParagraphStylesFromStyleIds(
              [lyricsParagraphStyleId],
              score.value.paragraphStyles,
            ),
    };
  }
}

async function onFileMenuCopyAsHtml() {
  prepareWorkspaceForSerialization(selectedWorkspace.value);

  let copiedElements: ScoreElement[] = [];

  const selectedScoreElements = getSelectedElements();

  if (selectedScoreElements.length > 0) {
    copiedElements = selectedScoreElements;
  } else if (selectedLyrics.value != null) {
    copiedElements = [selectedLyrics.value];
  }

  const html = byzHtmlExporter.exportElements(
    copiedElements,
    score.value.pageSetup,
    score.value.paragraphStyles,
    0,
    true,
  );

  try {
    await navigator.clipboard.writeText(html);
    toast.success(t(($) => $.toast.editor.copyHtmlSuccess, { ns: 'toast' }));
  } catch (error) {
    console.error(error);
    showErrorToast(
      t(($) => $.toast.editor.copyFailed, { ns: 'toast' }),
      error,
      {
        fallback: t(($) => $.toast.editor.clipboardWriteFailed, {
          ns: 'toast',
        }),
      },
    );
  }
}

async function pasteTextFromClipboard() {
  try {
    const reply = await ipcService.paste();

    if (!reply.success) {
      showReplyErrorToast(
        t(($) => $.toast.editor.pasteFailed, { ns: 'toast' }),
        reply,
        t(($) => $.toast.editor.clipboardReadFailed, { ns: 'toast' }),
      );
    }
  } catch (error) {
    console.error(error);
    showErrorToast(
      t(($) => $.toast.editor.pasteFailed, { ns: 'toast' }),
      error,
      {
        fallback: t(($) => $.toast.editor.clipboardReadFailed, {
          ns: 'toast',
        }),
      },
    );
  }
}

async function onFileMenuPaste() {
  if (!isTextInputFocused() && !dialogOpen.value) {
    onPasteScoreElements(false);
  } else {
    await pasteTextFromClipboard();
  }
}

async function onFileMenuPasteWithLyrics() {
  if (!isTextInputFocused() && !dialogOpen.value) {
    onPasteScoreElements(true);
  } else {
    await pasteTextFromClipboard();
  }
}

function onFileMenuSelectAll() {
  if (!isTextInputFocused() && !dialogOpen.value) {
    onSelectAllScoreElements();
  } else {
    document.execCommand('selectAll');
  }
}

function onFileMenuPasteFormat() {
  const normalizedRange = getNormalizedSelectionRange();

  const clipboardFormat =
    formatType.value === ElementType.TextBox
      ? textBoxFormat.value
      : formatType.value === ElementType.Note
        ? noteFormat.value
        : null;

  if (clipboardFormat?.format == null) {
    return;
  }

  const { importedParagraphStyles, styleIdRemap } =
    resolveClipboardParagraphStyles(
      clipboardFormat.paragraphStyles,
      score.value.paragraphStyles,
      clipboardFormat.paragraphStyleIds,
    );

  const targetCommands: Command[] = [];

  if (normalizedRange != null) {
    for (let i = normalizedRange.start; i <= normalizedRange.end; i++) {
      if (activeElements.value[i].elementType === formatType.value) {
        applyCopiedFormat(
          activeElements.value[i],
          targetCommands,
          styleIdRemap,
        );
      }
    }
  } else if (
    selectedElement.value != null &&
    selectedElement.value.elementType === formatType.value
  ) {
    applyCopiedFormat(selectedElement.value, targetCommands, styleIdRemap);
  }

  if (targetCommands.length > 0) {
    const commands: Command[] = [];

    if (importedParagraphStyles.length > 0) {
      commands.push(
        scoreCommandFactory.create('update-properties', {
          target: score.value,
          newValues: {
            paragraphStyles: [
              ...score.value.paragraphStyles,
              ...importedParagraphStyles,
            ],
          },
        }),
      );
    }

    commands.push(...targetCommands);

    const workspace = selectedWorkspace.value;
    const revision = workspace.contentRevision;
    runWithResizableParagraphStyleRecalc(() => {
      if (commands.length > 1) {
        commandService.value.executeAsBatch(commands);
      } else {
        commandService.value.execute(commands[0]);
      }
    });
    // A nonempty batch can leave the score unchanged, such as when pasting
    // the target's current format. Calling save() then would run full layout.
    if (workspace.contentRevision !== revision) {
      save();
    }
  }
}

function applyCopiedFormat(
  element: ScoreElement,
  commands: Command[],
  styleIdRemap: Map<string, string>,
) {
  if (
    element.elementType === ElementType.TextBox &&
    textBoxFormat.value.format != null
  ) {
    const rewrittenFormat = rewriteClipboardTextBoxFormatParagraphStyleId(
      textBoxFormat.value.format,
      score.value.paragraphStyles,
      styleIdRemap,
      element as TextBoxElement,
    );

    commands.push(
      textBoxCommandFactory.create('update-properties', {
        target: element as TextBoxElement,
        newValues: rewrittenFormat,
      }),
    );
  } else if (
    element.elementType === ElementType.Note &&
    noteFormat.value.format != null
  ) {
    const rewrittenFormat = rewriteClipboardNoteFormatParagraphStyleId(
      noteFormat.value.format,
      score.value.paragraphStyles,
      styleIdRemap,
    );

    commands.push(
      noteElementCommandFactory.create('update-properties', {
        target: element as NoteElement,
        newValues: rewrittenFormat,
      }),
    );
  }
}

function onFileMenuGoToStart() {
  if (!dialogOpen.value) {
    goToStartOfStaff();
  }
}

function onFileMenuGoToEnd() {
  if (!dialogOpen.value) {
    goToEndOfStaff();
  }
}

function onFileMenuFind() {
  if (searchTextPanelIsOpen.value) {
    searchTextRef.value!.focus();
  } else {
    searchTextPanelIsOpen.value = true;
  }
}

function onFileMenuWindowPreviousTab() {
  selectWorkspaceTab('previous');
}

function onFileMenuWindowNextTab() {
  selectWorkspaceTab('next');
}

function onFileMenuViewPaneVisibility({
  paneId,
  visible,
}: FileMenuViewPaneVisibilityArgs) {
  if (!dialogOpen.value) {
    const isVisible = visible ?? !paneVisibility.value[paneId];
    onPaneVisibilityChange(paneId, isVisible);
  }
}

function onFileMenuViewStatusBarVisibility({
  visible,
}: FileMenuViewStatusBarVisibilityArgs) {
  if (!dialogOpen.value) {
    statusBarIsVisible.value = visible ?? !statusBarIsVisible.value;
  }
}

function onFileMenuViewMeasuresVisibility({
  visible,
}: FileMenuViewMeasuresVisibilityArgs) {
  if (!dialogOpen.value) {
    measuresAreVisible.value = visible ?? !measuresAreVisible.value;
  }
}

function onFileMenuViewUnprintedBarsVisibility({
  visible,
}: FileMenuViewUnprintedBarsVisibilityArgs) {
  if (!dialogOpen.value) {
    unprintedBarsAreVisible.value = visible ?? !unprintedBarsAreVisible.value;
  }
}

function onFileMenuGoToNextMeasureWarning() {
  if (!dialogOpen.value) {
    goToNextMeasureWarning();
  }
}

function onFileMenuViewResetLayout() {
  if (!dialogOpen.value) {
    resetLayout();
  }
}

function onFileMenuViewZoom(args: FileMenuViewZoomArgs) {
  if (dialogOpen.value) {
    return;
  }

  switch (args.type) {
    case 'zoom-in':
      zoomToNearestStep(1);
      break;
    case 'zoom-out':
      zoomToNearestStep(-1);
      break;
    case 'actual-size':
      updateZoom(1);
      break;
    case 'fit':
      updateZoomFitMode(args.mode);
      break;
  }
}

function onFileMenuPreferences() {
  if (!dialogOpen.value) {
    editorPreferencesDialogIsOpen.value = true;
  }
}

function onOpenMcpSetupDialog() {
  if (isElectron() && !dialogOpen.value) {
    mcpSetupDialogIsOpen.value = true;
  }
}

function onOpenAboutDialog() {
  aboutDialogIsOpen.value = true;
}

function onFileMenuGenerateTestFile(testFileType: TestFileType) {
  const workspace = new Workspace();
  workspace.tempFileName = getTempFilename();
  workspace.score = new Score();

  // The ison test page can be used to inspect the ison alignment
  // provided by the font, so we disable the automatic ison alignment
  if (testFileType === TestFileType.Ison) {
    workspace.score.pageSetup.alignIsonIndicators = false;
  }

  workspace.score.staff.elements.unshift(
    ...(TestFileGenerator.generateTestFile(testFileType, fonts.value) || []),
  );
  workspace.hasUnsavedChanges = true;

  addAndSelectWorkspace(workspace);

  currentFilePath.value = null;
}

async function onSearchText(args: { query: string; reverse?: boolean }) {
  const workspace = selectedWorkspace.value;
  const result = textSearchService.findTextInElements(
    args.query,
    activeElements.value,
    selectedElementIndex.value,
    args.reverse ?? false,
  );

  if (result == null) {
    return;
  }
  selectedElement.value = result;
  const isCurrent = () =>
    workspace === selectedWorkspace.value && selectedElement.value === result;
  const pageIndex = result.page - 1;
  const page = pages.value[pageIndex];
  const pageElement = pagesRef.value?.[pageIndex];
  if (page === undefined || pageElement === undefined) {
    return;
  }
  pageElement.scrollIntoView();
  page.isVisible = true;
  await nextTick();
  if (isCurrent()) {
    pageElement.querySelector(`#element-${result.id}`)?.scrollIntoView();
  }
}

function createDefaultModeKey(pageSetup: PageSetup) {
  return ModeKeyElement.createFromTemplate(
    modeKeyTemplates[0],
    pageSetup.useOptionalDiatonicFthoras,
  );
}

function createDefaultScore() {
  const score = new Score();
  let savedPageSetupDefault: PageSetup_v1 | null = null;

  try {
    const pageSetupDefault = localStorage.getItem('pageSetupDefault');

    if (pageSetupDefault) {
      savedPageSetupDefault = JSON.parse(pageSetupDefault) as PageSetup_v1;
      SaveService.LoadPageSetup_v1(score.pageSetup, savedPageSetupDefault);
    }
  } catch (error) {
    console.error(error);
  }

  try {
    const barStyle = parseBarStyle(
      JSON.parse(localStorage.getItem(barStyleLastUsedKey) ?? 'null'),
    );
    if (barStyle != null) {
      Object.assign(score.pageSetup, barStyle);
    }
  } catch (error) {
    console.error(error);
  }

  // Saved paragraph style preferences take precedence over typography carried
  // over from page setup defaults saved by earlier versions.
  const defaultParagraphStyles =
    SaveService.CreateDefaultParagraphStylesForPageSetupDefault(
      savedPageSetupDefault,
    );
  score.paragraphStyles = defaultParagraphStyles;

  try {
    const paragraphStylesDefault = localStorage.getItem(
      'paragraphStylesDefault',
    );

    if (paragraphStylesDefault) {
      score.paragraphStyles = SaveService.LoadParagraphStyles_v1(
        JSON.parse(paragraphStylesDefault),
        defaultParagraphStyles,
      );
    }
  } catch (error) {
    console.error(error);
  }

  initializeDefaultHeaderFooters(score);

  const title = new TextBoxElement();
  title.paragraphStyleId = BUILT_IN_PARAGRAPH_STYLE_IDS.Title;
  title.content = 'Title';
  title.height = Math.round(
    TextMeasurementService.getFontHeight(title.computedFont) * 1.2,
  );
  score.staff.elements.unshift(title, createDefaultModeKey(score.pageSetup));

  return score;
}

// Returns whether the score is now open and selected.
function openScore(args: FileMenuOpenScoreArgs) {
  if (!args.success) {
    return false;
  }

  try {
    // First make sure we don't already have the score open
    const existingWorkspace = workspaces.value.find(
      (x) => x.filePath === args.filePath,
    ) as Workspace;
    if (existingWorkspace != null) {
      selectedWorkspace.value = existingWorkspace;
      return true;
    }

    const { score, repairedFootnoteReferences } =
      SaveService.LoadScoreFromJsonWithRepairs(JSON.parse(args.data));

    // if (score.version !== ScoreVersion) {
    //   alert('This score was created by an older version of the application. It may not work properly');
    // }

    const workspace = new Workspace();
    workspace.hasUnsavedChanges = repairedFootnoteReferences;
    workspace.filePath = args.filePath;
    workspace.tempFileName = getTempFilename();
    workspace.sourceMtimeMs = args.sourceMtimeMs ?? null;
    workspace.sourceSize = args.sourceSize ?? null;
    workspace.score = score;

    addAndSelectWorkspace(workspace);

    selectedElement.value = null;
    return true;
  } catch (error) {
    // Later passes over the same open results skip this file.
    args.success = false;
    showOpenFailedToast(error);
    return false;
  }
}

function showOpenFailedToast(error: unknown) {
  console.error(error);
  showErrorToast(
    t(($) => $.toast.editor.openFailed, { ns: 'toast' }),
    error,
    {
      fallback: t(($) => $.toast.editor.openFailedDescription, { ns: 'toast' }),
    },
  );
}

function openRecoveryCandidate(candidate: RecoveryCandidateArgs) {
  try {
    const existingWorkspace = workspaces.value.find((workspace) => {
      if (candidate.filePath != null) {
        return workspace.filePath === candidate.filePath;
      }

      return workspace.id === candidate.workspaceId;
    }) as Workspace | undefined;

    const { score, repairedFootnoteReferences } =
      SaveService.LoadScoreFromJsonWithRepairs(JSON.parse(candidate.score));

    if (existingWorkspace != null) {
      const previousState = {
        isRecovered: existingWorkspace.isRecovered,
        hasUnsavedChanges: existingWorkspace.hasUnsavedChanges,
        sourceMtimeMs: existingWorkspace.sourceMtimeMs,
        sourceSize: existingWorkspace.sourceSize,
        score: existingWorkspace.score,
      };
      Object.assign(existingWorkspace, {
        isRecovered: true,
        hasUnsavedChanges:
          candidate.hasUnsavedChanges || repairedFootnoteReferences,
        sourceMtimeMs: candidate.sourceMtimeMs,
        sourceSize: candidate.sourceSize,
        score,
      });
      // Keep the open document usable when its recovered score cannot lay out.
      selectWorkspaceOrRestore(existingWorkspace, () =>
        Object.assign(existingWorkspace, previousState),
      );
      selectedElement.value = null;
      return existingWorkspace;
    }

    const workspace = new Workspace();
    workspace.id = candidate.workspaceId;
    workspace.filePath = candidate.filePath;
    workspace.tempFileName = candidate.tempFileName;
    workspace.hasUnsavedChanges =
      candidate.hasUnsavedChanges || repairedFootnoteReferences;
    workspace.isRecovered = true;
    workspace.sourceMtimeMs = candidate.sourceMtimeMs;
    workspace.sourceSize = candidate.sourceSize;
    workspace.score = score;

    addAndSelectWorkspace(workspace);
    selectedElement.value = null;
    return workspace;
  } catch (error) {
    showOpenFailedToast(error);
    return null;
  }
}

async function recoverSelectedRecoveryCandidates(candidateIds: string[]) {
  const selectedCandidates = recoveryCandidates.value.filter((candidate) =>
    candidateIds.includes(candidate.recoveryId),
  );
  const siblingRecoveryIds = getRecoveryCandidateSiblingRecoveryIds(
    recoveryCandidates.value,
    candidateIds,
  );
  const selectedRecoveryIdSet = new Set(candidateIds);
  const discardedSiblingRecoveryIdSet = new Set<string>();

  for (const candidate of selectedCandidates) {
    openRecoveryCandidate(candidate);
  }

  if (siblingRecoveryIds.length > 0) {
    const result =
      await ipcService.discardRecoverySnapshots(siblingRecoveryIds);

    if (!result.success) {
      showReplyErrorToast(
        t(($) => $.toast.editor.recoveryDiscardFailed, { ns: 'toast' }),
        result,
        t(($) => $.toast.editor.recoveryDiscardFailedDescription, {
          ns: 'toast',
        }),
      );
    } else {
      siblingRecoveryIds.forEach((recoveryId) =>
        discardedSiblingRecoveryIdSet.add(recoveryId),
      );
    }
  }

  recoveryCandidates.value = recoveryCandidates.value.filter(
    (candidate) =>
      !selectedRecoveryIdSet.has(candidate.recoveryId) &&
      !discardedSiblingRecoveryIdSet.has(candidate.recoveryId),
  );
  recoveryDialogIsOpen.value = recoveryCandidates.value.length > 0;
}

async function discardSelectedRecoveryCandidates(candidateIds: string[]) {
  const selectedCandidateIds = getRecoveryCandidateGroupRecoveryIds(
    recoveryCandidates.value,
    candidateIds,
  );

  if (selectedCandidateIds.length > 0) {
    const result =
      await ipcService.discardRecoverySnapshots(selectedCandidateIds);

    if (!result.success) {
      showReplyErrorToast(
        t(($) => $.toast.editor.recoveryDiscardFailed, { ns: 'toast' }),
        result,
        t(($) => $.toast.editor.recoveryDiscardFailedDescription, {
          ns: 'toast',
        }),
      );
      return;
    }
  }

  recoveryCandidates.value = recoveryCandidates.value.filter(
    (candidate) => !selectedCandidateIds.includes(candidate.recoveryId),
  );
  recoveryDialogIsOpen.value = recoveryCandidates.value.length > 0;
}

function decideLaterOnRecoveryCandidates() {
  recoveryDialogIsOpen.value = false;
}

function addWorkspace(workspace: Workspace) {
  // Newly opened documents inherit the last-used zoom settings.
  workspace.zoom = editorEnvironment.value.defaultZoom;
  workspace.zoomFitMode = editorEnvironment.value.defaultZoomFitMode;

  workspaces.value.push(workspace);

  const tab = {
    label: getFileName(workspace),
    key: workspace.id,
  };

  if (tabsRef.value != null) {
    tabsRef.value.addTab(tab);
  } else {
    tabs.value.push(tab);
  }
}

// Selects the workspace, which lays it out. If layout throws, the previous
// selection stays, `restore` undoes whatever the caller changed so the
// workspace can render again, and the layout error propagates.
function selectWorkspaceOrRestore(workspace: Workspace, restore: () => void) {
  const wasSelected = selectedWorkspace.value === workspace;
  try {
    selectedWorkspace.value = workspace;
  } catch (error) {
    try {
      restore();
      // The selection did not change, so lay the restored workspace back out
      // unless `restore` removed it.
      if (wasSelected && workspaces.value.includes(workspace)) {
        save();
      }
    } catch (restoreError) {
      // Report the selection failure, not this one.
      console.error(restoreError);
    }
    throw error;
  }
}

// A new workspace that cannot lay out must not stay behind as a tab that can
// never render.
function addAndSelectWorkspace(workspace: Workspace) {
  addWorkspace(workspace);
  selectWorkspaceOrRestore(workspace, () => detachWorkspace(workspace));
}

// Removes the workspace without selecting another in its place. A caller that
// detaches the selected workspace must select another one.
function detachWorkspace(workspace: Workspace) {
  disposeAutomationWorkspace(workspace);
  cancelLyricsAssignment(workspace);
  clearRecoverySnapshotTimer(workspace.id);

  const index = workspaces.value.indexOf(workspace);

  workspaces.value.splice(index, 1);

  if (tabsRef.value != null) {
    tabsRef.value.removeTab(workspace.id);
  } else {
    const tabIndex = tabs.value.findIndex((tab) => tab.key === workspace.id);

    if (tabIndex >= 0) {
      tabs.value.splice(tabIndex, 1);
    }
  }

  return index;
}

function removeWorkspace(workspace: Workspace) {
  const index = detachWorkspace(workspace);

  if (selectedWorkspace.value === workspace) {
    if (workspaces.value.length > 0) {
      selectedWorkspace.value = workspaces.value[
        Math.min(index, workspaces.value.length - 1)
      ] as Workspace;
    } else {
      // TODO support closing all workspaces
      onFileMenuNewScore();
    }
  }
}

function onTabClosed(tab: Tab) {
  const workspace = workspaces.value.find((x) => x.id === tab.key) as Workspace;

  if (workspace) {
    // If the workspace is still in our list, then call closeWorkspace.
    // closeWorkspace will decide whether to remove the tab and will
    // explicitly call removeTab. Returning false tells the tab component
    // to not close the tab, so that we can take care of it manually.
    closeWorkspace(workspace);
    return false;
  } else {
    // If we got here, the workspace was already removed by closeWorkspace.
    // We allow the tab component to close the tab by returning true.
    return true;
  }
}

function selectWorkspaceTab(direction: WorkspaceTabNavigationDirection) {
  if (dialogOpen.value || !canNavigateWorkspaceTabs.value) {
    return;
  }

  const currentIndex = tabs.value.findIndex(
    (tab) => tab.key === selectedWorkspace.value.id,
  );

  if (currentIndex < 0) {
    return;
  }

  const offset = direction === 'previous' ? -1 : 1;
  const nextIndex =
    (currentIndex + offset + tabs.value.length) % tabs.value.length;
  const nextTab = tabs.value[nextIndex];
  const nextWorkspace = workspaces.value.find(
    (workspace) => workspace.id === nextTab?.key,
  ) as Workspace | undefined;

  if (nextWorkspace != null) {
    selectedWorkspace.value = nextWorkspace;
  }
}

function selectContextMenuWorkspace(_event: PointerEvent, tab: Tab) {
  contextMenuWorkspaceId.value = tab.key;
}

function resetContextMenuWorkspace() {
  contextMenuWorkspaceId.value = null;
}

function onWorkspaceTabContextMenu(event: PointerEvent) {
  if (contextMenuWorkspaceId.value == null) {
    event.preventDefault();
  }
}

function isEditableContextMenuTarget(event: MouseEvent) {
  // True when the right-click landed inside editable text (a lyric, text box,
  // rich text box, header, or footer), where the native context menu should be
  // used instead of the score menu.
  const target = event.target;
  const element =
    target instanceof Element
      ? target
      : target instanceof Node
        ? target.parentElement
        : null;

  return (
    element != null &&
    ((element instanceof HTMLElement && element.isContentEditable) ||
      element.closest(
        'input, textarea, [contenteditable="true"], [contenteditable="plaintext-only"]',
      ) != null)
  );
}

function onScoreElementContextMenu(element: ScoreElement) {
  scoreContextMenuTarget.value = element;

  // Select the right-clicked element unless it is already part of the current
  // selection, so the menu actions operate on it. The selectedElement setter
  // clears any active range and clears the lyrics selection.
  if (!isSelected(element)) {
    selectedElement.value = element;
  }
}

function resetScoreContextMenu(event: MouseEvent) {
  scoreContextMenuTarget.value = null;
  scoreMenuPointerDownInside.value = false;

  const target =
    event.target instanceof Element
      ? event.target.closest('.footnote-label, .neanes-footnote')
      : null;
  contextMenuFootnoteId.value =
    target?.getAttribute('data-footnote-id') ?? null;
  if (contextMenuFootnoteId.value !== null) {
    scoreContextMenuTarget.value =
      orderedFootnotes(score.value).find(
        ({ footnote }) => footnote.id === contextMenuFootnoteId.value,
      )?.reference ?? null;
  }

  // Right-clicks inside editable text keep the native context menu: stop the
  // event in the capture phase so reka's trigger on .page-background never opens
  // the score menu, and do NOT preventDefault so the browser's own menu shows.
  if (
    contextMenuFootnoteId.value === null &&
    isEditableContextMenuTarget(event)
  ) {
    event.stopImmediatePropagation();
  }
}

function onScoreContextMenu(event: MouseEvent) {
  // Suppress the score menu on empty canvas (a right-click that was not on an
  // element). Editable-text right-clicks are handled in the capture phase above
  // and never reach here.
  if (scoreContextMenuTarget.value == null) {
    event.preventDefault();
  }
}

function onScoreContextMenuOpenChange(open: boolean) {
  if (!open) {
    scoreContextMenuTarget.value = null;
    contextMenuFootnoteId.value = null;
    scoreMenuPointerDownInside.value = false;
  }
}

function onScoreMenuCloseAutoFocus(event: Event) {
  if (
    selectedWorkspace.value.activeFootnoteId !== null &&
    selectedRichTextBoxElement.value !== null
  ) {
    event.preventDefault();
  }
}

function onScoreMenuContentPointerDown() {
  scoreMenuPointerDownInside.value = true;
}

function onScoreMenuContentPointerUp(event: PointerEvent) {
  // The right-click that opens the menu finishes with a pointerup over the
  // item under the cursor. Because that gesture's pointerdown happened outside
  // the menu, reka's MenuItem treats the release as a click and fires the first
  // item (Cut). Swallow a release whose press did not start inside the menu;
  // genuine clicks press down on the item first, so they are unaffected.
  if (!scoreMenuPointerDownInside.value) {
    event.preventDefault();
  }
  scoreMenuPointerDownInside.value = false;
}

const contextMenuNote = computed(() => {
  return getContextMenuTargetForHomogeneousSelection(isSyllableElement);
});

const contextMenuFootnoteAnchor = computed(() =>
  getContextMenuTargetForHomogeneousSelection(
    (element): element is FootnoteAnchorElement =>
      element instanceof FootnoteAnchorElement,
  ),
);

const contextMenuMartyria = computed(() => {
  return getContextMenuTargetForHomogeneousSelection(isMartyriaElement);
});

const contextMenuModeKey = computed(() => {
  return getContextMenuTargetForHomogeneousSelection(isModeKeyElement);
});

const contextMenuImageBox = computed(() => {
  return getContextMenuTargetForHomogeneousSelection(isImageBoxElement);
});

function getContextMenuSelectedElements() {
  const element = scoreContextMenuTarget.value;

  if (element == null) {
    return [];
  }

  if (selectionRange.value != null && isSelected(element)) {
    return getSelectedElements();
  }

  return [element];
}

function getContextMenuSelectedNoteElements() {
  const selectedElements = getContextMenuSelectedElements();

  if (
    selectedElements.length < 2 ||
    !selectedElements.every(isSyllableElement)
  ) {
    return [];
  }

  return selectedElements;
}

function getContextMenuTargetForHomogeneousSelection<T extends ScoreElement>(
  predicate: (element: ScoreElement) => element is T,
) {
  const element = scoreContextMenuTarget.value;

  if (element == null || !predicate(element)) {
    return null;
  }

  const selectedElements = getContextMenuSelectedElements();

  return selectedElements.length > 0 && selectedElements.every(predicate)
    ? element
    : null;
}

const contextMenuHasElementProperties = computed(
  () =>
    contextMenuMartyria.value != null ||
    contextMenuModeKey.value != null ||
    contextMenuImageBox.value != null,
);

const canSaveContextMenuSelectionAsCombo = computed(
  () => getContextMenuSelectedNoteElements().length >= 2,
);

function openContextMenuPositioning(element: NoteElement) {
  // Make sure the dialog targets the right-clicked note (it reads the
  // selected element), then open it as the Properties pane button does.
  selectedElement.value = element;
  openSyllablePositioningDialog();
}

function saveContextMenuSelectionAsCombo() {
  const selectedElements = getContextMenuSelectedNoteElements();

  if (selectedElements.length < 2) {
    return;
  }

  addUserNeumeCombination(selectedElements);
}

function openContextMenuChangeKey(element: ModeKeyElement) {
  // Make sure the dialog targets the right-clicked mode key (it reads the
  // selected element), then open it as the Properties pane button does.
  selectedElement.value = element;
  openModeKeyDialog();
}

function closeContextMenuWorkspaces(disposition: CloseWorkspacesDisposition) {
  if (contextMenuWorkspaceId.value == null) {
    return;
  }

  void onCloseWorkspaces({
    disposition,
    workspaceId: contextMenuWorkspaceId.value,
  });
}

function renderTabLabel(tab: Tab) {
  const workspace = workspaces.value.find((x) => x.id === tab.key) as Workspace;

  return workspace ? getFileName(workspace) : '';
}
</script>

<template>
  <div class="editor">
    <div
      v-if="isBrowser"
      ref="browserPrintWarning"
      class="browser-print-warning"
      hidden
    />
    <div v-if="isLoading" class="loading-overlay">
      <Spinner class="size-16" />
    </div>
    <FileMenuBar
      v-if="showFileMenuBar"
      class="no-print"
      :can-copy-element-link="canCopyElementLink"
      :can-insert-bar="canInsertBar"
      :can-insert-bar-before="canInsertBarBefore"
      :can-navigate-workspace-tabs="canNavigateWorkspaceTabs"
      :pane-visibility="paneVisibility"
      :show-developer-panels="showDeveloperPanels"
      :status-bar-visible="statusBarIsVisible"
      :measures-visible="measuresAreVisible"
      :unprinted-bars-visible="unprintedBarsAreVisible"
      :zoom="zoom"
      :zoom-fit-mode="zoomFitMode"
    />
    <ToolbarMain
      :can-insert-page-break="isMainStaff"
      :entry-mode="entryMode"
      :zoom="zoom"
      :zoom-fit-mode="zoomFitMode"
      :audio-state="audioService.state"
      :audio-options="audioOptions"
      :playback-time="selectedWorkspace.playbackTime"
      :playback-bpm="selectedWorkspace.playbackBpm"
      :neume-keyboard="neumeKeyboard"
      :can-undo="canUndo"
      :can-redo="canRedo"
      :bar-style-preset="score.pageSetup.barStylePreset"
      :bar-marks-measures="barMarksMeasures"
      :selected-bar-type="selectedBarType"
      @toggle-bar="toggleBar"
      @toggle-bar-before="toggleBarBeforeSelection"
      @select-bar-type="setBarType"
      @new-score="onFileMenuNewScore"
      @open-score="onClickOpenScore"
      @save-score="onFileMenuSave"
      @print-score="onClickPrintScore"
      @cut="onFileMenuCut"
      @copy="onFileMenuCopy"
      @paste="onFileMenuPaste"
      @undo="onFileMenuUndo"
      @redo="onFileMenuRedo"
      @update:zoom="updateZoom"
      @update:zoom-fit-mode="updateZoomFitMode"
      @update:audio-options-speed="updateAudioOptionsSpeed"
      @add-auto-martyria="addAutoMartyria"
      @update:entry-mode="updateEntryMode"
      @toggle-page-break="togglePageBreak"
      @toggle-line-break="toggleLineBreak($event)"
      @add-tempo="addTempo"
      @add-alternate-line="onFileMenuInsertAlternateLine"
      @add-annotation="onFileMenuInsertAnnotation"
      @add-drop-cap="addDropCap(false)"
      @add-mode-key="onFileMenuInsertModeKey"
      @add-text-box="onFileMenuInsertTextBox"
      @add-text-box-rich="onFileMenuInsertRichTextBox"
      @add-image="onClickAddImage"
      @delete-selected-element="deleteSelectedElement"
      @click="selectedLyrics = null"
      @play-audio="playAudio"
      @open-page-setup="onFileMenuPageSetup"
      @find="onFileMenuFind"
      @open-playback-settings="openPlaybackSettingsDialog"
    />
    <div class="content">
      <WorkspaceDockLayout
        :developer-pane-enabled="showDeveloperPanels"
        :pane-visibility="paneVisibility"
        :pane-layout="editorEnvironment.paneLayout"
        :layout-reset-counter="layoutResetCounter"
        @pane-visibility-change="onPaneVisibilityChange"
        @layout-change="onPaneLayoutChange"
      >
        <template #neume-selector>
          <NeumeSelector
            class="neume-selector"
            :page-setup="score.pageSetup"
            :neume-keyboard="neumeKeyboard"
            @select-quantitative-neume="addQuantitativeNeume"
          />
        </template>

        <template #common-combos>
          <NeumeComboSelector
            class="neume-combo-selector"
            :page-setup="score.pageSetup"
            @select-neume-combo="addNeumeCombination"
          />
        </template>

        <template #properties>
          <PropertiesPane
            :can-keep-with-next="canSelectedElementKeepWithNext"
            :context="inspectorContext"
            :fonts="fonts"
            :inner-neume="toolbarInnerNeume"
            :open-sections="propertiesPaneOpenSections"
            :page-setup="score.pageSetup"
            :paragraph-styles="score.paragraphStyles"
            :initial-martyria-styles="score.initialMartyriaStyles"
            :default-initial-martyria-style-id="
              score.defaultInitialMartyriaStyleId
            "
            @update:annotation="updateAnnotation"
            @update:text-box="updateTextBox"
            @update:rich-text-box="updateRichTextBox"
            @update:drop-cap="updateDropCap"
            @update:image-box="updateImageBox"
            @update:lyrics="updateNoteAndSave"
            @update:mode-key="updateModeKey"
            @update:neume="updateNoteAndSave"
            @update:martyria="updateMartyria"
            @update:open-sections="propertiesPaneOpenSections = $event"
            @update:tempo="updateTempo"
            @open-initial-martyria-style-dialog="openInitialMartyriaStyleDialog"
            @open-rich-text-mode-key-dialog="openRichTextModeKeyEditDialog"
            @open-paragraph-styles-dialog="openParagraphStylesDialog"
          />
        </template>

        <template #lyrics>
          <LyricsPane
            :context-label="activeLyricsLabel"
            :locked="lyricsLocked"
            :lyrics="lyrics"
            @activate-staff-lyrics="
              selectedElement = null;
              selectedLyrics = null;
            "
            @update:locked="updateLyricsLocked"
            @update:lyrics="updateStaffLyrics"
            @assign-accepts-lyrics="assignAcceptsLyricsFromCurrentLyrics"
          />
        </template>

        <template #developer>
          <DeveloperPane
            :generated-item-groups="developerPaneGeneratedItemGroups"
            :inspector-rows="developerInspectorRows"
            :line-diagnostics="selectedLineDiagnostics"
            :open-sections="developerPaneOpenSections"
            :selected-element="developerSelectedElement"
            :show-missing-diagnostics-notice="
              developerPaneHasMissingDiagnostics
            "
            :toggles="{
              overlaysEnabled,
              printOverlays,
              showAdjustmentRatios,
              showAnonymousBoxes,
              showCollisionRegions,
              showGuides,
              showGlueWidths,
              showInkBoundingBoxes,
              showLyricBaselines,
              showLyricBoundingBoxes,
              showElementBoxes,
              showNeumeBoundingBoxes,
            }"
            @reload-diagnostics="reloadDeveloperPaneDiagnostics"
            @update:open-sections="developerPaneOpenSections = $event"
            @update:toggle="updateDeveloperToggle"
          />
        </template>

        <template #center>
          <div class="page-container chrome-paper-canvas">
            <div ref="workspaceTabStripRef" class="workspace-tab-strip-host">
              <ContextMenu>
                <ContextMenuTrigger
                  as="div"
                  @contextmenu.capture="resetContextMenuWorkspace"
                  @contextmenu="onWorkspaceTabContextMenu"
                >
                  <!-- @vue-ignore -->
                  <Vue3TabsChrome
                    ref="tabsRef"
                    v-model="selectedWorkspaceId"
                    class="workspace-tab-container"
                    :tabs="tabs"
                    :gap="0"
                    :on-close="onTabClosed"
                    :render-label="renderTabLabel"
                    @contextmenu="selectContextMenuWorkspace"
                  >
                    <template #after>
                      <button
                        class="workspace-tab-new-button"
                        type="button"
                        @click="onFileMenuNewScore"
                      >
                        +
                      </button>
                    </template>
                  </Vue3TabsChrome>
                </ContextMenuTrigger>
                <ContextMenuContent class="chrome-menu">
                  <ContextMenuItem
                    @select="
                      closeContextMenuWorkspaces(
                        CloseWorkspacesDisposition.SELF,
                      )
                    "
                  >
                    <PhX />
                    {{ $t(($) => $.menu.tab.close, { ns: 'menu' }) }}
                  </ContextMenuItem>
                  <ContextMenuItem
                    @select="
                      closeContextMenuWorkspaces(
                        CloseWorkspacesDisposition.OTHERS,
                      )
                    "
                  >
                    <PhXCircle />
                    {{ $t(($) => $.menu.tab.closeOthers, { ns: 'menu' }) }}
                  </ContextMenuItem>
                  <ContextMenuItem
                    @select="
                      closeContextMenuWorkspaces(
                        CloseWorkspacesDisposition.LEFT,
                      )
                    "
                  >
                    <PhArrowLineLeft />
                    {{ $t(($) => $.menu.tab.closeToTheLeft, { ns: 'menu' }) }}
                  </ContextMenuItem>
                  <ContextMenuItem
                    @select="
                      closeContextMenuWorkspaces(
                        CloseWorkspacesDisposition.RIGHT,
                      )
                    "
                  >
                    <PhArrowLineRight />
                    {{ $t(($) => $.menu.tab.closeToTheRight, { ns: 'menu' }) }}
                  </ContextMenuItem>
                </ContextMenuContent>
              </ContextMenu>
            </div>
            <SearchText
              v-if="searchTextPanelIsOpen"
              ref="searchTextRef"
              v-model:query="searchTextQuery"
              @search="onSearchText"
              @close="searchTextPanelIsOpen = false"
            />
            <ContextMenu @update:open="onScoreContextMenuOpenChange">
              <ContextMenuTrigger
                as-child
                class="select-auto"
                @contextmenu.capture="resetScoreContextMenu"
                @contextmenu="onScoreContextMenu"
              >
                <div
                  ref="pageBackgroundRef"
                  class="page-background chrome-paper-canvas"
                  @scroll="throttled.onScroll"
                  @wheel="onPageBackgroundWheel"
                >
                  <div
                    v-for="(page, pageIndex) in pages"
                    :key="`page-${pageIndex}`"
                    ref="pagesRef"
                    v-observe-visibility="{
                      callback: (isVisible: boolean) =>
                        updatePageVisibility(page, isVisible),
                      intersection: pageVisibilityIntersection,
                    }"
                    class="page"
                    :style="getPageStyle(page)"
                    :class="{ print: printMode }"
                    @mousedown.capture="onPageMouseDown"
                    @click.self="onPageBackgroundClick"
                  >
                    <ScorePageContent
                      v-if="page.isVisible || printMode"
                      ref="scorePageContents"
                      :score="score"
                      :page="page"
                      :page-index="pageIndex"
                      :workspace-id="selectedWorkspace.id"
                      :metadata="getTokenMetadata(pageIndex)"
                      :is-chapter-opening="
                        runningMarkerPageMetadata[pageIndex]
                          ?.isChapterOpening ?? false
                      "
                      :fonts="fonts"
                      :editor-language="ckeditorLanguage"
                      :zoom="zoom"
                      :print-mode="printMode"
                      :interaction="pageInteraction"
                      :settled-text-boxes="settleFootnoteReferences"
                      :overlays="pageOverlaySettings"
                      v-on="pageHandlers"
                    >
                      <template #header-badge>
                        <Badge
                          v-if="
                            !printMode &&
                            getHeaderForPageIndex(pageIndex) ==
                              selectedHeaderFooterElement
                          "
                          variant="outline"
                          :style="
                            getHeaderFooterBadgeStyle(pageIndex, page, 'header')
                          "
                          class="pointer-events-none absolute z-20 h-auto bg-background/95 px-2 py-0.5 text-[11px]"
                        >
                          {{ getHeaderFooterBadgeLabel(pageIndex, 'header') }}
                        </Badge>
                      </template>

                      <template #footer-badge>
                        <Badge
                          v-if="
                            !printMode &&
                            getFooterForPageIndex(pageIndex) ==
                              selectedHeaderFooterElement
                          "
                          variant="outline"
                          :style="
                            getHeaderFooterBadgeStyle(pageIndex, page, 'footer')
                          "
                          class="pointer-events-none absolute z-20 h-auto bg-background/95 px-2 py-0.5 text-[11px]"
                        >
                          {{ getHeaderFooterBadgeLabel(pageIndex, 'footer') }}
                        </Badge>
                      </template>
                    </ScorePageContent>
                  </div>
                </div>
              </ContextMenuTrigger>
              <FootnoteContextMenu
                :context-menu-footnote-id="contextMenuFootnoteId"
                :context-menu-footnote-anchor="contextMenuFootnoteAnchor"
                :context-menu-martyria="contextMenuMartyria"
                :context-menu-mode-key="contextMenuModeKey"
                :context-menu-image-box="contextMenuImageBox"
                :context-menu-note="contextMenuNote"
                :can-cut-copy-selected="canCutCopySelected"
                :can-paste-selected="canPasteSelected"
                :can-select-all-elements="canSelectAllElements"
                :context-menu-has-element-properties="
                  contextMenuHasElementProperties
                "
                :can-save-context-menu-selection-as-combo="
                  canSaveContextMenuSelectionAsCombo
                "
                :is-main-staff-anchor="
                  contextMenuFootnoteAnchor !== null &&
                  score.staff.elements.includes(contextMenuFootnoteAnchor)
                "
                @close-auto-focus="onScoreMenuCloseAutoFocus"
                @pointer-down="onScoreMenuContentPointerDown"
                @pointer-up="onScoreMenuContentPointerUp"
                @footnote-properties="openFootnoteProperties"
                @cut="onCutScoreElements"
                @copy="onCopyScoreElements"
                @paste="onPasteScoreElements"
                @select-all="onSelectAllScoreElements"
                @update-martyria="updateMartyria"
                @update-mode-key="updateModeKey"
                @update-image-box="updateImageBox"
                @save-combo="saveContextMenuSelectionAsCombo"
                @insert-footnote="insertFootnote"
                @edit-footnote="openFootnoteFromContextMenu"
                @remove-footnote="removeFootnote"
                @positioning="openContextMenuPositioning"
                @change-key="openContextMenuChangeKey"
                @show-properties="setPaneVisibility('properties', true)"
              />
            </ContextMenu>
          </div>
        </template>
      </WorkspaceDockLayout>
    </div>
    <div
      v-if="
        inspectorContext.kind === 'neume' ||
        inspectorContext.kind === 'martyria' ||
        inspectorContext.kind === 'mode-key' ||
        inspectorContext.kind === 'lyrics' ||
        inspectorContext.kind === 'text-box' ||
        inspectorContext.kind === 'rich-text-box' ||
        inspectorContext.kind === 'annotation' ||
        inspectorContext.kind === 'drop-cap'
      "
      class="contextual-toolbar-panel flex-none w-full min-w-0"
    >
      <template v-if="inspectorContext.kind === 'neume'">
        <ToolbarNeume
          :key="`toolbar-neume-${selectedWorkspace.id}-${inspectorContext.element.id}`"
          :element="inspectorContext.element"
          :page-setup="score.pageSetup"
          :neume-keyboard="neumeKeyboard"
          :inner-neume="toolbarInnerNeume"
          @update="updateNoteAndSave(inspectorContext.element, $event)"
          @update:inner-neume="toolbarInnerNeume = $event"
          @update:accidental="setAccidental(inspectorContext.element, $event)"
          @update:secondary-accidental="
            setSecondaryAccidental(inspectorContext.element, $event)
          "
          @update:tertiary-accidental="
            setTertiaryAccidental(inspectorContext.element, $event)
          "
          @update:fthora="setFthoraNote(inspectorContext.element, $event)"
          @update:secondary-fthora="
            setSecondaryFthora(inspectorContext.element, $event)
          "
          @update:tertiary-fthora="
            setTertiaryFthora(inspectorContext.element, $event)
          "
          @update:gorgon="setGorgon(inspectorContext.element, $event)"
          @update:secondary-gorgon="
            setSecondaryGorgon(inspectorContext.element, $event)
          "
          @update:klasma="setKlasma(inspectorContext.element)"
          @update:time="setTimeNeume(inspectorContext.element, $event)"
          @update:expression="
            setVocalExpression(inspectorContext.element, $event)
          "
          @update:measure-number="
            setMeasureNumber(inspectorContext.element, $event)
          "
          @update:ison="setIson(inspectorContext.element, $event)"
          @update:tie="setTie(inspectorContext.element, $event)"
          @open-syllable-positioning-dialog="openSyllablePositioningDialog"
        />
      </template>
      <template v-else-if="inspectorContext.kind === 'martyria'">
        <ToolbarMartyria
          :element="inspectorContext.element"
          :page-setup="score.pageSetup"
          :neume-keyboard="neumeKeyboard"
          :inner-neume="toolbarInnerNeume"
          :layout-revision="toolbarMartyriaLayoutRevision"
          @update="updateMartyria(inspectorContext.element, $event)"
          @update:inner-neume="toolbarInnerNeume = $event"
          @update:fthora="setFthoraMartyria(inspectorContext.element, $event)"
          @update:tempo-left="
            setMartyriaTempoLeft(inspectorContext.element, $event)
          "
          @update:tempo="setMartyriaTempo(inspectorContext.element, $event)"
          @update:tempo-right="
            setMartyriaTempoRight(inspectorContext.element, $event)
          "
          @update:quantitative-neume="
            setMartyriaQuantitativeNeume(inspectorContext.element, $event)
          "
        />
      </template>
      <template v-else-if="inspectorContext.kind === 'mode-key'">
        <ToolbarModeKey
          :element="inspectorContext.element"
          :page-setup="score.pageSetup"
          :paragraph-styles="score.paragraphStyles"
          :initial-martyria-styles="score.initialMartyriaStyles"
          :default-initial-martyria-style-id="
            score.defaultInitialMartyriaStyleId
          "
          @update="updateModeKey(inspectorContext.element, $event)"
          @update:tempo="setModeKeyTempo(inspectorContext.element, $event)"
          @open-mode-key-dialog="openModeKeyDialog"
        />
      </template>
      <template v-else-if="inspectorContext.kind === 'lyrics'">
        <ToolbarLyrics
          :element="inspectorContext.element"
          :fonts="fonts"
          :paragraph-styles="score.paragraphStyles"
          @update="updateNoteAndSave(inspectorContext.element, $event)"
          @insert:special-character="insertSpecialCharacter"
        />
      </template>
      <template v-else-if="inspectorContext.kind === 'text-box'">
        <ToolbarTextBox
          :element="inspectorContext.element"
          :fonts="fonts"
          :paragraph-styles="score.paragraphStyles"
          @update="updateTextBox(inspectorContext.element, $event)"
          @insert:gorthmikon="insertGorthmikon"
          @insert:pelastikon="insertPelastikon"
        />
      </template>
      <template v-else-if="inspectorContext.kind === 'rich-text-box'">
        <RichTextToolbar
          :element="inspectorContext.element"
          :page-setup="score.pageSetup"
          :fonts="fonts"
          :paragraph-styles="score.paragraphStyles"
          :fallback-paragraph-style="
            inspectorContext.element.inline
              ? resolvedDefaultLyricsStyle
              : resolvedDefaultParagraphStyle
          "
          @open-mode-key-dialog="openRichTextModeKeyInsertDialog"
        />
      </template>
      <template v-else-if="inspectorContext.kind === 'annotation'">
        <RichTextToolbar
          :element="inspectorContext.element"
          :page-setup="score.pageSetup"
          :fonts="fonts"
          :paragraph-styles="score.paragraphStyles"
          :fallback-paragraph-style="resolvedAnnotationStyle"
        />
      </template>
      <template v-else-if="inspectorContext.kind === 'drop-cap'">
        <ToolbarDropCap
          :element="inspectorContext.element"
          :fonts="fonts"
          :paragraph-styles="score.paragraphStyles"
          @update="updateDropCap(inspectorContext.element, $event)"
        />
      </template>
    </div>
    <div
      v-if="statusBarIsVisible"
      class="status-bar flex w-full flex-none items-center gap-2 chrome-toolbar-surface p-1"
    >
      <ButtonGroup>
        <ButtonGroupText data-slot="button-group-text">
          {{
            $t(($) => $.toolbar.status.pageNumber, {
              ns: 'toolbar',
              currentPageNumber: statusPageNumber,
              pageCount: statusPageCount,
            })
          }}
        </ButtonGroupText>
        <ButtonGroupText data-slot="button-group-text">
          {{
            $t(($) => $.toolbar.status.section, {
              ns: 'toolbar',
              sectionNumber: statusSectionNumber,
              sectionCount: statusSectionCount,
            })
          }}
        </ButtonGroupText>
      </ButtonGroup>
      <ButtonGroup>
        <ButtonGroupText
          v-if="statusInsertionSlotLabel !== null"
          data-slot="button-group-text"
        >
          {{ statusInsertionSlotLabel }}
        </ButtonGroupText>
        <template v-else>
          <ButtonGroupText data-slot="button-group-text">
            {{
              $t(($) => $.toolbar.status.line, {
                ns: 'toolbar',
                lineNumber: statusLinePosition.lineNumber,
                lineCount: statusLinePosition.lineCount,
              })
            }}
          </ButtonGroupText>
          <ButtonGroupText data-slot="button-group-text">
            {{
              $t(($) => $.toolbar.status.column, {
                ns: 'toolbar',
                columnNumber: statusColumnPosition.columnNumber,
                columnCount: statusColumnPosition.columnCount,
              })
            }}
          </ButtonGroupText>
          <ButtonGroupText
            v-if="statusMeasureLabel != null"
            data-slot="button-group-text"
          >
            {{ statusMeasureLabel }}
          </ButtonGroupText>
        </template>
        <ButtonGroupText
          v-if="statusNeumeNoteDisplay"
          data-slot="button-group-text"
        >
          {{ statusNeumeNoteDisplay }}
        </ButtonGroupText>
      </ButtonGroup>
      <ButtonGroup v-if="measureWarningAnchors.length > 0">
        <Button
          variant="outline"
          size="sm"
          class="measure-warning-count"
          :title="
            $t(($) => $.toolbar.status.nextMeasureWarning, { ns: 'toolbar' })
          "
          @click="goToNextMeasureWarning"
        >
          <PhWarning weight="fill" class="measure-warning-icon" />
          {{
            $t(($) => $.toolbar.status.measureWarnings, {
              ns: 'toolbar',
              count: measureWarningAnchors.length,
            })
          }}
        </Button>
      </ButtonGroup>
    </div>
    <FootnotePropertiesDialog
      v-if="footnotePropertiesDialogIsOpen && editedFootnote !== undefined"
      v-model:open="footnotePropertiesDialogIsOpen"
      :footnote="editedFootnote.footnote"
      :surrounding-elements="footnotePreviewNeighbors"
      :line-elements="footnotePreviewLineElements"
      :anchor="
        editedFootnote.reference instanceof FootnoteAnchorElement
          ? editedFootnote.reference
          : null
      "
      :page-setup="score.pageSetup"
      :paragraph-styles="score.paragraphStyles"
      :automatic-marker="editedFootnote.automaticMarker"
      :rich-text-reference="
        editedFootnote.reference instanceof RichTextBoxElement
      "
      @update="updateFootnoteMarker"
    />
    <ModeKeyDialog
      v-if="modeKeyDialogIsOpen && modeKeyDialogElement != null"
      v-model:open="modeKeyDialogIsOpen"
      :element="modeKeyDialogElement"
      :page-setup="score.pageSetup"
      :paragraph-styles="score.paragraphStyles"
      :initial-martyria-styles="score.initialMartyriaStyles"
      :default-initial-martyria-style-id="score.defaultInitialMartyriaStyleId"
      @update="applyModeKeyDialogTemplate"
      @update:use-optional-diatonic-fthoras="
        updatePageSetupUseOptionalDiatonicFthoras($event)
      "
    />
    <SyllablePositioningDialog
      v-if="syllablePositioningDialogIsOpen"
      v-model:open="syllablePositioningDialogIsOpen"
      :element="selectedElement as NoteElement"
      :previous-element="previousElementOnLine ?? undefined"
      :next-element="nextElementOnLine ?? undefined"
      :page-setup="score.pageSetup"
      @update="updateNoteAndSave(selectedElement as NoteElement, $event)"
    />
    <PlaybackSettingsDialog
      v-if="playbackSettingsDialogIsOpen"
      v-model:open="playbackSettingsDialogIsOpen"
      :options="audioOptions"
      @update:options="updatePlaybackOptions"
      @play-test-tone="playTestTone"
    />
    <EditorPreferencesDialog
      v-if="editorPreferencesDialogIsOpen"
      v-model:open="editorPreferencesDialogIsOpen"
      :options="editorPreferences"
      :page-setup="score.pageSetup"
      @update="updateEditorPreferences"
    />
    <AboutDialog v-if="aboutDialogIsOpen" v-model:open="aboutDialogIsOpen" />
    <McpSetupDialog
      v-if="mcpSetupDialogIsOpen"
      v-model:open="mcpSetupDialogIsOpen"
    />
    <RecoveryDialog
      v-if="recoveryDialogIsOpen"
      v-model:open="recoveryDialogIsOpen"
      :candidates="recoveryCandidates"
      @recover-selected="recoverSelectedRecoveryCandidates"
      @discard-selected="discardSelectedRecoveryCandidates"
      @decide-later="decideLaterOnRecoveryCandidates"
    />
    <PageSetupDialog
      v-if="pageSetupDialogIsOpen"
      v-model:open="pageSetupDialogIsOpen"
      :page-setup="score.pageSetup"
      :paragraph-styles="score.paragraphStyles"
      :fonts="fonts"
      @update="updatePageSetupFromDialog($event)"
    />
    <component :is="'style'">{{ richTextParagraphStyleCss }}</component>
    <ParagraphStylesDialog
      v-if="paragraphStylesDialogIsOpen"
      v-model:open="paragraphStylesDialogIsOpen"
      :paragraph-styles="score.paragraphStyles"
      :initial-selected-style-id="paragraphStylesDialogSelectedStyleId"
      :fonts="fonts"
      @update="updateParagraphStyles($event)"
    />
    <InitialMartyriaStylesDialog
      v-if="initialMartyriaStylesDialogIsOpen"
      v-model:open="initialMartyriaStylesDialogIsOpen"
      :styles="score.initialMartyriaStyles"
      :default-style-id="score.defaultInitialMartyriaStyleId"
      :paragraph-styles="score.paragraphStyles"
      :page-setup="score.pageSetup"
      :usage-counts="initialMartyriaStyleUsage.counts"
      :default-usage-count="initialMartyriaStyleUsage.defaultCount"
      :initial-style-id="initialMartyriaStylesDialogStyleId"
      @confirm="confirmInitialMartyriaStyles($event)"
    />
    <DocumentPropertiesDialog
      v-if="documentPropertiesDialogIsOpen"
      v-model:open="documentPropertiesDialogIsOpen"
      :document-properties="score.documentProperties"
      @update="updateDocumentProperties($event)"
    />
    <ExportDialog
      v-if="exportDialogIsOpen"
      v-model:open="exportDialogIsOpen"
      v-model:page-range="selectedWorkspace.exportPageRange"
      :loading="exportInProgress"
      :default-format="exportFormat"
      :page-count="pageCount"
      :show-item-in-folder-supported="ipcService.isShowItemInFolderSupported()"
      @export-as-png="exportAsPng"
      @export-as-music-xml="exportAsMusicXml"
      @export-as-latex="exportAsLatex"
    />
    <WorkspaceTextBoxMeasurement
      v-if="richTextBoxMeasurementRequest"
      :key="'rich-text-box-recalculation-' + richTextBoxMeasurementRequest.id"
      :workspace="richTextBoxMeasurementRequest.workspace"
      :measurement-boxes="richTextBoxMeasurementRequest.measurementBoxes"
      :fonts="fonts"
      :editor-language="ckeditorLanguage"
      @complete="richTextBoxMeasurement.complete"
      @failed="richTextBoxMeasurement.fail"
    />
    <template v-if="textBoxCalculation && !settleFootnoteReferences">
      <TextBox
        v-for="element in resizableTextBoxElements"
        :key="element.id!"
        class="textBoxCalculation"
        :element="element as TextBoxElement"
        :page-setup="score.pageSetup"
        :fonts="fonts"
        @update:height="updateTextBoxHeight(element as TextBoxElement, $event)"
      />
    </template>
    <WorkspaceTextBoxMeasurement
      v-if="liveTextBoxMeasurement"
      :key="liveTextBoxMeasurement.id"
      :workspace="liveTextBoxMeasurement.workspace"
      :template-pages="liveTextBoxMeasurement.templatePages"
      :measurement-boxes="liveTextBoxMeasurement.measurementBoxes"
      :measurement-variants="liveTextBoxMeasurement.measurementVariants"
      :fonts="fonts"
      :editor-language="ckeditorLanguage"
      @complete="liveLayoutMeasurement.complete"
      @failed="liveLayoutMeasurement.fail"
    />
    <WorkspacePageMeasurement
      v-if="workspacePageMeasurement"
      :workspace="workspacePageMeasurement.workspace"
      :fonts="fonts"
      :editor-language="ckeditorLanguage"
      @ready="completePageMeasurement"
      @failed="failPageMeasurement"
    />
    <WorkspaceTextBoxMeasurement
      v-if="workspaceTextBoxMeasurement"
      :key="workspaceTextBoxMeasurement.id"
      :workspace="workspaceTextBoxMeasurement.workspace"
      :template-pages="workspaceTextBoxMeasurement.templatePages"
      :fonts="fonts"
      :editor-language="ckeditorLanguage"
      @complete="completeWorkspaceTextBoxMeasurement"
      @failed="failWorkspaceTextBoxMeasurement"
    />
  </div>
</template>

<!-- Add "scoped" attribute to limit CSS to this component only -->
<style>
@media print {
  body * {
    visibility: hidden;
    overflow: visible !important;
  }
}
</style>
<style scoped>
.measure-warning-icon {
  color: var(--chrome-paper-warning);
}

.loading-overlay {
  position: absolute;
  z-index: 45;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  background-color: rgba(0, 0, 0, 0.5);
  display: flex;
  align-items: center;
  justify-content: center;
  transition: opacity 0.3s ease;
  color: white;
}

.textBoxCalculation {
  position: absolute;
  left: -99999999px;
}

.page-container {
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100%;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
}

/*
 * vue3-tabs-chrome -> chrome tokens. The library ships compile-time hex with
 * no theming surface, so we override its compiled rules here. The tab component
 * is nested under TheEditor's scoped root, so these deep selectors match the
 * library DOM while staying local to the editor.
 */
:deep(.vue3-tabs-chrome) {
  padding: 0;
}

:deep(.vue3-tabs-chrome .tabs-main) {
  border-radius: 0;
  margin: 0;
  padding: 0.5rem 0.5rem 0.5rem 1rem;
}

:deep(.vue3-tabs-chrome .tabs-background) {
  padding: 0;
}

:deep(.vue3-tabs-chrome .tabs-background-divider) {
  display: none;
}

:deep(.vue3-tabs-chrome .tabs-background-content) {
  border-radius: 0;
  background-color: var(--chrome-tab-rest);
}

:deep(.vue3-tabs-chrome .tabs-background-before),
:deep(.vue3-tabs-chrome .tabs-background-after) {
  fill: var(--chrome-tab-rest);
}

:deep(.vue3-tabs-chrome .tabs-item:hover .tabs-background-content) {
  background-color: var(--chrome-tab-hover);
}

:deep(.vue3-tabs-chrome .tabs-item:hover .tabs-background-before),
:deep(.vue3-tabs-chrome .tabs-item:hover .tabs-background-after) {
  fill: var(--chrome-tab-hover);
}

:deep(.vue3-tabs-chrome .tabs-item) {
  border-right: 1px solid var(--chrome-tab-divider);
}

:deep(.vue3-tabs-chrome .tabs-item:last-of-type) {
  border-right: none;
}

:deep(.vue3-tabs-chrome .tabs-item.active .tabs-main) {
  background-color: transparent;
}

:deep(.vue3-tabs-chrome .tabs-item.active .tabs-background-content) {
  border-top: 1px solid var(--chrome-tab-active-border);
  background-color: var(--chrome-tab-active);
}

:deep(.vue3-tabs-chrome .tabs-item.active .tabs-background-before),
:deep(.vue3-tabs-chrome .tabs-item.active .tabs-background-after) {
  fill: var(--chrome-tab-active);
}

:deep(.vue3-tabs-chrome .tabs-item.active .tabs-close) {
  background-color: inherit;
}

:deep(.vue3-tabs-chrome .tabs-close) {
  right: 0.5rem;
}

:deep(.vue3-tabs-chrome .tabs-close-icon) {
  stroke: var(--muted-foreground);
}

:deep(.vue3-tabs-chrome .tabs-close-icon:hover) {
  stroke: var(--foreground);
  background-color: var(--chrome-tab-close-hover);
}

:deep(.vue3-tabs-chrome .tabs-after) {
  z-index: 1;
  display: inline-flex !important;
  right: auto !important;
  width: max-content !important;
  height: 100%;
  overflow: visible;
}

.workspace-tab-strip-host {
  width: 100%;
  min-width: 0;
  max-width: 100%;
  overflow: hidden;
}

.workspace-tab-container {
  width: 100%;
  min-width: 0;
  max-width: 100%;
  overflow: hidden;
  background-color: var(--chrome-tab-strip);
}

.workspace-tab-new-button {
  position: relative;
  z-index: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  min-width: 2rem;
  height: 100%;

  color: inherit;
  font-size: 1.25rem;
  font-weight: bold;
  background-color: var(--chrome-tab-new);
  border: none;
  cursor: default;
}

.workspace-tab-new-button:hover {
  background-color: var(--chrome-tab-action-hover);
}

.page-background {
  display: flex;
  flex-direction: column;
  min-width: 0;
  padding: 2rem 1rem;

  overflow: auto;
  flex: 1;
}

.page {
  margin-bottom: 20px;

  margin-left: auto;
  margin-right: auto;

  background-color: var(--chrome-paper);
  color: var(--chrome-paper-foreground);
  overflow: clip;

  position: relative;
}

.editor {
  display: flex;
  flex-direction: column;

  flex: 1;

  height: 100%;
}

.content {
  display: flex;
  position: relative;
  flex: 1;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
}

.neume-selector {
  flex: 1;
  min-height: 0;
}

.neume-combo-selector {
  flex: 1;
  min-height: 0;
  overflow: auto;
}

.mode-header {
  font-size: 1.75rem;
  text-align: center;
}

.print-only {
  display: none;
}

.browser-print-warning {
  display: none;
}

@media print {
  .editor:has(> .browser-print-warning:not([hidden]))
    > :not(.browser-print-warning) {
    display: none !important;
  }

  .browser-print-warning:not([hidden]) {
    display: block;
    visibility: visible;
  }

  .content {
    display: block;
    height: auto;
    overflow: visible;
  }

  .page,
  .page :deep(*) {
    visibility: visible;
  }

  .page-background {
    display: block;
    padding: 0;
  }

  .page-container {
    position: static !important;
    z-index: auto;
    display: block;
    width: auto !important;
    height: auto !important;
    overflow: visible;
    visibility: visible !important;
  }

  .page {
    width: auto;
    height: auto;
    margin-bottom: 0;
    padding: 0;
    break-after: page;
  }

  .workspace-tab-container,
  .workspace-tab-new-button,
  .contextual-toolbar-panel,
  .page-break,
  .line-break,
  .page-break-2,
  .line-break-2,
  .keep-with-next {
    display: none !important;
  }

  .no-print {
    display: none !important;
  }

  .print-only {
    display: block;
  }
}
</style>
