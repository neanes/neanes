import { describe, expect, it } from 'vitest';

import {
  Fthora,
  Note,
  QuantitativeNeume,
  RootSign,
  TempoSign,
} from '@/models/Neumes';
import { Scale, ScaleNote } from '@/models/Scales';

import {
  changeMusicSign,
  createMartyriaElementFromSign,
  createSelectedMartyria,
  createTempoElementFromSign,
  deserializeMusicSign,
  extractMusicSignsFromHtml,
  type MusicSignData,
  musicSignHtml,
  serializeMusicSign,
} from './musicsigndata';

const encode = (payload: unknown) =>
  encodeURIComponent(JSON.stringify(payload));

describe('music sign data', () => {
  it.each<MusicSignData>([
    { kind: 'tempo', neume: TempoSign.Quick },
    { kind: 'tempo', neume: TempoSign.Slow, bpm: 72 },
    { kind: 'tempo', neume: TempoSign.Slow, lineHeight: 'normal' },
    { kind: 'tempo', neume: TempoSign.Slow, size: 'text' },
    { kind: 'martyria', auto: true },
    { kind: 'martyria', auto: true, size: 24 },
    { kind: 'martyria', auto: true, lineHeight: 2.6 },
    {
      kind: 'martyria',
      auto: false,
      note: Note.Ke,
      scale: Scale.SoftChromatic,
      rootSignOverride: RootSign.Alpha,
      fthora: Fthora.SoftChromaticPa_Top,
      chromaticFthoraNote: ScaleNote.Ke,
      quantitativeNeume: QuantitativeNeume.Oligon,
      quantitativeNeumeFthora: Fthora.DiatonicPa_Top,
      quantitativeNeumeChromaticFthoraNote: ScaleNote.Pa,
      tempoLeft: TempoSign.Slow,
      bpm: 90,
    },
  ])('round-trips %j', (sign) => {
    expect(deserializeMusicSign(serializeMusicSign(sign))).toEqual(sign);
  });

  it.each([
    ['no data', undefined],
    ['malformed data', '%'],
    ['another version', encode({ version: 2, sign: { kind: 'martyria' } })],
    ['no sign', encode({ version: 1 })],
    ['an unknown kind', encode({ version: 1, sign: { kind: 'bar' } })],
    [
      'an unknown tempo',
      encode({ version: 1, sign: { kind: 'tempo', neume: 'Allegro' } }),
    ],
    [
      'a chosen martyria without a note',
      encode({
        version: 1,
        sign: { kind: 'martyria', auto: false, scale: Scale.Diatonic },
      }),
    ],
  ])('rejects %s', (_name, value) => {
    expect(deserializeMusicSign(value)).toBeNull();
  });

  it('drops unknown fields and values', () => {
    const value = encode({
      version: 1,
      sign: {
        kind: 'martyria',
        auto: true,
        fthora: 'nonsense',
        bpm: -3,
        lineHeight: 0,
        size: 'large',
        constructor: 'x',
        tempo: TempoSign.QuickAbove,
      },
    });
    expect(deserializeMusicSign(value)).toEqual({
      kind: 'martyria',
      auto: true,
      tempo: TempoSign.QuickAbove,
    });
  });

  it('finds the signs of rich text in order', () => {
    const tempo: MusicSignData = { kind: 'tempo', neume: TempoSign.Quick };
    const martyria: MusicSignData = { kind: 'martyria', auto: true };
    const html = `<p>One ${musicSignHtml(martyria)}</p><p><strong>${musicSignHtml(tempo)}</strong><span class="neanes-ck-music-sign">bare</span></p>`;
    expect(extractMusicSignsFromHtml(html)).toEqual([martyria, tempo]);
  });

  it('gives a tempo its default BPM until one is chosen', () => {
    const sign = { kind: 'tempo', neume: TempoSign.Quick } as const;
    expect(createTempoElementFromSign(sign).bpm).toBe(168);
    expect(createTempoElementFromSign({ ...sign, bpm: 150 }).bpm).toBe(150);
  });

  it('shows the resolved state in place of an invalid fthora', () => {
    const martyria = createMartyriaElementFromSign(
      { kind: 'martyria', auto: true, fthora: Fthora.Zygos_Top },
      {
        error: false,
        note: Note.Pa,
        scale: Scale.Diatonic,
        rootSign: RootSign.Alpha,
        fthora: null,
        quantitativeNeumeFthora: null,
      },
    );
    expect(martyria.fthora).toBeNull();
    expect(martyria.alignRight).toBe(true);
  });

  describe('changes', () => {
    const resolved = {
      error: false,
      note: Note.Ke,
      scale: Scale.SoftChromatic,
      rootSign: RootSign.Alpha,
      fthora: null,
      quantitativeNeumeFthora: null,
    };

    it('keeps the note and scale shown when Auto is turned off', () => {
      const automatic = { kind: 'martyria', auto: true } as const;
      const chosen = changeMusicSign(automatic, { auto: false }, resolved);

      expect(chosen).toEqual({
        kind: 'martyria',
        auto: false,
        note: Note.Ke,
        scale: Scale.SoftChromatic,
      });
      expect(changeMusicSign(chosen, { auto: true }, resolved)).toEqual(
        automatic,
      );
    });

    it('changes the note of a chosen martyria and nothing else', () => {
      expect(
        changeMusicSign(
          {
            kind: 'martyria',
            auto: false,
            note: Note.Pa,
            scale: Scale.Diatonic,
            bpm: 90,
          },
          { note: Note.Ga },
          resolved,
        ),
      ).toEqual({
        kind: 'martyria',
        auto: false,
        note: Note.Ga,
        scale: Scale.Diatonic,
        bpm: 90,
      });
    });

    it('clears fields and leaves out those a sign does not have', () => {
      const fields = { fthora: null, quantitativeNeumeFthoraCarry: null };

      expect(
        changeMusicSign(
          { kind: 'martyria', auto: true, fthora: Fthora.DiatonicPa_Top },
          fields,
          resolved,
        ),
      ).toEqual({ kind: 'martyria', auto: true });
    });

    it('tells an empty line height from the default one', () => {
      const sign = { kind: 'tempo', neume: TempoSign.Quick } as const;
      const empty = changeMusicSign(sign, { lineHeight: 'normal' }, null);

      expect(empty).toEqual({ ...sign, lineHeight: 'normal' });
      expect(changeMusicSign(empty, { lineHeight: null }, null)).toEqual(sign);
    });

    it('offers an invalid fthora for editing', () => {
      const martyria = createSelectedMartyria(
        { kind: 'martyria', auto: true, fthora: Fthora.Zygos_Top },
        resolved,
      );

      expect(martyria.note).toBe(Note.Ke);
      expect(martyria.fthora).toBe(Fthora.Zygos_Top);
    });
  });
});
