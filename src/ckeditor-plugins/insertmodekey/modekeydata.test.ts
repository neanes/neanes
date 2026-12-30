import { describe, expect, it } from 'vitest';

import { ModeKeyElement } from '@/models/Element';

import {
  deserializeModeKeyAttributes,
  extractModeKeyElementsFromHtml,
  getModeKeyAttributeChanges,
  getModeKeyModelAttributes,
  getModeKeyReplacementAttributes,
  locateModeKeysInHtml,
  modeKeyHtml,
  rewriteModeKeyAttributesInHtml,
  serializeModeKeyAttributes,
  toModeKeyEditorAttributes,
} from './modekeydata';

describe('embedded mode key data', () => {
  it('round-trips the complete editable payload', () => {
    const element = new ModeKeyElement();
    element.templateId = 42;
    element.fontSize = 18;
    element.lineHeight = 1.5;
    element.color = '#123456';
    element.strokeWidth = 0.5;
    element.bpm = 96;
    element.initialMartyriaStyleId = 'custom-style';
    element.ignoreAttractions = true;
    element.permanentEnharmonicZo = true;

    const attributes = getModeKeyModelAttributes(element);
    const serialized = serializeModeKeyAttributes(attributes);

    expect(deserializeModeKeyAttributes(serialized)).toEqual(attributes);

    const extracted = extractModeKeyElementsFromHtml(
      `<p>before <span class="neanes-ck-mode-key" data-neanes-mode-key="${serialized}"></span> after</p>`,
    );

    expect(extracted).toHaveLength(1);
    expect(getModeKeyModelAttributes(extracted[0])).toEqual(attributes);
  });

  it.each([1.5, null, undefined])(
    'keeps a line height of %s apart from the others',
    (lineHeight) => {
      const element = new ModeKeyElement();
      element.lineHeight = lineHeight;

      const [loaded] = extractModeKeyElementsFromHtml(modeKeyHtml(element));

      expect(loaded.lineHeight).toBe(lineHeight);
    },
  );

  it('inherits the line height when the saved one is not valid', () => {
    for (const lineHeight of [0, -1, '2', null]) {
      const [loaded] = extractModeKeyElementsFromHtml(
        `<span class="neanes-ck-mode-key" data-neanes-mode-key="${serializeModeKeyAttributes({ lineHeight })}"></span>`,
      );

      expect(loaded.lineHeight).toBeUndefined();
    }
  });

  it('keeps the text added to a key, and leaves it out when there is none', () => {
    const element = new ModeKeyElement();
    expect(getModeKeyModelAttributes(element)).not.toHaveProperty(
      'modeKeyContent',
    );

    element.content = [
      { kind: 'modeName' },
      { kind: 'text', text: ' (Enharmonic). ', fontStyle: 'Italic' },
      { kind: 'modeSign' },
      { kind: 'startingNote' },
    ];
    const [loaded] = extractModeKeyElementsFromHtml(modeKeyHtml(element));
    expect(loaded.content).toEqual(element.content);
    // Changing the initial martyria replaces every attribute.
    expect(getModeKeyReplacementAttributes(loaded).modeKeyContent).toEqual(
      element.content,
    );
    expect(getModeKeyAttributeChanges({ content: null })).toEqual({
      modeKeyContent: null,
    });
  });

  it('drops added text that does not hold every part once', () => {
    for (const modeKeyContent of [
      'text',
      [{ kind: 'modeName' }],
      [{ kind: 'modeName' }, { kind: 'modeName' }, { kind: 'startingNote' }],
    ]) {
      const serialized = serializeModeKeyAttributes({
        templateId: 7,
        modeKeyContent,
      });
      expect(deserializeModeKeyAttributes(serialized)).toEqual({
        templateId: 7,
      });
      const [loaded] = extractModeKeyElementsFromHtml(
        `<span class="neanes-ck-mode-key" data-neanes-mode-key="${encodeURIComponent(
          JSON.stringify({ version: 1, attributes: { modeKeyContent } }),
        )}"></span>`,
      );
      expect(loaded.content).toBeNull();
    }
  });

  it('changes only the given properties', () => {
    expect(getModeKeyAttributeChanges({ color: '#123456', bpm: 90 })).toEqual({
      fontColor: '#123456',
      bpm: 90,
    });
    // Blank is a value, while clearing removes the attribute.
    expect(getModeKeyAttributeChanges({ lineHeight: null })).toEqual({
      lineHeight: 'normal',
    });
    expect(getModeKeyAttributeChanges({ lineHeight: undefined })).toEqual({
      lineHeight: undefined,
    });
  });

  it('ignores malformed and unsupported payloads', () => {
    expect(deserializeModeKeyAttributes('%7Bbad')).toBeNull();
    expect(
      deserializeModeKeyAttributes(
        encodeURIComponent(JSON.stringify({ version: 2, attributes: {} })),
      ),
    ).toBeNull();
  });

  it('rewrites valid payloads without disturbing surrounding html', () => {
    const serialized = serializeModeKeyAttributes({
      initialMartyriaStyleId: 'deleted-style',
      fontSize: 14,
    });
    const html = `<p>x<span class="neanes-ck-mode-key" data-neanes-mode-key='${serialized}'></span>y</p>`;

    const rewritten = rewriteModeKeyAttributesInHtml(html, (attributes) => ({
      ...attributes,
      initialMartyriaStyleId: null,
    }));
    const [element] = extractModeKeyElementsFromHtml(rewritten);

    expect(rewritten).toMatch(
      /^<p>x<span class="neanes-ck-mode-key" data-neanes-mode-key="[^"]+"><\/span>y<\/p>$/u,
    );
    expect(element.initialMartyriaStyleId).toBeNull();
    expect(element.fontSize).toBe(14);
  });

  it('converts CKEditor CSS sizes to finite pixel geometry', () => {
    const serialized = serializeModeKeyAttributes({ fontSize: '20pt' });
    const attributes = deserializeModeKeyAttributes(serialized);

    expect(attributes?.fontSize).toBeCloseTo(26.6667, 3);
    expect(
      getModeKeyModelAttributes(
        extractModeKeyElementsFromHtml(
          `<span class="neanes-ck-mode-key" data-neanes-mode-key="${serialized}"></span>`,
        )[0],
      ).fontSize,
    ).toBeCloseTo(26.6667, 3);
  });

  it('writes pixel CSS values into the CKEditor model', () => {
    expect(toModeKeyEditorAttributes({ fontSize: 24 })).toEqual({
      fontSize: '24px',
    });
    expect(toModeKeyEditorAttributes({ fontSize: null })).toEqual({
      fontSize: null,
    });
  });

  it('clears attributes omitted by a replacement mode key', () => {
    const element = new ModeKeyElement();
    element.note = null;
    element.fthoraAboveNote = null;

    const attributes = getModeKeyReplacementAttributes(element);

    expect(attributes.note).toBeNull();
    expect(attributes.fthoraAboveNote).toBeNull();
    expect(attributes.mode).toBe(element.mode);
  });

  it('locates only classed widget spans, as the editor upcast does', () => {
    const data = serializeModeKeyAttributes({ templateId: 7 });
    const html = `<p><span data-neanes-mode-key="${data}"></span>${modeKeyHtml(new ModeKeyElement())}</p>`;

    expect(locateModeKeysInHtml(html)).toHaveLength(1);
  });

  it('ends an unclosed widget span at its implicit close', () => {
    const widget = modeKeyHtml(new ModeKeyElement());
    const unclosed = widget.replace('</span>', '');
    const atEnd = `<p>x${unclosed}tail`;
    const beforeParagraphEnd = `<p>x${unclosed}</p><p>y</p>`;

    expect(locateModeKeysInHtml(atEnd)[0].end).toBe(atEnd.length);
    expect(locateModeKeysInHtml(beforeParagraphEnd)[0].end).toBe(
      beforeParagraphEnd.indexOf('</p>'),
    );
  });
});
