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
}

// Explicit events preserve the editor's existing mutation and focus operations.
export interface ScorePageEvents {
  selectElement: [element: ScoreElement];
  pressNeume: [element: ScoreElement];
  pressNeumeRange: [element: ScoreElement];
  selectBar: [bar: Bar];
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
