import type { Fthora, Neume } from '@/models/Neumes';
import {
  GorgonNeume,
  MeasureBar,
  petastiNeumes,
  QuantitativeNeume,
  TimeNeume,
  VocalExpressionNeume,
} from '@/models/Neumes';

import { ScaleNote } from './Scales';

export interface NeumeReplacement<T> {
  isPairedWith?: Neume[];
  isNotPairedWith?: Neume[];
  replaceWith: T | null;
}

export interface QuantitativeNeumeReplacement<T> {
  isPairedWithVocalExpression?: VocalExpressionNeume[];
  isNotPairedWithVocalExpression?: VocalExpressionNeume[];
  replaceWith: T;
}

const kentemataNeumesNoOmalon: Neume[] = [
  QuantitativeNeume.Kentemata,
  QuantitativeNeume.OligonPlusHamiliPlusKentemata,
  QuantitativeNeume.OligonPlusIsonPlusKentemata,
  QuantitativeNeume.OligonPlusHyporoePlusKentemata,
  QuantitativeNeume.OligonPlusElaphronPlusKentemata,
  QuantitativeNeume.OligonPlusApostrophosPlusKentemata,
  QuantitativeNeume.OligonPlusElaphronPlusApostrophosPlusKentemata,
  QuantitativeNeume.OligonKentimaMiddleKentimata,
  QuantitativeNeume.OligonPlusKentemataPlusHypsiliLeft,
  QuantitativeNeume.OligonPlusKentemataPlusHypsiliRight,
  QuantitativeNeume.OligonPlusRunningElaphronPlusKentemata,
];

export const kentemataNeumes: Neume[] = [
  ...kentemataNeumesNoOmalon,
  QuantitativeNeume.OligonPlusKentemata,
];

const petastiNeumesNoGorgon = petastiNeumes.filter(
  (x) => x !== QuantitativeNeume.PetastiPlusHyporoe,
);

const noGorgon = [
  ...petastiNeumesNoGorgon,
  QuantitativeNeume.IsonPlusApostrophos,
];

const bottomAllowedGorgonNeumes: Neume[] = [
  QuantitativeNeume.Apostrophos,
  QuantitativeNeume.Ison,
  QuantitativeNeume.Oligon,
  QuantitativeNeume.OligonPlusKentima,
  QuantitativeNeume.OligonPlusKentimaBelow,
  QuantitativeNeume.OligonPlusKentimaAbove,
  QuantitativeNeume.OligonPlusHypsiliRight,
  QuantitativeNeume.OligonPlusHypsiliLeft,
  QuantitativeNeume.OligonPlusHypsiliPlusKentimaHorizontal,
  QuantitativeNeume.OligonPlusHypsiliPlusKentimaVertical,
  QuantitativeNeume.OligonPlusDoubleHypsili,
  QuantitativeNeume.OligonKentimataDoubleYpsili,
  QuantitativeNeume.OligonKentimaDoubleYpsiliRight,
  QuantitativeNeume.OligonKentimaDoubleYpsiliLeft,
  QuantitativeNeume.OligonTripleYpsili,
  QuantitativeNeume.OligonKentimataTripleYpsili,
  QuantitativeNeume.OligonKentimaTripleYpsili,
  QuantitativeNeume.OligonPlusIson,
  QuantitativeNeume.OligonPlusApostrophos,
  QuantitativeNeume.OligonPlusElaphron,
  QuantitativeNeume.OligonPlusHyporoe,
  QuantitativeNeume.OligonPlusElaphronPlusApostrophos,
  QuantitativeNeume.OligonPlusHamili,
  QuantitativeNeume.Kentemata,
  QuantitativeNeume.Elaphron,
  QuantitativeNeume.ElaphronPlusApostrophos,
  QuantitativeNeume.Hamili,
];

