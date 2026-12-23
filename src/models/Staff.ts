import type { Bar } from './Bar';
import type { ScoreElement } from './Element';
import { LyricSetup } from './LyricSetup';

export class Staff {
  public elements: ScoreElement[] = [];
  // The bar before the first element, when that is a neume or martyria. Every
  // other bar is held by an element (see Bar).
  public startBar: Bar | null = null;
  public lyrics: LyricSetup = new LyricSetup();
}
