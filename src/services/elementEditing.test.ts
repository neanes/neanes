import { describe, expect, it } from 'vitest';

import { MartyriaElement, NoteElement } from '@/models/Element';
import {
  Fthora,
  NeumeSelection,
  QuantitativeNeume,
  TempoSign,
} from '@/models/Neumes';
import { ScaleNote } from '@/models/Scales';
import {
  CommandFactory,
  CommandService,
} from '@/services/history/CommandService';

import {
  createMartyriaUpdateCommand,
  createNoteUpdateCommand,
  getFthoraChange,
  getMartyriaAlignmentChange,
  getMartyriaFthoraToggle,
  getMartyriaQuantitativeNeumeToggle,
  getMartyriaTempoToggle,
  getNextFthora,
} from './elementEditing';

const families = [
  {
    fthoras: [
      Fthora.SoftChromaticPa_Top,
      Fthora.SoftChromaticPa_Bottom,
      Fthora.SoftChromaticPa_TopSecondary,
      Fthora.SoftChromaticPa_TopTertiary,
    ],
    note: ScaleNote.Ga,
  },
  {
    fthoras: [
      Fthora.HardChromaticPa_Top,
      Fthora.HardChromaticPa_Bottom,
      Fthora.HardChromaticPa_TopSecondary,
      Fthora.HardChromaticPa_TopTertiary,
    ],
    note: ScaleNote.Pa,
  },
  {
    fthoras: [
      Fthora.SoftChromaticThi_Top,
      Fthora.SoftChromaticThi_Bottom,
      Fthora.SoftChromaticThi_TopSecondary,
      Fthora.SoftChromaticThi_TopTertiary,
    ],
    note: ScaleNote.Thi,
  },
  {
    fthoras: [
      Fthora.HardChromaticThi_Top,
      Fthora.HardChromaticThi_Bottom,
      Fthora.HardChromaticThi_TopSecondary,
      Fthora.HardChromaticThi_TopTertiary,
    ],
    note: ScaleNote.Thi,
  },
];