const bottomOnlyKlasmaNeumes: Neume[] = [
  ...petastiNeumes,
  QuantitativeNeume.OligonPlusDoubleHypsili,
  QuantitativeNeume.OligonKentimataDoubleYpsili,
  QuantitativeNeume.OligonKentimaDoubleYpsiliRight,
  QuantitativeNeume.OligonKentimaDoubleYpsiliLeft,
  QuantitativeNeume.OligonTripleYpsili,
  QuantitativeNeume.OligonKentimataTripleYpsili,
  QuantitativeNeume.OligonKentimaTripleYpsili,
  QuantitativeNeume.OligonPlusApostrophos,
  QuantitativeNeume.OligonPlusElaphron,
  QuantitativeNeume.OligonPlusElaphronPlusApostrophos,
  QuantitativeNeume.OligonPlusHamili,
  QuantitativeNeume.OligonPlusIson,
];

const topOnlyKlasmaNeumes: Neume[] = [
  QuantitativeNeume.Ison,
  QuantitativeNeume.KentemataPlusOligon,
  QuantitativeNeume.Oligon,
  QuantitativeNeume.OligonPlusKentimaBelow,
  QuantitativeNeume.OligonPlusKentima,
  QuantitativeNeume.OligonPlusHypsiliRight,
  QuantitativeNeume.Hamili,
  QuantitativeNeume.HamiliPlusApostrophos,
  QuantitativeNeume.HamiliPlusElaphron,
  QuantitativeNeume.HamiliPlusElaphronPlusApostrophos,
  QuantitativeNeume.DoubleHamili,
  QuantitativeNeume.DoubleHamiliApostrofos,
  QuantitativeNeume.DoubleHamiliElafron,
  QuantitativeNeume.DoubleHamiliElafronApostrofos,
  QuantitativeNeume.TripleHamili,
  QuantitativeNeume.Apostrophos,
  QuantitativeNeume.Elaphron,
  QuantitativeNeume.ElaphronPlusApostrophos,
  QuantitativeNeume.RunningElaphron,
];

const rests: Neume[] = [
  QuantitativeNeume.VareiaDotted,
  QuantitativeNeume.VareiaDotted2,
  QuantitativeNeume.VareiaDotted3,
  QuantitativeNeume.VareiaDotted4,
  QuantitativeNeume.Breath,
  QuantitativeNeume.Cross,
];

const secondaryNeumeMap: Map<QuantitativeNeume, QuantitativeNeume> = new Map<
  QuantitativeNeume,
  QuantitativeNeume
>([
  [QuantitativeNeume.OligonPlusIsonPlusKentemata, QuantitativeNeume.Ison],
  [
    QuantitativeNeume.OligonPlusApostrophosPlusKentemata,
    QuantitativeNeume.Apostrophos,
  ],
  [
    QuantitativeNeume.OligonPlusElaphronPlusKentemata,
    QuantitativeNeume.Elaphron,
  ],
  [
    QuantitativeNeume.OligonPlusElaphronPlusApostrophosPlusKentemata,
    QuantitativeNeume.ElaphronPlusApostrophos,
  ],
  [QuantitativeNeume.OligonPlusHamiliPlusKentemata, QuantitativeNeume.Hamili],
  [QuantitativeNeume.OligonPlusHyporoePlusKentemata, QuantitativeNeume.Hyporoe],
  [
    QuantitativeNeume.OligonPlusRunningElaphronPlusKentemata,
    QuantitativeNeume.Elaphron,
  ],
  [QuantitativeNeume.OligonPlusKentemata, QuantitativeNeume.Oligon],
  [QuantitativeNeume.RunningElaphron, QuantitativeNeume.Apostrophos],
  [QuantitativeNeume.PetastiPlusRunningElaphron, QuantitativeNeume.Apostrophos],
  [QuantitativeNeume.KentemataPlusOligon, QuantitativeNeume.Kentemata],
  [QuantitativeNeume.Hyporoe, QuantitativeNeume.Apostrophos],
  [QuantitativeNeume.DoubleApostrophos, QuantitativeNeume.Apostrophos],
]);

