import { accessSync, readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import {
  composeFontFamilyCss,
  composeFontStyleCss,
  composeFontStyleCssDeclaration,
} from '@/ckeditor-plugins/fontstyle/fontstyle-util';
import {
  createSystemFontFaceRule,
  fontCatalog,
  listFontStyles,
  listSystemFontFamilies,
  matchFontFaceByStyle,
  normalizeFontFamilyForComparison,
  resolveSelectableStyleFromFaces,
  resolveSystemFontFace,
  selectFontFaceByStyle,
} from '@/services/FontCatalog';
import { loadBundledFontFace } from '@/services/loadBundledFont.testHelper';
import { normalizeFontFamily } from '@/utils/fontFamily';
import {
  normalizeCssFontWeight,
  type ResolvedFontStyle,
  resolveFontStyle,
} from '@/utils/fontStyle';
import { compareFontStyles } from '@/utils/fontStyleAxes';

// The @font-face rules of a stylesheet, with descriptors defaulted as CSS does.
function readDeclaredFaces(stylesheet: string) {
  const url = new URL(`../assets/${stylesheet}`, import.meta.url);
  const css = readFileSync(url, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

  return [...css.matchAll(/@font-face\s*{([^}]*)}/g)].map(([, body]) => {
    const descriptor = (name: string) =>
      new RegExp(`(?:^|;)\\s*${name}\\s*:\\s*([^;]+)`).exec(body)?.[1].trim();
    const source = /url\(['"]?([^'")]+)/.exec(body)![1];

    // Throws for a rule whose url() points at a file that does not exist.
    accessSync(new URL(source, url));

    return {
      cssFontFamily: normalizeFontFamily(descriptor('font-family')!),
      cssFontWeight: normalizeCssFontWeight(descriptor('font-weight')),
      cssFontStyle: descriptor('font-style') ?? 'normal',
      fileName: source.split('/').at(-1)!,
    };
  });
}

function compareFaces(a: ResolvedFontStyle, b: ResolvedFontStyle) {
  const key = (face: ResolvedFontStyle) =>
    `${face.cssFontFamily} | ${face.cssFontWeight} | ${face.cssFontStyle}`;
  return key(a).localeCompare(key(b));
}

describe('FontCatalog bundled fonts', () => {
  // Nothing at runtime reports a bundled face without an @font-face rule: the
  // browser draws the fallback family, document.fonts.load() resolves to an
  // empty list, and document.fonts.check() returns true.
  it('matches the @font-face rules face by face', () => {
    const declared = ['app.css', 'fonts/source-serif.css'].flatMap(
      readDeclaredFaces,
    );
    const cataloged = fontCatalog.bundledFamilies().flatMap((family) =>
      fontCatalog.getStyles(family).map((fontStyle) => ({
        ...resolveFontStyle(family, fontStyle),
        // Neume families deliberately carry no file name in the catalog.
        fileName:
          fontCatalog.getBundledFaceFileName(family, fontStyle) ??
          expect.any(String),
      })),
    );

    expect(declared.sort(compareFaces)).toEqual(cataloged.sort(compareFaces));
  });

  it('lists the bundled families', () => {
    expect(fontCatalog.bundledFamilies()).toEqual([
      'Source Serif',
      'GFS Didot',
      'GFS Porson',
      'Noto Naskh Arabic',
      'Old Standard',
      'Neanes',
      'NeanesStathisSeries',
      'NeanesRTL',
      'NeanesLegacy',
      'NeanesStathisSeriesLegacy',
      'NeanesRTLLegacy',
    ]);
  });

  it('lists only text families as bundled text families', () => {
    expect(fontCatalog.bundledTextFamilies()).toEqual([
      'Source Serif',
      'GFS Didot',
      'GFS Porson',
      'Noto Naskh Arabic',
      'Old Standard',
    ]);
  });

  it('identifies bundled neume aliases independently of font-file mappings', () => {
    expect(fontCatalog.isBundledFamily('Neanes')).toBe(true);
    expect(fontCatalog.isBundledFamily('NeanesLegacy')).toBe(true);
    expect(fontCatalog.isBundledFamily('NeanesStathisSeriesLegacy')).toBe(true);
    expect(fontCatalog.isBundledFamily('Minion Pro')).toBe(false);
  });

  it('excludes bundled families from system family results', async () => {
    const bundledFaces = await Promise.all([
      loadBundledFontFace('GFSDidot.otf'),
      loadBundledFontFace('GFSPorson.otf'),
      loadBundledFontFace('Neanes.otf'),
      loadBundledFontFace('OldStandard-Regular.otf'),
      loadBundledFontFace('SourceSerif4-Regular.otf'),
    ]);

    expect(
      listSystemFontFamilies([
        ...bundledFaces.map((face) => face.family),
        'SOURCE SERIF 4',
        'Avenir',
        'Charter',
      ]),
    ).toEqual(['Avenir', 'Charter']);
  });

  it('lists styles from real font face metadata', async () => {
    const faces = await Promise.all([
      loadBundledFontFace('SourceSerif4-Regular.otf'),
      loadBundledFontFace('SourceSerif4-Semibold.otf'),
      loadBundledFontFace('SourceSerif4-BoldIt.otf'),
    ]);

    expect(listFontStyles(faces)).toEqual([
      'Regular',
      'Semibold',
      'Bold Italic',
    ]);
  });

  it('returns the styles of a bundled family in font-style order', () => {
    const sourceSerifStyles = fontCatalog.getStyles('Source Serif');

    expect(sourceSerifStyles).toHaveLength(60);
    expect(sourceSerifStyles).toEqual(
      [...sourceSerifStyles].sort(compareFontStyles),
    );
    expect(sourceSerifStyles.slice(0, 6)).toEqual([
      'Regular',
      'ExtraLight',
      'Caption ExtraLight',
      'Display ExtraLight',
      'SmText ExtraLight',
      'Subhead ExtraLight',
    ]);
    expect(sourceSerifStyles).toContain('Caption');
    expect(sourceSerifStyles).toContain('Caption Bold Italic');
    expect(sourceSerifStyles).toContain('Display Light');
    expect(sourceSerifStyles).toContain('SmText ExtraLight Italic');
    expect(sourceSerifStyles).toContain('Subhead Black Italic');
    expect(fontCatalog.getStyles('GFS Didot')).toEqual([
      'Regular',
      'Italic',
      'Bold',
      'Bold Italic',
    ]);
    expect(fontCatalog.getStyles('GFS Porson')).toEqual(['Regular']);
    expect(fontCatalog.getStyles('Noto Naskh Arabic')).toEqual([
      'Regular',
      'Bold',
    ]);
    expect(fontCatalog.getStyles('Neanes')).toEqual(['Regular']);
  });

  it('adds selectable synthetic styles only for text families', () => {
    expect(fontCatalog.getSelectableStyles('Noto Naskh Arabic')).toEqual([
      'Regular',
      'Italic',
      'Bold',
      'Bold Italic',
    ]);
    expect(fontCatalog.getSelectableStyles('Neanes')).toEqual(['Regular']);
  });

  it('resolves the real face and synthetic axes behind selectable styles', () => {
    expect(
      fontCatalog.resolveSelectableStyle('Noto Naskh Arabic', 'Bold'),
    ).toEqual({
      baseStyle: 'Bold',
      syntheticBold: false,
      syntheticItalic: false,
    });
    expect(
      fontCatalog.resolveSelectableStyle('Noto Naskh Arabic', 'Italic'),
    ).toEqual({
      baseStyle: 'Regular',
      syntheticBold: false,
      syntheticItalic: true,
    });
    expect(
      fontCatalog.resolveSelectableStyle('Noto Naskh Arabic', 'Bold Italic'),
    ).toEqual({
      baseStyle: 'Bold',
      syntheticBold: false,
      syntheticItalic: true,
    });
    expect(
      fontCatalog.resolveSelectableStyle('Unknown', 'Bold Italic'),
    ).toEqual({
      baseStyle: 'Regular',
      syntheticBold: true,
      syntheticItalic: true,
    });
  });

  it('uses the real CSS-default system face in selectable style labels', () => {
    const faces = [
      { style: 'Book Italic Swashed' },
      { style: 'Light' },
      { style: 'Book' },
      { style: 'Bold' },
    ];

    expect(resolveSelectableStyleFromFaces(faces, 'Regular')).toEqual({
      baseStyle: 'Book',
      syntheticBold: false,
      syntheticItalic: false,
    });
    expect(resolveSelectableStyleFromFaces(faces, 'Bold Italic')).toEqual({
      baseStyle: 'Bold',
      syntheticBold: false,
      syntheticItalic: true,
    });
  });

  it('resolves missing bundled faces through native synthesis', () => {
    expect(fontCatalog.resolveFace('Noto Naskh Arabic', 'Italic')).toEqual({
      cssFamily: 'Noto Naskh Arabic',
      cssFontWeight: undefined,
      cssFontStyle: 'italic',
    });
    expect(
      fontCatalog.resolveExportFace('Noto Naskh Arabic', 'Bold Italic'),
    ).toEqual({
      style: 'Bold',
      postscriptName: 'NotoNaskhArabic-Bold',
      syntheticBold: undefined,
      syntheticItalic: true,
    });
  });

  it('resolves bundled faces to weight/style on the same family', () => {
    expect(fontCatalog.resolveFace('Source Serif', 'Regular')).toEqual({
      cssFamily: 'Source Serif',
      cssFontWeight: undefined,
      cssFontStyle: undefined,
    });
    expect(fontCatalog.resolveFace('Source Serif', 'Bold Italic')).toEqual({
      cssFamily: 'Source Serif',
      cssFontWeight: 'bold',
      cssFontStyle: 'italic',
    });
    expect(fontCatalog.resolveFace('Source Serif', 'Semibold Italic')).toEqual({
      cssFamily: 'Source Serif',
      cssFontWeight: '600',
      cssFontStyle: 'italic',
    });
    expect(
      fontCatalog.resolveFace('Source Serif', 'Caption Bold Italic'),
    ).toEqual({
      cssFamily: 'Source Serif Caption',
      cssFontWeight: 'bold',
      cssFontStyle: 'italic',
    });
    expect(fontCatalog.resolveFace('Source Serif', 'Display Light')).toEqual({
      cssFamily: 'Source Serif Display',
      cssFontWeight: '300',
      cssFontStyle: undefined,
    });
    expect(fontCatalog.resolveFace('Source Serif', 'Extra Light')).toEqual({
      cssFamily: 'Source Serif',
      cssFontWeight: '200',
      cssFontStyle: undefined,
    });
  });

  it('does not substitute a bundled export face when the style is absent', () => {
    expect(fontCatalog.resolveExportFace('GFS Didot', 'Semibold')).toEqual({
      style: 'Semibold',
    });
    expect(fontCatalog.resolveExportFace('GFS Porson', 'Regular')).toEqual({
      style: 'Regular',
      postscriptName: 'GFSPorson-Regular',
    });
  });
});

describe('FontCatalog font feature values', () => {
  it('strips wrapper quotes without removing embedded apostrophes', () => {
    expect(normalizeFontFamilyForComparison(`  "O'Brien   Caption"  `)).toBe(
      "o'brien caption",
    );
    expect(normalizeFontFamilyForComparison("O'Brien Caption")).not.toBe(
      normalizeFontFamilyForComparison('OBrien Caption'),
    );
  });

  it('maps export idents for bundled text and registered exact faces', () => {
    const exactFace = fontCatalog.resolveFace('Minion Pro', 'Caption');
    const regularSystemFace = fontCatalog.resolveFace(
      'Unregistered System Family',
      'Regular',
    );
    const css = fontCatalog.getExportFontFeatureValuesCss();

    expect(css).toContain('@font-feature-values');
    expect(css).toContain('"Old Standard"');
    expect(css).toContain('"GFS Porson"');
    expect(css).toContain('"Source Serif Caption"');
    expect(css).toContain(`"${exactFace.cssFamily}"`);
    expect(css).not.toContain(`"${regularSystemFace.cssFamily}"`);
    expect(css).toContain('@stylistic { stylistic-1: 1;');
    expect(css).toContain('@styleset { ss01: 1;');
    expect(css).toContain('ss20: 20; }');
    expect(css).toContain('@character-variant { cv01: 1;');
    expect(css).toContain('cv99: 99; }');
    expect(css).toContain('@swash { swash-1: 1;');
    expect(css).toContain('@ornaments { ornaments-1: 1;');
    expect(css).toContain('@annotation { annotation-1: 1;');
    expect(css).toContain('annotation-99: 99; } }');
    expect(css).not.toContain('"Neanes"');
    expect(css).not.toContain('"NeanesLegacy"');
    expect(css).not.toContain('"NeanesStathisSeries"');
    expect(css).not.toContain('"NeanesStathisSeriesLegacy"');
    expect(css).not.toContain('NeanesRTL');
    expect(css).not.toContain('NeanesRTLLegacy');
  });

  it('selects real font faces by matching style axes', async () => {
    const faces = await Promise.all([
      loadBundledFontFace('SourceSerif4-Regular.otf'),
      loadBundledFontFace('SourceSerif4-Semibold.otf'),
      loadBundledFontFace('SourceSerif4-BoldIt.otf'),
    ]);

    expect(selectFontFaceByStyle(faces, 'Semibold')?.postscriptName).toBe(
      'SourceSerif4-Semibold',
    );
    expect(selectFontFaceByStyle(faces, 'Italic Bold')?.postscriptName).toBe(
      'SourceSerif4-BoldIt',
    );
    // An unavailable style falls back to the Regular face.
    expect(selectFontFaceByStyle(faces, 'Black')?.postscriptName).toBe(
      'SourceSerif4-Regular',
    );
    expect(selectFontFaceByStyle(faces, null)?.postscriptName).toBe(
      'SourceSerif4-Regular',
    );
    expect(selectFontFaceByStyle([], null)).toBeUndefined();
  });

  // Zapf Renaissance Antiqua has no face named Regular; its text face is Book.
  // Unresolved, an export names no face and fontspec picks Book Italic Swashed.
  it('resolves Regular to the face CSS matching would pick', () => {
    const faces = [
      { style: 'Book Italic Swashed' },
      { style: 'Book Small Caps & Oldstyle Figures' },
      { style: 'Light' },
      { style: 'Book' },
      { style: 'Bold' },
    ];

    const resolved = resolveSystemFontFace(faces, 'Regular');

    expect(resolved.face?.style).toBe('Book');
    expect(resolved.canonicalStyle).toBe('Book');
    expect(resolved.needsFaceAlias).toBe(true);
  });

  it.each([
    ['Light', 'Medium'],
    ['Medium', 'Light'],
  ])(
    'prefers Medium to Light for a Regular request ordered %s, %s',
    (first, second) => {
      const resolved = resolveSystemFontFace(
        [first, second].map((style) => ({ style })),
        'Regular',
      );

      expect(resolved.face?.style).toBe('Medium');
    },
  );

  it('prefers an upright Roman face to Italic', () => {
    const resolved = resolveSystemFontFace(
      [{ style: 'Roman' }, { style: 'Italic' }],
      'Regular',
    );

    expect(resolved.face?.style).toBe('Roman');
  });

  it('leaves a specifically requested style unresolved when absent', () => {
    const resolved = resolveSystemFontFace(
      [{ style: 'Book' }, { style: 'Bold' }],
      'Semibold',
    );

    expect(resolved.face).toBeUndefined();
    expect(resolved.canonicalStyle).toBe('Semibold');
  });

  it('uses the closest real face for synthetic axes', () => {
    const regular = { style: 'Regular' };
    const bold = { style: 'Bold' };

    expect(resolveSystemFontFace([regular], 'Bold Italic')).toMatchObject({
      face: regular,
      syntheticBold: true,
      syntheticItalic: true,
    });
    expect(resolveSystemFontFace([regular, bold], 'Bold Italic')).toMatchObject(
      {
        face: bold,
        syntheticBold: false,
        syntheticItalic: true,
      },
    );
  });

  it.each(['Book', 'Medium', 'Roman'])(
    'resolves generic Italic to the real %s Italic counterpart',
    (defaultStyle) => {
      const italicStyle = `${defaultStyle} Italic`;
      const italic = { style: italicStyle };
      const resolved = resolveSystemFontFace(
        [{ style: defaultStyle }, italic],
        'Italic',
      );

      expect(resolved).toMatchObject({
        face: italic,
        canonicalStyle: italicStyle,
        syntheticBold: false,
        syntheticItalic: false,
      });
    },
  );

  it('prefers a real italic face when Bold Italic needs one synthetic axis', () => {
    const italic = { style: 'Italic' };
    const resolved = resolveSystemFontFace(
      [{ style: 'Regular' }, { style: 'Bold' }, italic],
      'Bold Italic',
    );

    expect(resolved).toMatchObject({
      face: italic,
      canonicalStyle: 'Italic',
      syntheticBold: true,
      syntheticItalic: false,
    });
  });

  it('does not synthesize bold over a real heavier face', () => {
    const extraBold = { style: 'Extra Bold' };
    const resolved = resolveSystemFontFace(
      [{ style: 'Regular' }, extraBold],
      'Bold',
    );

    expect(resolved).toMatchObject({
      face: extraBold,
      canonicalStyle: 'Extra Bold',
      syntheticBold: false,
      syntheticItalic: false,
    });
  });

  it('does not synthesize either axis over a real heavier italic face', () => {
    const blackItalic = { style: 'Black Italic' };
    const resolved = resolveSystemFontFace(
      [{ style: 'Regular' }, blackItalic],
      'Bold Italic',
    );

    expect(resolved).toMatchObject({
      face: blackItalic,
      canonicalStyle: 'Black Italic',
      syntheticBold: false,
      syntheticItalic: false,
    });
  });
});

describe('FontCatalog system font-face registration', () => {
  it('requires exact aliases for enumerated basic system faces', async () => {
    const faces = await Promise.all([
      loadBundledFontFace('SourceSerif4-Regular.otf'),
      loadBundledFontFace('SourceSerif4-BoldIt.otf'),
    ]);

    const regular = resolveSystemFontFace(faces, 'Regular');
    const boldItalic = resolveSystemFontFace(faces, 'Italic Bold');
    const unavailableBasic = resolveSystemFontFace(faces, 'Semibold');
    const unavailableOptical = resolveSystemFontFace([], 'Caption');

    expect(regular.face?.postscriptName).toBe('SourceSerif4-Regular');
    expect(regular.canonicalStyle).toBe('Regular');
    expect(regular.needsFaceAlias).toBe(true);
    expect(boldItalic.face?.postscriptName).toBe('SourceSerif4-BoldIt');
    expect(boldItalic.canonicalStyle).toBe('Bold Italic');
    expect(boldItalic.needsFaceAlias).toBe(true);
    expect(unavailableBasic.needsFaceAlias).toBe(false);
    expect(unavailableOptical.needsFaceAlias).toBe(true);
  });

  it('matches reordered non-basic styles without falling back', async () => {
    const parsedFace = await loadBundledFontFace(
      'SourceSerif4Caption-BoldIt.otf',
    );
    const canonicalFace = {
      ...parsedFace,
      family: 'Source Serif 4',
      style: 'Caption Bold Italic',
    };

    const matched = matchFontFaceByStyle(
      [canonicalFace],
      'Italic Caption Bold',
    );

    expect(matched).toBe(canonicalFace);
    expect(matchFontFaceByStyle([canonicalFace], 'Display Black')).toBe(
      undefined,
    );

    if (matched == null) {
      throw new Error('Expected the reordered style to match');
    }

    const rule = createSystemFontFaceRule(
      `${matched.family} ${matched.style}`,
      matched.style,
      matched,
    );

    expect(rule).toContain(`local("${parsedFace.postscriptName}")`);
    expect(rule).toContain(`local("${parsedFace.fullName}")`);
    expect(rule).toContain('font-family: "Source Serif 4 Caption Bold Italic"');
  });

  it('creates exact-face CSS from real font metadata', async () => {
    const face = await loadBundledFontFace('SourceSerif4Caption-BoldIt.otf');

    expect(
      createSystemFontFaceRule(face.family, 'Caption Bold Italic', face),
    ).toBe(
      '@font-face { font-family: "Source Serif 4 Caption"; src: local("SourceSerif4Caption-BoldIt"), local("Source Serif 4 Caption Bold Italic"), local("Source Serif 4 Caption"); font-weight: 700; font-style: italic; }\n',
    );
  });
});

describe('FontCatalog.splitFace', () => {
  it('treats a known family as Regular', () => {
    expect(fontCatalog.splitFace('Source Serif')).toEqual({
      family: 'Source Serif',
      style: 'Regular',
    });
  });

  it('splits a known family plus a trailing style', () => {
    expect(fontCatalog.splitFace('Source Serif Bold')).toEqual({
      family: 'Source Serif',
      style: 'Bold',
    });
    expect(fontCatalog.splitFace('Source Serif Caption Bold Italic')).toEqual({
      family: 'Source Serif',
      style: 'Caption Bold Italic',
    });
  });

  it('falls back to a heuristic for unknown fonts', () => {
    expect(fontCatalog.splitFace('Minion Pro Semibold')).toEqual({
      family: 'Minion Pro',
      style: 'Semibold',
    });
    expect(fontCatalog.splitFace('Minion Pro')).toEqual({
      family: 'Minion Pro',
      style: 'Regular',
    });
  });
});

describe('composeFontStyleCss', () => {
  it('serializes basic axes as explicit CSS', () => {
    expect(composeFontStyleCss('Source Serif', 'Bold')).toBe(
      'font-family:Source Serif;font-weight:700;font-style:normal;',
    );
    expect(composeFontStyleCss('Source Serif', 'Italic')).toBe(
      'font-family:Source Serif;font-weight:400;font-style:italic;',
    );
    expect(composeFontStyleCss('Source Serif', 'Bold Italic')).toBe(
      'font-family:Source Serif;font-weight:700;font-style:italic;',
    );
    expect(composeFontStyleCss(null, 'Bold')).toBe(
      'font-weight:700;font-style:normal;',
    );
  });

  it('distinguishes explicit Regular from inherited style', () => {
    expect(composeFontStyleCss('GFS Didot', 'Regular')).toBe(
      'font-family:GFS Didot;font-weight:400;font-style:normal;',
    );
    expect(composeFontStyleCss('GFS Didot', undefined)).toBe(
      'font-family:GFS Didot;',
    );
    expect(composeFontStyleCss(null, 'Regular')).toBe(
      'font-weight:400;font-style:normal;',
    );
    expect(composeFontStyleCss(null, undefined)).toBe('');
  });

  it('serializes a neume family like any other family', () => {
    expect(composeFontStyleCss('Neanes', 'Regular')).toBe(
      'font-family:Neanes;font-weight:400;font-style:normal;',
    );
  });

  it('uses the base family plus weight/style for weight-only system styles', () => {
    expect(composeFontStyleCss('Minion Pro', 'Semibold')).toBe(
      'font-family:Minion Pro;font-weight:600;font-style:normal;',
    );
    expect(composeFontStyleCss('Minion Pro', 'Light Italic')).toBe(
      'font-family:Minion Pro;font-weight:300;font-style:italic;',
    );
  });

  it('uses an exact face name when the style has non-weight tokens', () => {
    expect(composeFontStyleCss('Minion Pro', 'Bold Italic Caption')).toBe(
      "font-family:'Minion Pro Bold Italic Caption', Minion Pro;font-weight:700;font-style:italic;",
    );
    expect(composeFontStyleCss('Minion Pro', 'Display')).toBe(
      "font-family:'Minion Pro Display', Minion Pro;font-weight:400;font-style:normal;",
    );
    expect(composeFontStyleCss('Source Serif', 'Caption Bold Italic')).toBe(
      "font-family:'Source Serif Caption', Source Serif;font-weight:700;font-style:italic;",
    );
  });

  it('does not serialize familyless non-basic styles', () => {
    expect(composeFontStyleCss(null, 'Semibold')).toBe('');
    expect(composeFontStyleCss(null, 'Caption')).toBe('');
  });

  it('keeps family and non-basic style CSS separately composable', () => {
    expect(composeFontFamilyCss('Minion Pro', 'Semibold')).toBe(
      'font-family:Minion Pro;',
    );
    expect(composeFontFamilyCss('Minion Pro', 'Caption')).toBe(
      "font-family:'Minion Pro Caption', Minion Pro;",
    );
    expect(composeFontFamilyCss('Source Serif', 'Caption Bold Italic')).toBe(
      "font-family:'Source Serif Caption', Source Serif;",
    );
    expect(
      composeFontStyleCssDeclaration('Minion Pro,Neanes', 'Semibold'),
    ).toBe('font-weight:600;font-style:normal;');
    expect(composeFontStyleCssDeclaration('Minion Pro,Neanes', 'Bold')).toBe(
      'font-weight:700;font-style:normal;',
    );
  });
});
