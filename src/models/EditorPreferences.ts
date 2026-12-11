import { TempoElement } from './Element';
import { TempoSign } from './Neumes';

export enum ButtonMenuMode {
  Click = 'Click',
  Hold = 'Hold',
}

export interface IEditorPreferences {
  tempoDefaults: { [key in TempoSign]?: number };
  buttonMenuMode: ButtonMenuMode;
  // Empty string means "follow the system / browser locale".
  language: string;
  showDeveloperPanels: boolean;
  overlaysEnabled: boolean;
  printOverlays: boolean;
  showGuides: boolean;
  showAdjustmentRatios: boolean;
  showAnonymousBoxes: boolean;
  showElementBoxes: boolean;
  showInkBoundingBoxes: boolean;
  showLyricBaselines: boolean;
  showLyricBoundingBoxes: boolean;
  showNeumeBoundingBoxes: boolean;
  showCollisionRegions: boolean;
  showGlueWidths: boolean;
  /** Tints the measure around the selection. */
  showCurrentMeasure: boolean;
  /** Shows measure warnings (markers and the status bar count). */
  showMeasureWarnings: boolean;
}

// Rendering preferences consumed by score pages.
export type ScoreOverlaySettings = Pick<
  IEditorPreferences,
  | 'showDeveloperPanels'
  | 'overlaysEnabled'
  | 'printOverlays'
  | 'showGuides'
  | 'showAdjustmentRatios'
  | 'showAnonymousBoxes'
  | 'showElementBoxes'
  | 'showInkBoundingBoxes'
  | 'showGlueWidths'
  | 'showLyricBaselines'
  | 'showLyricBoundingBoxes'
  | 'showNeumeBoundingBoxes'
  | 'showCollisionRegions'
>;

export class EditorPreferences implements IEditorPreferences {
  tempoDefaults: { [key in TempoSign]?: number };
  buttonMenuMode = ButtonMenuMode.Hold;
  language = '';
  showDeveloperPanels = false;
  overlaysEnabled = true;
  printOverlays = false;
  showGuides = false;
  showAdjustmentRatios = false;
  showAnonymousBoxes = false;
  showElementBoxes = false;
  showInkBoundingBoxes = false;
  showLyricBaselines = false;
  showLyricBoundingBoxes = false;
  showNeumeBoundingBoxes = false;
  showCollisionRegions = false;
  showGlueWidths = false;
  showCurrentMeasure = true;
  showMeasureWarnings = true;

  constructor() {
    this.tempoDefaults = {
      [TempoSign.VerySlow]: TempoElement.getDefaultBpm(TempoSign.VerySlow),
      [TempoSign.Slower]: TempoElement.getDefaultBpm(TempoSign.Slower),
      [TempoSign.Slow]: TempoElement.getDefaultBpm(TempoSign.Slow),
      [TempoSign.Moderate]: TempoElement.getDefaultBpm(TempoSign.Moderate),
      [TempoSign.Medium]: TempoElement.getDefaultBpm(TempoSign.Medium),
      [TempoSign.Quick]: TempoElement.getDefaultBpm(TempoSign.Quick),
      [TempoSign.Quicker]: TempoElement.getDefaultBpm(TempoSign.Quicker),
      [TempoSign.VeryQuick]: TempoElement.getDefaultBpm(TempoSign.VeryQuick),
    };
  }

  static createFrom(data: Partial<IEditorPreferences>) {
    return Object.assign(new EditorPreferences(), data);
  }

  getDefaultTempo(tempo: TempoSign) {
    tempo = tempo.replace('Above', '') as TempoSign;

    return this.tempoDefaults[tempo];
  }
}