const tertiaryNeumeMap: Map<QuantitativeNeume, QuantitativeNeume> = new Map<
  QuantitativeNeume,
  QuantitativeNeume
>([
  [
    QuantitativeNeume.OligonPlusRunningElaphronPlusKentemata,
    QuantitativeNeume.Apostrophos,
  ],
]);

const primaryNeumeMap: Map<QuantitativeNeume, QuantitativeNeume> = new Map<
  QuantitativeNeume,
  QuantitativeNeume
>([
  [QuantitativeNeume.OligonPlusIsonPlusKentemata, QuantitativeNeume.Kentemata],
  [
    QuantitativeNeume.OligonPlusApostrophosPlusKentemata,
    QuantitativeNeume.Kentemata,
  ],
  [
    QuantitativeNeume.OligonPlusElaphronPlusKentemata,
    QuantitativeNeume.Kentemata,
  ],
  [
    QuantitativeNeume.OligonPlusElaphronPlusApostrophosPlusKentemata,
    QuantitativeNeume.Kentemata,
  ],
  [
    QuantitativeNeume.OligonPlusHamiliPlusKentemata,
    QuantitativeNeume.Kentemata,
  ],
  [
    QuantitativeNeume.OligonPlusHyporoePlusKentemata,
    QuantitativeNeume.Kentemata,
  ],
  [
    QuantitativeNeume.OligonPlusRunningElaphronPlusKentemata,
    QuantitativeNeume.Kentemata,
  ],
  [QuantitativeNeume.OligonPlusKentemata, QuantitativeNeume.Kentemata],
  [QuantitativeNeume.RunningElaphron, QuantitativeNeume.Elaphron],
  [
    QuantitativeNeume.PetastiPlusRunningElaphron,
    QuantitativeNeume.PetastiPlusElaphron,
  ],
  [QuantitativeNeume.KentemataPlusOligon, QuantitativeNeume.Oligon],
  [QuantitativeNeume.Hyporoe, QuantitativeNeume.Apostrophos],
  [QuantitativeNeume.DoubleApostrophos, QuantitativeNeume.Apostrophos],
]);

const measureBarAboveNeumes: Neume[] = [
  QuantitativeNeume.Hyporoe,
  QuantitativeNeume.KentemataPlusOligon,
  QuantitativeNeume.OligonPlusHyporoePlusKentemata,
  QuantitativeNeume.OligonPlusRunningElaphronPlusKentemata,
  QuantitativeNeume.OligonPlusHyporoe,
  QuantitativeNeume.PetastiPlusHyporoe,
  QuantitativeNeume.PetastiPlusRunningElaphron,
  QuantitativeNeume.RunningElaphron,
];

export const gorgonReplacementMap = new Map<
  GorgonNeume,
  NeumeReplacement<GorgonNeume>[]
