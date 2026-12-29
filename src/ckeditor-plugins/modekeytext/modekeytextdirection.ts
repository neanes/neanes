import type { Model, ModelRange, ModelWriter } from 'ckeditor5';

import {
  splitTextByDirection,
  type TextDirection,
} from '@/models/ModeKeyTextDirection';

export const TEXT_DIRECTION_MARKER = 'modeKeyTextDirection';

/**
 * Marks the stretches of text that the line sets apart as the page does, so
 * that the browser cannot reorder them across the chips between them. The
 * markers are no part of the content or of the undo steps.
 */
export function markTextDirections(
  model: Model,
  /** The direction of the text the wording's language sets. */
  textDirection: TextDirection,
  /** The direction the chips and texts follow each other in. */
  flowDirection: TextDirection,
) {
  model.document.registerPostFixer((writer) => {
    updateMarkers(model, writer, textDirection, flowDirection);
    return false;
  });
}

export function getTextDirectionOfMarker(markerName: string) {
  return markerName.split(':')[1] as TextDirection;
}

function updateMarkers(
  model: Model,
  writer: ModelWriter,
  textDirection: TextDirection,
  flowDirection: TextDirection,
) {
  const ranges = new Map<string, ModelRange>();
  const root = model.document.getRoot()!;
  let stretch = '';
  let offset = 0;
  const markStretch = () => {
    let start = offset - stretch.length;
    for (const { text, direction } of splitTextByDirection(
      stretch,
      textDirection,
    )) {
      const end = start + text.length;
      // Left-to-right text in a left-to-right line needs nothing.
      if (direction === 'rtl' || flowDirection === 'rtl') {
        ranges.set(
          `${TEXT_DIRECTION_MARKER}:${direction}:${ranges.size}`,
          writer.createRange(
            writer.createPositionAt(root, start),
            writer.createPositionAt(root, end),
          ),
        );
      }
      start = end;
    }
    stretch = '';
  };
  for (const node of root.getChildren()) {
    if (node.is('$text')) {
      stretch += node.data;
    } else {
      markStretch();
    }
    offset += node.offsetSize;
  }
  markStretch();

  for (const marker of [
    ...model.markers.getMarkersGroup(TEXT_DIRECTION_MARKER),
  ]) {
    if (!ranges.has(marker.name)) {
      writer.removeMarker(marker);
    }
  }
  for (const [name, range] of ranges) {
    const marker = model.markers.get(name);
    if (marker == null) {
      writer.addMarker(name, {
        range,
        usingOperation: false,
        affectsData: false,
      });
    } else if (!marker.getRange().isEqual(range)) {
      writer.updateMarker(marker, { range });
    }
  }
}
