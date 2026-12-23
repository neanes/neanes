import type { MeasureNumber, Neume } from '@/models/Neumes';

export interface ButtonWithMenuOption {
  icon?: string;
  text?: string;
  neume: Neume | MeasureNumber | (Neume | MeasureNumber)[];
}