>([
  [
    GorgonNeume.Gorgon_Top,
    [
      {
        isPairedWith: noGorgon,
        replaceWith: null,
      },
    ],
  ],

  [
    GorgonNeume.Gorgon_Bottom,
    [
      {
        isNotPairedWith: bottomAllowedGorgonNeumes,
        replaceWith: null,
      },
    ],
  ],

  [
    GorgonNeume.GorgonDottedLeft,
    [
      {
        isPairedWith: noGorgon,
        replaceWith: null,
      },
    ],
  ],

  [
    GorgonNeume.GorgonDottedRight,
    [
      {
        isPairedWith: noGorgon,
        replaceWith: null,
      },
    ],
  ],

  [
    GorgonNeume.Digorgon,
    [
      {
        isPairedWith: noGorgon,
        replaceWith: null,
      },
    ],
  ],

  [
    GorgonNeume.DigorgonDottedLeft1,
    [
      {
        isPairedWith: noGorgon,
        replaceWith: null,
      },
    ],
  ],

  [
    GorgonNeume.DigorgonDottedLeft2,
    [
      {
        isPairedWith: noGorgon,
        replaceWith: null,
      },
    ],
  ],

  [
    GorgonNeume.DigorgonDottedRight,
    [
      {
        isPairedWith: noGorgon,
        replaceWith: null,
      },
    ],
  ],

  [
    GorgonNeume.Trigorgon,
    [
      {
        isPairedWith: noGorgon,
        replaceWith: null,
      },
    ],
  ],

  [
    GorgonNeume.TrigorgonDottedLeft1,
    [
      {
        isPairedWith: noGorgon,
        replaceWith: null,
      },
    ],
  ],

  [
    GorgonNeume.TrigorgonDottedLeft2,
    [
      {
        isPairedWith: noGorgon,
        replaceWith: null,
      },
    ],
  ],

  [
    GorgonNeume.TrigorgonDottedRight,
    [
      {
        isPairedWith: noGorgon,
        replaceWith: null,
      },
    ],
  ],
  [
    GorgonNeume.Argon,
    [
      {
        isNotPairedWith: [QuantitativeNeume.KentemataPlusOligon],
        replaceWith: null,
      },
    ],
  ],
  [
    GorgonNeume.Hemiolion,
    [
      {
        isNotPairedWith: [QuantitativeNeume.KentemataPlusOligon],
        replaceWith: null,
      },
    ],
  ],
  [
    GorgonNeume.Diargon,
    [
      {
        isNotPairedWith: [QuantitativeNeume.KentemataPlusOligon],
        replaceWith: null,
      },
    ],
  ],
]);

export const timeReplacementMap = new Map<
  TimeNeume,
  NeumeReplacement<TimeNeume>[]
>([
  [
    TimeNeume.Hapli,
    [
      {
        isPairedWith: [
          ...kentemataNeumes,
          QuantitativeNeume.OligonPlusIson,
          QuantitativeNeume.OligonPlusApostrophos,
          QuantitativeNeume.OligonPlusElaphron,
          QuantitativeNeume.OligonPlusHyporoe,
          QuantitativeNeume.OligonPlusElaphronPlusApostrophos,
          QuantitativeNeume.OligonPlusHamili,
        ],
        replaceWith: null,
      },
    ],
  ],

  [
    TimeNeume.Dipli,
    [
      {
        isPairedWith: [
          ...kentemataNeumes,
          ...petastiNeumes,
          QuantitativeNeume.KentemataPlusOligon,
          QuantitativeNeume.OligonPlusKentimaBelow,
          QuantitativeNeume.OligonPlusIson,
          QuantitativeNeume.OligonPlusApostrophos,
          QuantitativeNeume.OligonPlusElaphron,
          QuantitativeNeume.OligonPlusHyporoe,
          QuantitativeNeume.OligonPlusElaphronPlusApostrophos,
          QuantitativeNeume.OligonPlusHamili,
        ],
        replaceWith: null,
      },
    ],
  ],

  [
    TimeNeume.Tripli,
    [
      {
        isPairedWith: [
          ...kentemataNeumes,
          ...petastiNeumes,
          QuantitativeNeume.KentemataPlusOligon,
          QuantitativeNeume.OligonPlusKentimaBelow,
          QuantitativeNeume.OligonPlusIson,
          QuantitativeNeume.OligonPlusApostrophos,
          QuantitativeNeume.OligonPlusElaphron,
          QuantitativeNeume.OligonPlusHyporoe,
          QuantitativeNeume.OligonPlusElaphronPlusApostrophos,
          QuantitativeNeume.OligonPlusHamili,
        ],
        replaceWith: null,
      },
    ],
  ],

  [
    TimeNeume.Tetrapli,
    [
      {
        isPairedWith: [
          ...kentemataNeumes,
          ...petastiNeumes,
          QuantitativeNeume.KentemataPlusOligon,
          QuantitativeNeume.OligonPlusKentimaBelow,
          QuantitativeNeume.OligonPlusIson,
          QuantitativeNeume.OligonPlusApostrophos,
          QuantitativeNeume.OligonPlusElaphron,
          QuantitativeNeume.OligonPlusHyporoe,
          QuantitativeNeume.OligonPlusElaphronPlusApostrophos,
          QuantitativeNeume.OligonPlusHamili,
        ],
        replaceWith: null,
      },
    ],
  ],

  [
    TimeNeume.Klasma_Top,
    [
      {
        isPairedWith: [
          ...kentemataNeumes,
          ...bottomOnlyKlasmaNeumes,
          QuantitativeNeume.Hyporoe,
          QuantitativeNeume.OligonPlusHyporoe,
          QuantitativeNeume.IsonPlusApostrophos,
          QuantitativeNeume.DoubleApostrophos,
        ],
        replaceWith: null,
      },
    ],
  ],

  [
    TimeNeume.Klasma_Bottom,
    [
      {
        isPairedWith: [
          ...kentemataNeumes,
          ...topOnlyKlasmaNeumes,
          QuantitativeNeume.Hyporoe,
          QuantitativeNeume.OligonPlusHyporoe,
          QuantitativeNeume.IsonPlusApostrophos,
          QuantitativeNeume.DoubleApostrophos,
        ],
        replaceWith: null,
      },
    ],
  ],
]);

