import { describe, expect, it } from 'vitest';

import { RichTextBoxElement } from '@/models/Element';
import { richTextFootnoteHtml } from '@/services/RichTextFootnotes';

import {
  getMultipanelChange,
  wouldHideFootnotesWithoutMultipanel,
} from './richTextMultipanel';

function boxWith(values: Partial<RichTextBoxElement>) {
  return Object.assign(new RichTextBoxElement(), values);
}

describe('getMultipanelChange', () => {
  it('moves the text to the center and starts the right panel at the right', () => {
    const change = getMultipanelChange(
      boxWith({ multipanel: true, content: '<p class="a">Verse</p>' }),
    );

    expect(change.content).toBe('');
    expect(change.contentCenter).toBe(
      '<p class="a" style="text-align:center;">Verse</p>',
    );
    expect(change.contentLeft).toBe(
      '<p class="neanes-paragraph-style-default-text"></p>',
    );
    expect(change.contentRight).toBe(
      '<p class="neanes-paragraph-style-default-text" style="text-align:right;"></p>',
    );
  });

  it.each([
    [
      'keeps an alignment',
      '<p style="text-align:right;">A</p>',
      '<p style="text-align:right;">A</p>',
    ],
    [
      'adds to other styles',
      '<p class="a" style="margin-left:40px;">A</p>',
      '<p class="a" style="text-align:center;margin-left:40px;">A</p>',
    ],
    [
      'centers each paragraph',
      '<p>A<br>B</p><p>C</p>',
      '<p style="text-align:center;">A<br>B</p><p style="text-align:center;">C</p>',
    ],
    [
      'leaves table cells alone',
      '<table><tbody><tr><td><p>A</p></td></tr></tbody></table><p>B</p>',
      '<table><tbody><tr><td><p>A</p></td></tr></tbody></table><p style="text-align:center;">B</p>',
    ],
    [
      'accepts single quotes',
      `<p style='margin-left:40px;font-family:"A B"'>A</p>`,
      '<p style="text-align:center;margin-left:40px;font-family:&quot;A B&quot;">A</p>',
    ],
    [
      'accepts uppercase tags',
      '<P CLASS="a">A</P>',
      '<p class="a" style="text-align:center;">A</P>',
    ],
    [
      'keeps an align attribute',
      '<p align="right">A</p>',
      '<p align="right">A</p>',
    ],
    [
      'ignores other attributes that end in style',
      '<p data-style="a">A</p>',
      '<p data-style="a" style="text-align:center;">A</p>',
    ],
    ['accepts empty content', '', ''],
  ])('%s in the center', (_name, content, expected) => {
    expect(
      getMultipanelChange(boxWith({ multipanel: true, content })).contentCenter,
    ).toBe(expected);
  });

  it('restores the side panels after turning it off and on', () => {
    const box = boxWith({ multipanel: true, content: '<p>Verse</p>' });
    Object.assign(box, getMultipanelChange(box), {
      contentLeft: '<p>Left</p>',
      contentRight: '<p>Right</p>',
    });
    const center = box.contentCenter;

    box.multipanel = false;
    Object.assign(box, getMultipanelChange(box));
    expect(box.content).toBe(center);
    expect(box.contentCenter).toBe('');

    box.multipanel = true;
    Object.assign(box, getMultipanelChange(box));
    expect(box.contentLeft).toBe('<p>Left</p>');
    expect(box.contentCenter).toBe(center);
    expect(box.contentRight).toBe('<p>Right</p>');
  });
});

describe('wouldHideFootnotesWithoutMultipanel', () => {
  const html = `<p>A${richTextFootnoteHtml('00000000-0000-4000-8000-000000000001')}</p>`;

  it.each([
    ['contentLeft', true],
    ['contentCenter', false],
    ['contentRight', true],
  ])('checks a footnote in %s', (key, expected) => {
    expect(
      wouldHideFootnotesWithoutMultipanel(
        boxWith({ multipanel: true, [key]: html }),
      ),
    ).toBe(expected);
  });
});