describe('musical editing rules', () => {
  it.each(families)(
    'sets the default interpretation for $fthoras',
    ({ fthoras, note }) => {
      const [top, bottom, secondary, tertiary] = fthoras;
      for (const fthora of [top, bottom]) {
        expect(getFthoraChange('fthora', fthora)).toEqual({
          fthora,
          chromaticFthoraNote: note,
        });
      }
      expect(getFthoraChange('secondaryFthora', secondary)).toEqual({
        secondaryFthora: secondary,
        secondaryChromaticFthoraNote: note,
      });
      expect(getFthoraChange('tertiaryFthora', tertiary)).toEqual({
        tertiaryFthora: tertiary,
        tertiaryChromaticFthoraNote: note,
      });
      for (const fthora of fthoras) {
        expect(getFthoraChange('quantitativeNeumeFthora', fthora)).toEqual({
          quantitativeNeumeFthora: fthora,
          quantitativeNeumeChromaticFthoraNote: note,
        });
      }
    },
  );

  it.each([
    null,
    Fthora.DiatonicPa_Top,
    Fthora.Enharmonic_Top,
    Fthora.Zygos_Top,
    Fthora.Kliton_Top,
    Fthora.Spathi_Top,
    Fthora.GeneralSharp_Top,
    Fthora.GeneralFlat_Top,
  ])('clears the chromatic interpretation when selecting %s', (fthora) => {
    expect(getFthoraChange('fthora', fthora)).toEqual({
      fthora,
      chromaticFthoraNote: null,
    });
  });

  it('clears each secondary interpretation together with its fthora', () => {
    expect(getFthoraChange('secondaryFthora', null)).toEqual({
      secondaryFthora: null,
      secondaryChromaticFthoraNote: null,
    });
    expect(getFthoraChange('tertiaryFthora', null)).toEqual({
      tertiaryFthora: null,
      tertiaryChromaticFthoraNote: null,
    });
    expect(getFthoraChange('quantitativeNeumeFthora', null)).toEqual({
      quantitativeNeumeFthora: null,
      quantitativeNeumeChromaticFthoraNote: null,
    });
  });

  it('keeps fthora and interpretation changes together through undo and redo', () => {
    const note = new NoteElement();
    note.fthora = Fthora.HardChromaticPa_Top;
    note.chromaticFthoraNote = ScaleNote.Ni;
    note.secondaryFthora = Fthora.SoftChromaticThi_TopSecondary;
    note.secondaryChromaticFthoraNote = ScaleNote.Ke;
    const commands = new CommandService();
    const factory = new CommandFactory<NoteElement>(createNoteUpdateCommand);
    commands.execute(
      factory.create('update-properties', {
        target: note,
        newValues: getFthoraChange(
          'secondaryFthora',
          Fthora.SoftChromaticPa_TopSecondary,
        ),
      }),
    );
    expect(note.secondaryChromaticFthoraNote).toBe(ScaleNote.Ga);
    expect(note.fthora).toBe(Fthora.HardChromaticPa_Top);
    expect(note.chromaticFthoraNote).toBe(ScaleNote.Ni);
    commands.undo();
    expect(note.secondaryFthora).toBe(Fthora.SoftChromaticThi_TopSecondary);
    expect(note.secondaryChromaticFthoraNote).toBe(ScaleNote.Ke);
    commands.redo();
    expect(note.secondaryFthora).toBe(Fthora.SoftChromaticPa_TopSecondary);
    expect(note.secondaryChromaticFthoraNote).toBe(ScaleNote.Ga);
  });

  it.each([false, true])(
    'clears the attached neume on alignment change to %s, with undo/redo',
    (alignRight) => {
      const martyria = new MartyriaElement();
      martyria.alignRight = !alignRight;
      martyria.quantitativeNeume = QuantitativeNeume.Oligon;
      const commands = new CommandService();
      commands.execute(
        new CommandFactory<MartyriaElement>(createMartyriaUpdateCommand).create(
          'update-properties',
          {
            target: martyria,
            newValues: getMartyriaAlignmentChange(
              martyria.alignRight,
              alignRight,
            ),
          },
        ),
      );
      expect(martyria.alignRight).toBe(alignRight);
      expect(martyria.quantitativeNeume).toBeNull();
      commands.undo();
      expect(martyria.alignRight).toBe(!alignRight);
      expect(martyria.quantitativeNeume).toBe(QuantitativeNeume.Oligon);
      commands.redo();
      expect(martyria.alignRight).toBe(alignRight);
      expect(martyria.quantitativeNeume).toBeNull();
    },
  );

  it.each([false, true])(
    'preserves the attached neume when alignment is already %s',
    (alignRight) => {
      const martyria = new MartyriaElement();
      martyria.alignRight = alignRight;
      martyria.quantitativeNeume = QuantitativeNeume.Oligon;
      Object.assign(
        martyria,
        getMartyriaAlignmentChange(martyria.alignRight, alignRight),
      );
      expect(martyria.quantitativeNeume).toBe(QuantitativeNeume.Oligon);
    },
  );
});