export const vocalExpressionReplacementMap = new Map<
  VocalExpressionNeume,
  NeumeReplacement<VocalExpressionNeume>[]
>([
  [
    VocalExpressionNeume.Antikenoma,
    [
      {
        isPairedWith: [
          ...kentemataNeumes,
          ...rests,
          QuantitativeNeume.IsonPlusApostrophos,
          QuantitativeNeume.DoubleApostrophos,
          QuantitativeNeume.OligonPlusIson,
          QuantitativeNeume.OligonPlusApostrophos,
          QuantitativeNeume.OligonPlusElaphron,
          QuantitativeNeume.OligonPlusHyporoe,
          QuantitativeNeume.OligonPlusElaphronPlusApostrophos,
          QuantitativeNeume.OligonPlusHamili,
        ],
        replaceWith: null,
      },
    ],
  ],
  [
    VocalExpressionNeume.Heteron,
    [
      {
        isNotPairedWith: [
          QuantitativeNeume.Ison,
          QuantitativeNeume.Oligon,
          QuantitativeNeume.OligonPlusApostrophos,
          QuantitativeNeume.OligonPlusDoubleHypsili,
          QuantitativeNeume.OligonPlusHypsiliLeft,
          QuantitativeNeume.OligonPlusHypsiliPlusKentimaHorizontal,
          QuantitativeNeume.OligonPlusHypsiliPlusKentimaVertical,
          QuantitativeNeume.OligonPlusHypsiliRight,
          QuantitativeNeume.OligonPlusKentima,
          QuantitativeNeume.OligonPlusKentimaAbove,
          QuantitativeNeume.OligonPlusKentimaBelow,
        ],
        replaceWith: null,
      },
    ],
  ],
  [
    VocalExpressionNeume.HeteronConnecting,
    [
      {
        isPairedWith: [...rests],
        replaceWith: null,
      },
    ],
  ],
  [
    VocalExpressionNeume.Psifiston,
    [
      {
        isPairedWith: [
          ...rests,
          QuantitativeNeume.Kentemata,
          QuantitativeNeume.Apostrophos,
          QuantitativeNeume.IsonPlusApostrophos,
          QuantitativeNeume.DoubleApostrophos,
          QuantitativeNeume.Hyporoe,
          QuantitativeNeume.Elaphron,
          QuantitativeNeume.ElaphronPlusApostrophos,
          QuantitativeNeume.RunningElaphron,
          QuantitativeNeume.PetastiPlusRunningElaphron,
          QuantitativeNeume.Hamili,
          QuantitativeNeume.HamiliPlusApostrophos,
          QuantitativeNeume.HamiliPlusElaphron,
          QuantitativeNeume.HamiliPlusElaphronPlusApostrophos,
          QuantitativeNeume.DoubleHamili,
          QuantitativeNeume.DoubleHamiliApostrofos,
          QuantitativeNeume.DoubleHamiliElafron,
          QuantitativeNeume.DoubleHamiliElafronApostrofos,
          QuantitativeNeume.TripleHamili,
        ],
        replaceWith: null,
      },
    ],
  ],
  [
    VocalExpressionNeume.Homalon,
    [
      {
        isPairedWith: [
          ...petastiNeumes,
          ...kentemataNeumes,
          ...rests,
          QuantitativeNeume.Apostrophos,
          QuantitativeNeume.DoubleApostrophos,
          QuantitativeNeume.IsonPlusApostrophos,
          QuantitativeNeume.Hyporoe,
          QuantitativeNeume.Elaphron,
          QuantitativeNeume.ElaphronPlusApostrophos,
          QuantitativeNeume.RunningElaphron,
          QuantitativeNeume.Hamili,
          QuantitativeNeume.HamiliPlusApostrophos,
          QuantitativeNeume.HamiliPlusElaphron,
          QuantitativeNeume.HamiliPlusElaphronPlusApostrophos,
          QuantitativeNeume.DoubleHamili,
          QuantitativeNeume.DoubleHamiliApostrofos,
          QuantitativeNeume.DoubleHamiliElafron,
          QuantitativeNeume.DoubleHamiliElafronApostrofos,
          QuantitativeNeume.TripleHamili,
          QuantitativeNeume.OligonPlusIson,
          QuantitativeNeume.OligonPlusApostrophos,
          QuantitativeNeume.OligonPlusElaphron,
          QuantitativeNeume.OligonPlusHyporoe,
          QuantitativeNeume.OligonPlusElaphronPlusApostrophos,
          QuantitativeNeume.OligonPlusHamili,
        ],
        replaceWith: null,
      },
    ],
  ],
  [
    VocalExpressionNeume.HomalonConnecting,
    [
      {
        isPairedWith: [
          ...petastiNeumes,
          ...kentemataNeumesNoOmalon,
          ...rests,
          QuantitativeNeume.DoubleApostrophos,
          QuantitativeNeume.IsonPlusApostrophos,
          QuantitativeNeume.Hyporoe,
          QuantitativeNeume.OligonPlusIson,
          QuantitativeNeume.OligonPlusApostrophos,
          QuantitativeNeume.OligonPlusElaphron,
          QuantitativeNeume.OligonPlusHyporoe,
          QuantitativeNeume.OligonPlusElaphronPlusApostrophos,
          QuantitativeNeume.OligonPlusHamili,
        ],
        replaceWith: null,
      },
    ],
  ],
  [
    VocalExpressionNeume.Vareia,
    [
      {
        isPairedWith: [
          ...kentemataNeumesNoOmalon,
          ...rests,
          QuantitativeNeume.KentemataPlusOligon,
          QuantitativeNeume.RunningElaphron,
          QuantitativeNeume.Hyporoe,
          QuantitativeNeume.OligonPlusIson,
          QuantitativeNeume.OligonPlusApostrophos,
          QuantitativeNeume.OligonPlusElaphron,
          QuantitativeNeume.OligonPlusHyporoe,
          QuantitativeNeume.OligonPlusElaphronPlusApostrophos,
          QuantitativeNeume.OligonPlusHamili,
        ],
        replaceWith: null,
      },
    ],
  ],
]);

