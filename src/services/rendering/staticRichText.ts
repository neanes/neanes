import type { InjectionKey } from 'vue';

import type { RichTextBoxElement } from '@/models/Element';

import { activeTextBoxContent } from './textBoxMeasurement';

export type StaticRichTextPanelName = 'left' | 'center' | 'right';

export interface StaticRichTextPanel {
  // Attributes of the editor's editable root, such as lang, dir and classes.
  attributes: Record<string, string>;
  html: string;
}

// How the panels of a multipanel box share its width.
export interface RichTextPanelLayout {
  // The width of the wider side's text and its gap, or 0 with no side text.
  sideWidth: number;
  centerEmpty: boolean;
}

// The DOM a measurement editor rendered for one box, reused to print the box
// without starting an editor for it.
export interface StaticRichTextRendering {
  fontSize: string;
  panelLayout: RichTextPanelLayout;
  panels: Partial<Record<StaticRichTextPanelName, StaticRichTextPanel>> & {
    center: StaticRichTextPanel;
  };
}

// Everything about the box that changes its rendering. Score-wide settings
// are constant within one export renderer.
function renderingSignature(box: RichTextBoxElement) {
  return JSON.stringify([
    activeTextBoxContent(box),
    box.width,
    box.multipanel,
    box.scrollable,
    box.footnoteMarkers,
  ]);
}

// Renderings captured during measurement, keyed by box and template variant
// (see getTextBoxVariants). A rendering is used only while the box still
// matches what was measured; otherwise printing starts an editor as usual.
export class StaticRichTextStore {
  private readonly renderings = new WeakMap<
    RichTextBoxElement,
    Map<
      string | undefined,
      { signature: string; rendering: StaticRichTextRendering }
    >
  >();

  set(
    box: RichTextBoxElement,
    variant: string | undefined,
    rendering: StaticRichTextRendering,
  ) {
    const variants = this.renderings.get(box) ?? new Map();
    this.renderings.set(box, variants);
    variants.set(variant, { signature: renderingSignature(box), rendering });
  }

  get(box: RichTextBoxElement, variant: string | undefined) {
    const entry = this.renderings.get(box)?.get(variant);
    return entry?.signature === renderingSignature(box)
      ? entry.rendering
      : undefined;
  }
}

export const staticRichTextKey: InjectionKey<StaticRichTextStore> = Symbol();
