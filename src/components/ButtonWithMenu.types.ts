import type { MeasureNumber, Neume } from '@/models/Neumes';

export type ButtonWithMenuValue = Neume | MeasureNumber;

export interface ButtonWithMenuOption {
  icon?: string;
  text?: string;
  neume: ButtonWithMenuValue | ButtonWithMenuValue[];
}