export const fthoraReplacementMap = new Map<Fthora, NeumeReplacement<Fthora>[]>(
  [],
);

export const measureBarLeftToAbove = new Map<MeasureBar, MeasureBar>([
  [MeasureBar.MeasureBarRight, MeasureBar.MeasureBarRightAbove],
  [MeasureBar.MeasureBarTop, MeasureBar.MeasureBarTopAbove],
  [MeasureBar.MeasureBarDouble, MeasureBar.MeasureBarDoubleAbove],
  [MeasureBar.MeasureBarShortDouble, MeasureBar.MeasureBarShortDoubleAbove],
  [MeasureBar.MeasureBarTheseos, MeasureBar.MeasureBarTheseosAbove],
  [MeasureBar.MeasureBarShortTheseos, MeasureBar.MeasureBarShortTheseosAbove],
]);

export const measureBarAboveToLeft = new Map<MeasureBar, MeasureBar>();

for (const [key, value] of measureBarLeftToAbove) {
  measureBarAboveToLeft.set(value, key);
}

/** The inline form of a bar glyph ("Above" variants map to inline). */
export function toInlineMeasureBar(glyph: MeasureBar) {
  return measureBarAboveToLeft.get(glyph) ?? glyph;
}

/** The "Above" form of a bar glyph, where it has one. */
export function toAboveMeasureBar(glyph: MeasureBar) {
  return measureBarLeftToAbove.get(glyph) ?? glyph;
}