describe('fthora toggles', () => {
  const variations = [Fthora.DiatonicPa_Top, Fthora.DiatonicPa_Bottom];

  it('steps through the variations, then to none', () => {
    expect(getNextFthora(null, variations)).toBe(variations[0]);
    expect(getNextFthora(variations[0], variations)).toBe(variations[1]);
    expect(getNextFthora(variations[1], variations)).toBeNull();
    expect(getNextFthora(Fthora.Zygos_Top, variations)).toBe(variations[0]);
  });

  it('adds, replaces and removes the fthora of a martyria', () => {
    const martyria = new MartyriaElement();
    const chromatic = [
      Fthora.HardChromaticPa_Top,
      Fthora.HardChromaticPa_Bottom,
    ];
    const toggle = (fthoras: Fthora[]) =>
      Object.assign(
        martyria,
        getMartyriaFthoraToggle(martyria, fthoras, NeumeSelection.Primary),
      );

    toggle(chromatic);
    expect(martyria.fthora).toBe(Fthora.HardChromaticPa_Top);
    expect(martyria.chromaticFthoraNote).toBe(ScaleNote.Pa);
    toggle(variations);
    expect(martyria.fthora).toBe(Fthora.DiatonicPa_Top);
    expect(martyria.chromaticFthoraNote).toBeNull();
    toggle(variations);
    expect(martyria.fthora).toBeNull();
  });

  it('steps the fthora of the attached neume when that is selected', () => {
    const martyria = new MartyriaElement();
    martyria.alignRight = true;
    martyria.quantitativeNeume = QuantitativeNeume.Oligon;
    martyria.fthora = Fthora.Zygos_Top;
    const steps = [0, 1, 2].map(() => {
      Object.assign(
        martyria,
        getMartyriaFthoraToggle(martyria, variations, NeumeSelection.Secondary),
      );
      return martyria.quantitativeNeumeFthora;
    });

    expect(steps).toEqual([...variations, null]);
    expect(martyria.fthora).toBe(Fthora.Zygos_Top);
  });

  it.each([
    { alignRight: false, quantitativeNeume: QuantitativeNeume.Oligon },
    { alignRight: true, quantitativeNeume: null },
  ])('goes to the martyria without an attached neume: %o', (values) => {
    const martyria = Object.assign(new MartyriaElement(), values);
    expect(
      getMartyriaFthoraToggle(martyria, variations, NeumeSelection.Secondary),
    ).toEqual({ fthora: variations[0], chromaticFthoraNote: null });
  });
});

describe('martyria tempo toggle', () => {
  const positions = ['tempoLeft', 'tempo', 'tempoRight'] as const;
  const getDefaultBpm = (sign: TempoSign) =>
    sign === TempoSign.Quick ? 150 : 90;

  it.each(positions)(
    'moves the tempo to %s with its default BPM',
    (position) => {
      const martyria = new MartyriaElement();
      for (const other of positions) {
        martyria[other] = other === position ? null : TempoSign.Slow;
      }
      Object.assign(
        martyria,
        getMartyriaTempoToggle(
          martyria,
          position,
          TempoSign.Quick,
          getDefaultBpm,
        ),
      );

      expect(positions.map((key) => martyria[key])).toEqual(
        positions.map((key) => (key === position ? TempoSign.Quick : null)),
      );
      expect(martyria.bpm).toBe(150);
    },
  );

  it.each(positions)(
    'removes the same sign from %s, keeping the BPM',
    (position) => {
      const martyria = new MartyriaElement();
      martyria[position] = TempoSign.Quick;
      martyria.bpm = 132;

      expect(
        getMartyriaTempoToggle(
          martyria,
          position,
          TempoSign.Quick,
          getDefaultBpm,
        ),
      ).toEqual({ tempoLeft: null, tempo: null, tempoRight: null, bpm: 132 });
    },
  );
});

describe('martyria attached neume toggle', () => {
  it('replaces the neume and keeps its fthora', () => {
    const martyria = new MartyriaElement();
    martyria.quantitativeNeume = QuantitativeNeume.Ison;
    expect(
      getMartyriaQuantitativeNeumeToggle(martyria, QuantitativeNeume.Oligon),
    ).toEqual({ quantitativeNeume: QuantitativeNeume.Oligon });
  });

  it('removes the same neume with its fthora', () => {
    const martyria = new MartyriaElement();
    martyria.quantitativeNeume = QuantitativeNeume.Oligon;
    expect(
      getMartyriaQuantitativeNeumeToggle(martyria, QuantitativeNeume.Oligon),
    ).toEqual({
      quantitativeNeume: null,
      quantitativeNeumeFthora: null,
      quantitativeNeumeChromaticFthoraNote: null,
      quantitativeNeumeFthoraCarry: null,
    });
  });
});
