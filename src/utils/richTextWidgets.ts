import { Parser } from 'htmlparser2';

import { applyHtmlEdits } from './htmlEdits';

export interface LocatedWidget<T> {
  data: T;
  start: number;
  end: number;
}

/** A widget payload as an attribute value that needs no more escaping. */
export function serializeWidgetPayload(payload: unknown) {
  return encodeURIComponent(JSON.stringify(payload)).replaceAll("'", '%27');
}

export function widgetHtml(
  className: string,
  dataAttribute: string,
  data: string,
) {
  return `<span class="${className}" ${dataAttribute}="${data}"></span>`;
}

/**
 * The widget spans of one kind in rich text HTML, with the source range of
 * each. Matches the editor upcast, which keeps only classed widget spans with
 * a readable payload.
 */
export function locateWidgetsInHtml<T>(
  html: string,
  {
    className,
    dataAttribute,
    deserialize,
  }: {
    className: string;
    dataAttribute: string;
    deserialize: (value: string | undefined) => T | null;
  },
): LocatedWidget<T>[] {
  const widgets: LocatedWidget<T>[] = [];
  if (!html.includes(dataAttribute)) {
    return widgets;
  }

  let depth = 0;
  let open: { data: T; start: number; depth: number } | undefined;
  const parser = new Parser({
    onopentag(name, attributes) {
      depth++;
      if (
        name !== 'span' ||
        open !== undefined ||
        !attributes.class?.split(/\s+/).includes(className)
      ) {
        return;
      }
      const data = deserialize(attributes[dataAttribute]);
      if (data !== null) {
        open = { data, start: parser.startIndex, depth };
      }
    },
    onclosetag(_name, implied) {
      if (open?.depth === depth) {
        widgets.push({
          data: open.data,
          start: open.start,
          end: implied ? parser.startIndex : parser.endIndex + 1,
        });
        open = undefined;
      }
      depth--;
    },
  });
  parser.end(html);
  return widgets;
}

/**
 * Replaces each located widget with the markup `replace` returns, or leaves it
 * as it is when `replace` returns null.
 */
export function replaceWidgetsInHtml<T extends { start: number; end: number }>(
  html: string,
  widgets: readonly T[],
  replace: (widget: T, index: number) => string | null,
) {
  return applyHtmlEdits(
    html,
    widgets.flatMap((widget, index) => {
      const text = replace(widget, index);
      return text === null
        ? []
        : [{ start: widget.start, end: widget.end, text }];
    }),
  );
}