export function isMeasureBarAboveVariant(
  measureBar: MeasureBar | null | undefined,
): measureBar is MeasureBar {
  return measureBar != null && measureBarAboveToLeft.has(measureBar);
}

export const quantitativeNeumeReplacementMap = new Map<
  QuantitativeNeume,
  QuantitativeNeumeReplacement<QuantitativeNeume>[]
>([
  // [
  //   QuantitativeNeume.KentemataPlusOligon,
  //   [
  //     {
  //       isPairedWithVocalExpression: [VocalExpressionNeume.Psifiston],
  //       replaceWith: QuantitativeNeume.KentemataPlusOligonSpecial,
  //     },
  //   ],
  // ],
  // [
  //   QuantitativeNeume.KentemataPlusOligonSpecial,
  //   [
  //     {
  //       isNotPairedWithVocalExpression: [VocalExpressionNeume.Psifiston],
  //       replaceWith: QuantitativeNeume.KentemataPlusOligon,
  //     },
  //   ],
  // ],
]);

export const getGorgonReplacements = (neume: GorgonNeume) => {
  return gorgonReplacementMap.get(neume);
};

export const getTimeReplacements = (neume: TimeNeume) => {
  return timeReplacementMap.get(neume);
};

export const getVocalExpressionReplacements = (neume: VocalExpressionNeume) => {
  return vocalExpressionReplacementMap.get(neume);
};

export const getFthoraReplacements = (neume: Fthora) => {
  return fthoraReplacementMap.get(neume);
};

export const getQuantitativeReplacements = (neume: QuantitativeNeume) => {
  return quantitativeNeumeReplacementMap.get(neume);
};

export const areVocalExpressionsEquivalent = (
  neume1: VocalExpressionNeume,
  neume2: VocalExpressionNeume,
) => {
  return areNeumesEquivalent(
    neume1,
    neume2,
    getVocalExpressionReplacements(neume1),
    getVocalExpressionReplacements(neume2),
  );
};

const areNeumesEquivalent = (
  neume1: Neume,
  neume2: Neume,
  replacements1: NeumeReplacement<Neume>[] | undefined,
  replacements2: NeumeReplacement<Neume>[] | undefined,
) => {
  if (neume1 === neume2) {
    return true;
  }
  if (replacements1) {
    if (replacements1.find((x) => x.replaceWith == neume2)) {
      return true;
    }
  }

  if (replacements2) {
    if (replacements2.find((x) => x.replaceWith == neume1)) {
      return true;
    }
  }

  return false;
};

export const onlyTakesTopKlasma = (neume: QuantitativeNeume) =>
  topOnlyKlasmaNeumes.includes(neume);

