import {
  type DropCapElement,
  ElementType,
  type ImageBoxElement,
  type NoteElement,
  type RichTextBoxElement,
  type ScoreElement,
  TextBoxAlignment,
  TextBoxElement,
} from '@/models/Element';
import type { Page } from '@/models/Page';
import type { Workspace } from '@/models/Workspace';
import { activeRichTextContentKeys } from '@/services/RichTextFootnotes';
import { replaceTokens, type TokenMetadata } from '@/utils/replaceTokens';

import { forEachPageElement } from './textBoxMeasurement';

// Loads and decodes every image under root, so printing fails on a broken
// image. CKEditor marks sized images as lazy, and a hidden renderer never
// scrolls them into view, so they would not load and decode() would not settle.
export function loadImages(root: ParentNode) {
  const images = [...root.querySelectorAll('img')];
  for (const image of images) {
    image.loading = 'eager';
  }
  return Promise.all(images.map((image) => image.decode()));
}

// Waits for the images under root whose loaded dimensions change the layout:
// those without both width and height attributes. Sized images lay out at
// their attributes, so a slow one does not hold up measurement. A broken
// image keeps its fallback size; printing reports it.
export function loadUnsizedImages(root: ParentNode) {
  const images = [...root.querySelectorAll('img')].filter(
    (image) =>
      !image.complete &&
      !(image.hasAttribute('width') && image.hasAttribute('height')),
  );
  return Promise.all(
    images.map(
      (image) =>
        new Promise<void>((resolve) => {
          image.addEventListener('load', () => resolve(), { once: true });
          image.addEventListener('error', () => resolve(), { once: true });
          image.loading = 'eager';
        }),
    ),
  );
}

// The alignment the renderer substitutes tokens with in each panel.
const panelAlignments = {
  contentLeft: TextBoxAlignment.Left,
  contentCenter: TextBoxAlignment.Center,
  contentRight: TextBoxAlignment.Right,
} as const;

// The HTML an element renders, with page tokens substituted as printed. Plain
// text fields render as HTML too, so an imported file can put images in them.
function renderedHtml(
  element: ScoreElement,
  metadata: TokenMetadata | undefined,
): string[] {
  switch (element.elementType) {
    case ElementType.RichTextBox:
    case ElementType.TextBox: {
      const box = element as RichTextBoxElement | TextBoxElement;
      // Rich text centers its single and lower panels' tokens; plain text
      // uses its own alignment.
      const alignment =
        box instanceof TextBoxElement
          ? box.computedAlignment
          : TextBoxAlignment.Center;
      return activeRichTextContentKeys(box).map((key) =>
        metadata === undefined
          ? box[key]
          : replaceTokens(
              box[key],
              metadata,
              key in panelAlignments
                ? panelAlignments[key as keyof typeof panelAlignments]
                : alignment,
            ),
      );
    }
    case ElementType.Note: {
      const note = element as NoteElement;
      return [note.lyrics, ...note.annotations.map(({ text }) => text)];
    }
    case ElementType.DropCap:
      return [(element as DropCapElement).content];
    default:
      return [];
  }
}

// The sources of the images printed elements draw: image boxes, and images in
// the HTML each element renders.
export function getImageSources(
  elements: Iterable<[ScoreElement, TokenMetadata | undefined]>,
) {
  const sources = new Set<string>();
  const parser = new DOMParser();
  for (const [element, metadata] of elements) {
    if (element.elementType === ElementType.ImageBox) {
      sources.add((element as ImageBoxElement).data);
      continue;
    }
    for (const html of renderedHtml(element, metadata)) {
      // Tag names are case-insensitive.
      if (/<img/i.test(html)) {
        for (const image of parser
          .parseFromString(html, 'text/html')
          .querySelectorAll('img[src]')) {
          sources.add(image.getAttribute('src')!);
        }
      }
    }
  }
  return sources;
}

// The elements printed on the pages, with the token metadata each is printed
// with, including the header and footer each page resolves to and its
// footnote bodies.
export function getPageElements(workspace: Workspace, pages: Page[]) {
  const elements: [ScoreElement, TokenMetadata | undefined][] = [];
  forEachPageElement(workspace, pages, (element, metadata) =>
    elements.push([element, metadata]),
  );
  return elements;
}

// Decodes running at once. Each bitmap is released once checked, so peak
// memory stays at a few images however many there are.
const decodeConcurrency = 4;

// Decodes images without rendering them, rejecting on the first malformed
// one. For layouts that report rendering failures but print nothing. Kept out
// of height measurement, which waits only for unsized images. Aborting stops
// starting new decodes and rejects with the signal's reason. onDecoded is
// called after each image, so callers can restart stall deadlines.
export async function decodeImages(
  sources: Iterable<string>,
  options?: { signal?: AbortSignal; onDecoded?: () => void },
) {
  const remaining = sources[Symbol.iterator]();
  let failed = false;
  async function decodeNext() {
    // The shared iterator hands each source to exactly one worker.
    for (let next = remaining.next(); !next.done; next = remaining.next()) {
      if (failed) {
        return;
      }
      options?.signal?.throwIfAborted();
      const image = new Image();
      image.src = next.value;
      try {
        await image.decode();
      } catch (error) {
        failed = true;
        throw error;
      }
      options?.onDecoded?.();
    }
  }
  await Promise.all(Array.from({ length: decodeConcurrency }, decodeNext));
}
