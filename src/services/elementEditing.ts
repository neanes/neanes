import { reactive } from 'vue';

import type { MartyriaElement, NoteElement } from '@/models/Element';
import { getDefaultChromaticFthoraNote } from '@/models/NeumeReplacements';
import {
  type Fthora,
  NeumeSelection,
  type QuantitativeNeume,
  type TempoSign,
} from '@/models/Neumes';
import type { BarChange, BarList } from '@/services/BarEditing';
import { CompositeCommand } from '@/services/history/commands/CompositeCommand';
import type { StateEdit } from '@/services/history/commands/StateEditCommand';
import { StateEditCommand } from '@/services/history/commands/StateEditCommand';
import type { UpdatePropertiesCommandArgs } from '@/services/history/commands/UpdatePropertiesCommand';
import { UpdatePropertiesCommand } from '@/services/history/commands/UpdatePropertiesCommand';
import type { Command } from '@/services/history/CommandService';
import type { NumberedMeasureEdit } from '@/services/NumberedMeasures';

// Only notation edits capture notation. Lyrics, formatting, and collections keep
// their ordinary property commands so undo does not overwrite unrelated edits.
function createNotationUpdateCommand<
  T extends object,
  State extends Partial<T>,
>(
  { target, newValues }: UpdatePropertiesCommandArgs<T>,
  notation: Pick<StateEdit<State>, 'capture' | 'restore'>,
): Command {
  const notationState = notation.capture();
  const notationValues: Partial<T> = {};
  const ordinaryValues: Partial<T> = {};
  for (const key of Object.keys(newValues) as (keyof T)[]) {
    const values = Object.hasOwn(notationState, key)
      ? notationValues
      : ordinaryValues;
    values[key] = newValues[key];
  }

  const commands: Command[] = [];
  if (Object.keys(notationValues).length > 0) {
    commands.push(
      new StateEditCommand({
        ...notation,
        targets: [target],
        apply: () => {
          for (const key of Object.keys(notationValues) as (keyof T)[]) {
            if (!Object.is(target[key], notationValues[key])) {
              target[key] = notationValues[key]!;
            }
          }
        },
        equals: (left, right) =>
          (Object.keys(left) as (keyof State)[]).every((key) =>
            Object.is(left[key], right[key]),
          ),
      }),
    );
  }
  if (Object.keys(ordinaryValues).length > 0) {
    commands.push(
      new UpdatePropertiesCommand({ target, newValues: ordinaryValues }),
    );
  }
  return new CompositeCommand(commands);
}

export function createNoteUpdateCommand(
  args: UpdatePropertiesCommandArgs<NoteElement>,
): Command {
  return createNotationUpdateCommand(args, {
    capture: () => args.target.captureNotationState(),
    restore: (state) => args.target.restoreNotationState(state),
  });
}

export function createMartyriaUpdateCommand(
  args: UpdatePropertiesCommandArgs<MartyriaElement>,
): Command {
  return createNotationUpdateCommand(args, {
    capture: () => args.target.captureNotationState(),
    restore: (state) => args.target.restoreNotationState(state),
  });
}

// The editor watches elements through their reactive proxies, so the commands
// write through them.
export function createBarChangeCommands(
  changes: readonly BarChange[],
): Command[] {
  return changes.map((change) =>
    change.key === 'startBar'
      ? new UpdatePropertiesCommand<BarList>({
          target: reactive(change.list) as BarList,
          newValues: { startBar: change.value },
        })
      : new UpdatePropertiesCommand<NoteElement>({
          target: reactive(change.element) as NoteElement,
          newValues: { [change.key]: change.value },
        }),
  );
}

export function createNumberedMeasureCommands({
  bars,
  numbers,
}: NumberedMeasureEdit): Command[] {
  return [
    ...createBarChangeCommands(bars),
    ...numbers.map(
      ({ note, ...newValues }) =>
        new UpdatePropertiesCommand<NoteElement>({
          target: reactive(note) as NoteElement,
          newValues,
        }),
    ),
  ];
}

export const fthoraInterpretationKeys = {
  fthora: 'chromaticFthoraNote',
  secondaryFthora: 'secondaryChromaticFthoraNote',
  tertiaryFthora: 'tertiaryChromaticFthoraNote',
  quantitativeNeumeFthora: 'quantitativeNeumeChromaticFthoraNote',
} as const;

type FthoraKey = keyof typeof fthoraInterpretationKeys;
type FthoraChange<K extends FthoraKey> = Pick<
  NoteElement & MartyriaElement,
  K | (typeof fthoraInterpretationKeys)[K]
>;

// Selecting a fthora also selects its default interpretation. Callers decide
// whether this is a selection or a partial update that preserves an override.
export function getFthoraChange<K extends FthoraKey>(
  key: K,
  fthora: Fthora | null,
): FthoraChange<K> {
  return {
    [key]: fthora,
    [fthoraInterpretationKeys[key]]: getDefaultChromaticFthoraNote(fthora),
  } as FthoraChange<K>;
}

// Changing alignment clears the attached quantitative neume in either direction.
export function getMartyriaAlignmentChange(
  current: boolean,
  alignRight: boolean,
): Partial<MartyriaElement> {
  return current === alignRight
    ? { alignRight }
    : { alignRight, quantitativeNeume: null };
}

// Steps through the variations of a fthora, then to none.
export function getNextFthora(
  current: Fthora | null,
  variations: Fthora[],
): Fthora | null {
  const currentIndex = current == null ? -1 : variations.indexOf(current);

  return currentIndex === -1
    ? variations[0]
    : (variations[currentIndex + 1] ?? null);
}

// The fthora goes to the attached quantitative neume when that is the selected
// inner neume, and otherwise to the martyria, which uses only the first
// variation. Choosing the fthora already there removes it.
export function getMartyriaFthoraToggle(
  martyria: MartyriaElement,
  variations: Fthora[],
  innerNeume: NeumeSelection,
): Partial<MartyriaElement> {
  if (
    innerNeume === NeumeSelection.Secondary &&
    martyria.alignRight &&
    martyria.quantitativeNeume != null
  ) {
    return getFthoraChange(
      'quantitativeNeumeFthora',
      getNextFthora(martyria.quantitativeNeumeFthora, variations),
    );
  }

  const fthora = variations[0];
  return getFthoraChange('fthora', martyria.fthora === fthora ? null : fthora);
}

export type MartyriaTempoPosition = 'tempoLeft' | 'tempo' | 'tempoRight';

// A martyria has one tempo, so choosing one clears the other positions.
// Choosing the sign already there removes it and keeps the BPM.
export function getMartyriaTempoToggle(
  martyria: MartyriaElement,
  position: MartyriaTempoPosition,
  sign: TempoSign,
  getDefaultBpm: (sign: TempoSign) => number,
): Partial<MartyriaElement> {
  const removing = martyria[position] === sign;

  return {
    tempoLeft: null,
    tempo: null,
    tempoRight: null,
    [position]: removing ? null : sign,
    bpm: removing ? martyria.bpm : getDefaultBpm(sign),
  };
}

// Choosing the attached neume already there removes it with its fthora.
export function getMartyriaQuantitativeNeumeToggle(
  martyria: MartyriaElement,
  neume: QuantitativeNeume,
): Partial<MartyriaElement> {
  return martyria.quantitativeNeume === neume
    ? {
        quantitativeNeume: null,
        quantitativeNeumeFthora: null,
        quantitativeNeumeChromaticFthoraNote: null,
        quantitativeNeumeFthoraCarry: null,
      }
    : { quantitativeNeume: neume };
}
