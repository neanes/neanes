import type { AppTooltipValue } from '@/components/AppTooltip.types';
import type InlineEditor from '@/customEditor';
import type { Bar } from '@/models/Bar';
import type {
  AlternateLineElement,
  AnnotationElement,
  DropCapElement,
  ModeKeyElement,
  NoteElement,
  RichTextBoxElement,
  ScoreElement,
  TextBoxElement,
} from '@/models/Element';
import type { MeasureBar } from '@/models/Neumes';
import type { Measure } from '@/services/MeasureDerivation';
import type { MeasureSpanIndex } from '@/services/MeasureFeedback';

// The caret is anchored to an element, the start of a page, or an empty footnote.
export type InsertionCaret =
  | { kind: 'element'; element: ScoreElement; after: boolean }
  | { kind: 'page'; pageNumber: number }
  | { kind: 'emptyFootnote'; footnoteId: string };

export interface ScorePageInteraction {
  isSelected(element: ScoreElement): boolean;
  isAudioSelected(element: ScoreElement): boolean;
  selectedLyrics: NoteElement | null;
  selectedHeaderFooterElement: ScoreElement | null;
  selectedAnnotationElement: AnnotationElement | null;
  selectedAlternateLineElement: AlternateLineElement | null;
  activeFootnoteId: string | null;
  // With nothing selected, the insertion caret of the active staff.
  insertionCaret: InsertionCaret | null;
  isLyricsLocked(element: ScoreElement): boolean;
  // The selected bar, highlighted where its glyph is drawn.
  selectedBar: Bar | null;
  measureFeedback: MeasureFeedbackView | null;
}

// A dashed ghost bar drawn on a note: after it, or at its split point.
export interface GhostBarView {
  inside: boolean;
  glyph: MeasureBar;
  tooltip: AppTooltipValue;
  measure: Measure;
}

// A measure warning marker drawn on a note: after it, or at its split point.
export interface BarWarningView {
  inside: boolean;
  message: string;
  // The "Fit bar to N beats" action, or null when it does not apply.
  fitLabel: string | null;
  measure: Measure;
}

// Editor-only measure feedback; never printed or exported. The maps are
// keyed by raw elements.
export interface MeasureFeedbackView {
  spans: MeasureSpanIndex;
  ghosts: ReadonlyMap<ScoreElement, GhostBarView>;
  warnings: ReadonlyMap<ScoreElement, BarWarningView>;
  // The bars to mark in a style that does not print them: all of them, or
  // only the selected one. Null when bars are printed.
  barTicks: 'all' | 'selected' | null;
}

// Explicit events preserve the editor's existing mutation and focus operations.
export interface ScorePageEvents {
  selectElement: [element: ScoreElement];
  pressNeume: [element: ScoreElement];
  pressNeumeRange: [element: ScoreElement];
  selectBar: [bar: Bar];
  // Confirms a ghost bar or moves a misplaced bar to the measure's beats.
  fitMeasureBar: [measure: Measure];
  returnToFootnoteReference: [element: ScoreElement];
  activateFootnote: [id: string];
  selectLyrics: [element: NoteElement];
  selectHeaderFooter: [element: ScoreElement];
  selectHeaderRichTextBox: [pageIndex: number];
  selectFooterRichTextBox: [pageIndex: number];
  showPropertiesPaneForRichTextNeume: [];
  onScoreElementContextMenu: [element: ScoreElement];
  openSyllablePositioningDialog: [];
  openModeKeyDialog: [];
  editModeKey: [editor: InlineEditor, modeKey: ModeKeyElement];
  focusLyrics: [element: NoteElement];
  updateLyrics: [element: NoteElement, lyrics: string];
  updateDropCapContent: [element: DropCapElement, content: string];
  updateTextBox: [element: TextBoxElement, updates: Partial<TextBoxElement>];
  blurTextBox: [];
  updateTextBoxHeight: [element: TextBoxElement, height: number];
  updateRichTextBox: [
    element: RichTextBoxElement,
    updates: Partial<RichTextBoxElement>,
  ];
  updateRichTextBoxHeight: [element: RichTextBoxElement, height: number];
  updateAnnotation: [
    element: AnnotationElement,
    updates: Partial<AnnotationElement>,
  ];
  removeAnnotation: [
    parent: NoteElement,
    annotation: AnnotationElement,
    noHistory: boolean,
  ];
  setSelectedAnnotation: [parent: ScoreElement, annotation: AnnotationElement];
  updateAlternateLine: [
    element: AlternateLineElement,
    updates: Partial<AlternateLineElement>,
  ];
  setSelectedAlternateLine: [
    parent: ScoreElement,
    element: AlternateLineElement,
  ];
  resizeImage: [size: { width: number; height: number }];
}

export type ScorePageHandlers = {
  [Event in keyof ScorePageEvents]: (...args: ScorePageEvents[Event]) => void;
};
