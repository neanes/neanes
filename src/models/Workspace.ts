import { v4 as uuidv4 } from 'uuid';
import { toRaw } from 'vue';

import { EntryMode } from '@/models/EntryMode';
import { getOwnedBar } from '@/services/BarEditing';
import { ContentChangeTracker } from '@/services/ContentChangeTracker';
import {
  createBarChangeCommands,
  createNumberedMeasureCommands,
} from '@/services/elementEditing';
import {
  CommandFactory,
  CommandService,
} from '@/services/history/CommandService';
import {
  getBarSettlements,
  getOverrideClears,
  getPendingNumberChanges,
  recordBarEdits,
} from '@/services/LegacyBars';

import type {
  AlternateLineElement,
  AnnotationElement,
  NoteElement,
  ScoreElement,
} from './Element';
import type { LyricSetup } from './LyricSetup';
import { Score } from './Score';
import type { ScoreElementSelectionRange } from './ScoreElementSelectionRange';
import { Staff } from './Staff';

export type ZoomFitMode = 'page-width' | 'text-width' | 'whole-page';

const ZOOM_MIN_BOUNDARY = 0.05;
const ZOOM_MAX_BOUNDARY = 40;
const lyricSetupCommandFactory = new CommandFactory<LyricSetup>();

function integerRange(start: number, end: number) {
  return Array.from({ length: end - start + 1 }, (_, index) => start + index);
}

function generateZoomLevels() {
  // A binary ladder around 100%, with 3:2 intermediate stops at larger sizes.
  const powersOfTwo = integerRange(-3, 5).map((exponent) => 2 ** exponent);
  const threeToTwoStops = integerRange(-1, 4).map(
    (exponent) => 1.5 * 2 ** exponent,
  );

  return [
    ZOOM_MIN_BOUNDARY,
    ...powersOfTwo,
    ...threeToTwoStops,
    ZOOM_MAX_BOUNDARY,
  ]
    .sort((a, b) => a - b)
    .filter((zoom, index, zooms) => zoom !== zooms[index - 1]);
}

function formatNumber(value: number) {
  const roundedValue = Math.round(value * 10) / 10;

  return Number.isInteger(roundedValue)
    ? roundedValue.toFixed(0)
    : roundedValue.toFixed(1);
}

export const ZOOM_LEVELS = generateZoomLevels();
export const MIN_ZOOM = ZOOM_LEVELS[0];
export const MAX_ZOOM = ZOOM_LEVELS[ZOOM_LEVELS.length - 1];

export function formatZoomPercent(zoom: number) {
  return `${formatNumber(zoom * 100)}%`;
}

export class Workspace {
  private contentChanges = new ContentChangeTracker();

  public id: string = uuidv4();
  private _score: Score = new Score();
  public filePath: string | null = null;
  public tempFileName: string = '';
  public isRecovered: boolean = false;
  public sourceMtimeMs: number | null = null;
  public sourceSize: number | null = null;
  public commandService: CommandService = new CommandService(
    this.contentChanges,
    [
      // A bar that cannot stay where an edit left it moves to where it can.
      () => createBarChangeCommands(getBarSettlements(this._score)),
      // A measure waiting for a number gets it once its beats allow one.
      () => createNumberedMeasureCommands(getPendingNumberChanges(this._score)),
      // A bar's glyph override goes once the bar style draws the same glyph.
      () => createBarChangeCommands(getOverrideClears(this._score)),
    ],
  );
  public selectedElement: ScoreElement | null = null;
  // A selected bar, by its owner: the element it follows (see getBarStop), or
  // the staff whose startBar it is. Never set together with selectedElement or
  // selectionRange.
  public selectedBarOwner: ScoreElement | Staff | null = null;
  public selectedAnnotationElement: AnnotationElement | null = null;
  public selectedAlternateLineElement: AlternateLineElement | null = null;
  public selectedHeaderFooterElement: ScoreElement | null = null;
  public selectedLyrics: NoteElement | null = null;
  public activeFootnoteId: string | null = null;
  public selectionRange: ScoreElementSelectionRange | null = null;
  // With nothing selected, inserts go to the start of the active staff
  // instead of the end. Editor state only; never saved.
  public insertAtStart: boolean = false;
  public zoom: number = 1;
  public zoomFitMode: ZoomFitMode | null = null;
  public entryMode: EntryMode = EntryMode.Auto;
  public scrollLeft: number = 0;
  public scrollTop: number = 0;
  public playbackTime: number = 0;
  public playbackBpm: number = 0;
  public exportPageRange: string = '';