export const onlyTakesBottomKlasma = (neume: QuantitativeNeume) =>
  bottomOnlyKlasmaNeumes.includes(neume);

export const onlyTakesTopGorgon = (neume: QuantitativeNeume) =>
  !bottomAllowedGorgonNeumes.includes(neume);

const secondaryGorgonNeumeMap = new Map<GorgonNeume, GorgonNeume>([
  [GorgonNeume.Gorgon_Top, GorgonNeume.GorgonSecondary],
  [GorgonNeume.Gorgon_Bottom, GorgonNeume.GorgonSecondary],
  [GorgonNeume.GorgonDottedLeft, GorgonNeume.GorgonDottedLeftSecondary],
  [GorgonNeume.GorgonDottedRight, GorgonNeume.GorgonDottedRightSecondary],
  [GorgonNeume.Digorgon, GorgonNeume.DigorgonSecondary],
  [GorgonNeume.DigorgonDottedLeft1, GorgonNeume.DigorgonDottedLeft1Secondary],
  [GorgonNeume.DigorgonDottedLeft2, GorgonNeume.DigorgonDottedLeft2Secondary],
  [GorgonNeume.DigorgonDottedRight, GorgonNeume.DigorgonDottedRightSecondary],
  [GorgonNeume.Trigorgon, GorgonNeume.TrigorgonSecondary],
  [GorgonNeume.TrigorgonDottedLeft1, GorgonNeume.TrigorgonDottedLeft1Secondary],
  [GorgonNeume.TrigorgonDottedLeft2, GorgonNeume.TrigorgonDottedLeft2Secondary],
  [GorgonNeume.TrigorgonDottedRight, GorgonNeume.TrigorgonDottedRightSecondary],
]);

export const getSecondaryGorgonNeume = (neume: GorgonNeume | GorgonNeume[]) => {
  const neumes = Array.isArray(neume) ? neume : [neume];

  for (const item of neumes) {
    const secondaryNeume = secondaryGorgonNeumeMap.get(item);

    if (secondaryNeume != null) {
      return secondaryNeume;
    }
  }

  return null;
};

export const getPrimaryNeume = (neume: QuantitativeNeume) =>
  primaryNeumeMap.get(neume) ?? null;

export const getSecondaryNeume = (neume: QuantitativeNeume) =>
  secondaryNeumeMap.get(neume) ?? null;

export const getTertiaryNeume = (neume: QuantitativeNeume) =>
  tertiaryNeumeMap.get(neume) ?? null;

export const isMeasureBarAbove = (neume: QuantitativeNeume) =>
  measureBarAboveNeumes.includes(neume);

// The fthora of these neumes is at their split point, where the bar goes.
const barOnFthoraNeumes: Neume[] = [
  QuantitativeNeume.Hyporoe,
  QuantitativeNeume.OligonPlusHyporoe,
  QuantitativeNeume.PetastiPlusHyporoe,
];

/**
 * Whether a bar above the neume goes on top of its fthora. The music font puts
 * a bar that directly follows a fthora on top of it, so the bar is drawn after
 * the fthora of these neumes, and before the fthora of others.
 */
export const isBarOnFthora = (neume: QuantitativeNeume) =>
  barOnFthoraNeumes.includes(neume);

// The editor's default chromatic interpretation when a fthora is selected.
export function getDefaultChromaticFthoraNote(
  fthora: Fthora | null,
): ScaleNote | null {
  if (fthora?.startsWith('SoftChromaticPa')) {
    return ScaleNote.Ga;
  }
  if (fthora?.startsWith('HardChromaticPa')) {
    return ScaleNote.Pa;
  }
  if (
    fthora?.startsWith('SoftChromaticThi') ||
    fthora?.startsWith('HardChromaticThi')
  ) {
    return ScaleNote.Thi;
  }
  return null;
}
