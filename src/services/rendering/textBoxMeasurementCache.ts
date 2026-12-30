import { RichTextBoxElement, type ScoreElement } from '@/models/Element';
import type { Page } from '@/models/Page';
import type { Workspace } from '@/models/Workspace';

import {
  activeTextBoxContent,
  getResizableTextBoxes,
  getTextBoxVariants,
  type MeasuredTextBox,
  richTextBoxHeightCap,
  type TextBoxHeightMeasurement,
  type TextBoxMeasurementVariants,
} from './textBoxMeasurement';

function getMeasurementVariants(workspace: Workspace, pages?: Page[]) {
  const resizable = getResizableTextBoxes(workspace.score);
  if (pages === undefined) {
    return new Map(resizable.map((box) => [box, new Set([undefined])]));
  }
  const variants = getTextBoxVariants(workspace, pages, new Set(resizable));
  return new Map(
    [...variants].map(([box, boxVariants]) => [
      box,
      new Set(boxVariants.keys()),
    ]),
  );
}

function boxStyleAndContent(box: MeasuredTextBox, richTextStyle: string) {
  return JSON.stringify([
    box.elementType,
    box.multipanel,
    activeTextBoxContent(box),
    box instanceof RichTextBoxElement
      ? [richTextStyle, box.languageCode, box.textDirection]
      : [
          box.minHeight,
          box.computedAlignment,
          box.computedFontFamily,
          box.computedFontSize,
          box.computedFontWeight,
          box.computedFontStyle,
          box.computedLineHeight,
          box.computedFontVariantCaps,
          box.computedFontVariantNumeric,
          box.computedFontVariantLigatures,
          box.computedFontVariantAlternates,
        ],
  ]);
}

type CachedBox = {
  content: string;
  // Least recently used first.
  heights: Map<string, number>;
  // Variants of the box's last template measurement, kept room for.
  variants: number;
};

// Heights retained beyond the current variants, for moving boxes and
// changing labels.
const spareHeights = 16;

function reuseHeight(entry: CachedBox, key: string) {
  const height = entry.heights.get(key);
  if (height !== undefined) {
    // Reinsert, so eviction removes heights this pass does not use first.
    entry.heights.delete(key);
    entry.heights.set(key, height);
  }
  return height;
}

// Keep raw measurements, separate from any height floors or breaks used
// to make a particular pagination trial converge.
export class TextBoxMeasurementCache {
  private boxes = new WeakMap<ScoreElement, CachedBox>();

  clear() {
    this.boxes = new WeakMap();
  }

  async measure(
    workspace: Workspace,
    pages: Page[] | undefined,
    originals: ReadonlyMap<ScoreElement, ScoreElement>,
    editor: { fonts: string[]; language: string },
    measureMissing: (
      boxes: ReadonlySet<MeasuredTextBox>,
      variants: TextBoxMeasurementVariants,
    ) => Promise<TextBoxHeightMeasurement[]>,
    isCurrent: () => boolean,
  ) {
    const { score } = workspace;
    const { pageSetup } = score;
    const richTextStyle = JSON.stringify([
      editor,
      pageSetup.neumeDefaultFontFamily,
      // The default size of music signs, and the space around them.
      pageSetup.neumeDefaultFontSize,
      pageSetup.neumeDefaultSpacing,
      pageSetup.melkiteRtl,
      pageSetup.numerals,
      score.paragraphStyles,
    ]);
    const footnoteBoxes = new Set(
      score.footnotes.flatMap((footnote) => footnote.staff.elements),
    );
    const cached: TextBoxHeightMeasurement[] = [];
    // keyOf gives the cache key for a measured height: one per rich-text
    // variant, or one for the whole set of plain-text heights.
    const missing = new Map<
      MeasuredTextBox,
      {
        entry: CachedBox;
        keyOf: (variant: string | undefined) => string;
      }
    >();
    const missingVariants = new Map<MeasuredTextBox, Set<string | undefined>>();

    for (const [box, variants] of getMeasurementVariants(workspace, pages)) {
      const original = originals.get(box)!;
      const content = boxStyleAndContent(box, richTextStyle);
      let entry = this.boxes.get(original);
      if (entry?.content !== content) {
        entry = { content, heights: new Map(), variants: 0 };
        this.boxes.set(original, entry);
      }
      const footnoteBody = footnoteBoxes.has(box);
      const geometry = JSON.stringify([
        pages !== undefined,
        box.width,
        box instanceof RichTextBoxElement
          ? [
              richTextBoxHeightCap(box, pageSetup, footnoteBody, box.y),
              footnoteBody,
              Object.keys(box.footnoteMarkers)
                .sort()
                .map((id) => [id, box.footnoteMarkers[id].width]),
              box.resolvedMusicSigns,
            ]
          : null,
      ]);
      if (pages !== undefined && box instanceof RichTextBoxElement) {
        // Rich-text template variants are measured one at a time, so a new
        // page (such as one more page number) measures only its own variant.
        const keyOf = (variant: string | undefined) =>
          variant === undefined ? geometry : `${geometry}\0${variant}`;
        entry.variants = variants.size;
        const boxMissing = new Set<string | undefined>();
        for (const variant of variants) {
          const height = reuseHeight(entry, keyOf(variant));
          if (height === undefined) {
            boxMissing.add(variant);
          } else {
            cached.push({ element: box, width: box.width, height, variant });
          }
        }
        if (boxMissing.size > 0) {
          missing.set(box, { entry, keyOf });
          missingVariants.set(box, boxMissing);
        }
        continue;
      }
      // Plain text on template pages is measured on every page at once, so
      // its heights are kept for the whole set of variants.
      const key = JSON.stringify([
        geometry,
        [...variants].filter((variant) => variant !== undefined).sort(),
      ]);
      const height = reuseHeight(entry, key);
      if (height === undefined) {
        missing.set(box, { entry, keyOf: () => key });
      } else {
        cached.push({ element: box, width: box.width, height });
      }
    }

    if (missing.size === 0) {
      return cached;
    }
    const fresh = await measureMissing(
      new Set(missing.keys()),
      missingVariants,
    );
    if (!isCurrent()) {
      throw new Error('LAYOUT_MEASUREMENT_STALE');
    }
    // Plain text on template pages has a height per page. Reconciliation
    // uses their maximum, so that is the value to reuse for this set of pages.
    const heights = new Map<MeasuredTextBox, Map<string, number>>();
    for (const { element, width, height, variant } of fresh) {
      if (element.width !== width) {
        continue;
      }
      const key = missing.get(element)!.keyOf(variant);
      const boxHeights = heights.get(element) ?? new Map<string, number>();
      heights.set(element, boxHeights);
      boxHeights.set(key, Math.max(boxHeights.get(key) ?? 0, height));
    }
    for (const [element, boxHeights] of heights) {
      const { entry } = missing.get(element)!;
      for (const [key, height] of boxHeights) {
        // Keep room for every variant of the last repeated template, even
        // while the box is measured outside template pages, so switching
        // back reuses them.
        while (entry.heights.size >= spareHeights + entry.variants) {
          entry.heights.delete(entry.heights.keys().next().value!);
        }
        entry.heights.set(key, height);
      }
    }
    return [...cached, ...fresh];
  }
}