  constructor() {
    this.commandService.subscribeChanges((affected) =>
      recordBarEdits(this._score, affected),
    );
  }

  public get score() {
    return this._score;
  }

  public get activeStaff() {
    return (
      this.score.footnotes.find(
        (footnote) => footnote.id === this.activeFootnoteId,
      )?.staff ?? this.score.staff
    );
  }

  /**
   * The index of the element the selected bar follows in the active staff, or
   * -1 for the bar before the first element.
   */
  public indexOfSelectedBar() {
    const owner = this.selectedBarOwner!;
    return owner instanceof Staff
      ? -1
      : this.activeStaff.elements.indexOf(owner);
  }

  /**
   * Call after an edit that can move the selected bar. One that went above the
   * next neume (see getBarSettlements) is no longer a stop, so select that
   * neume instead.
   */
  public reselectMovedBar() {
    const owner = this.selectedBarOwner;
    if (owner == null || getOwnedBar(owner) != null) {
      return;
    }
    this.selectedElement =
      this.activeStaff.elements[this.indexOfSelectedBar() + 1] ?? null;
    this.selectedBarOwner = null;
  }

  public selectContentForElement(element: ScoreElement) {
    this.activeFootnoteId =
      this.score.footnotes.find((footnote) =>
        footnote.staff.elements.includes(element),
      )?.id ?? null;
  }

  public set score(score: Score) {
    if (toRaw(this._score) !== toRaw(score)) {
      this._score = score;
      this.activeFootnoteId = null;
      this._nextId = null;
      this.contentChanges.invalidate();
      this.commandService.clearHistory();
    }
  }

  public get contentRevision() {
    return this.contentChanges.revision;
  }

  public get contentStateId() {
    return this.contentChanges.stateId;
  }

  public markContentSaved(stateId: number) {
    this.contentChanges.markSaved(stateId);
  }

  public get hasUnsavedChanges() {
    return this.contentChanges.hasUnsavedChanges;
  }

  public set hasUnsavedChanges(value: boolean) {
    this.contentChanges.hasUnsavedChanges = value;
  }

  public updateStaffLyrics(text: string, staff: Staff = this.score.staff) {
    this.commandService.execute(
      lyricSetupCommandFactory.create('update-properties', {
        target: staff.lyrics,
        newValues: { text },
      }),
      true,
    );
  }

  public updateLyricsLocked(locked: boolean, staff: Staff = this.score.staff) {
    this.commandService.execute(
      lyricSetupCommandFactory.create('update-properties', {
        target: staff.lyrics,
        newValues: { locked },
      }),
      true,
    );
  }

  private _nextId: number | null = null;

  public get nextId(): number {
    // If the next ID has never been calcualted, calculate it.
    if (this._nextId == null) {
      let maxId = 0;

      for (const element of this.score.staves.flatMap(
        (staff) => staff.elements,
      )) {
        if (element.id != null && element.id > maxId) {
          maxId = element.id;
        }
      }

      this._nextId = maxId + 1;
    }

    // return the ID and increment the next ID so we are ready for the next element
    return this._nextId++;
  }
}

export function assignMissingElementIds(
  workspace: Pick<Workspace, 'score' | 'nextId'>,
) {
  for (const staff of workspace.score.staves) {
    for (const element of staff.elements) {
      if (element.id == null) {
        element.id = workspace.nextId;
      }
    }
  }
}

export interface WorkspaceLocalStorage {
  id: string;
  score: string;
  filePath: string | null;
  tempFileName: string;
  hasUnsavedChanges: boolean;
}
