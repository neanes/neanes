import type { MartyriaElement } from '@/models/Element';
import { type Neume, Note, RootSign, TempoSign } from '@/models/Neumes';
import { fontService } from '@/services/FontService';
import { resolveInitialMartyriaAccessoryLayout } from '@/services/InitialMartyriaPitchMeasurementService';
import { NeumeMappingService } from '@/services/NeumeMappingService';

/** How far signs reach above and below a baseline, in em of the music font. */
export interface MusicSignRoom {
  above: number;
  below: number;
}

const glyphName = (neume: Neume) =>
  NeumeMappingService.getMapping(neume).glyphName;

function include(
  room: MusicSignRoom,
  fontFamily: string,
  neume: Neume,
  base?: Neume,
) {
  if (
    base !== undefined &&
    !fontService.attachesMark(fontFamily, glyphName(base), glyphName(neume))
  ) {
    return;
  }
  const { bBoxNE, bBoxSW } = fontService.getGlyphBBox(
    fontFamily,
    glyphName(neume),
  );
  const drop =
    base === undefined
      ? 0
      : fontService.getMarkOffset(fontFamily, glyphName(base), glyphName(neume))
          .y;
  room.above = Math.max(room.above, bBoxNE[1] - drop);
  room.below = Math.max(room.below, drop - bBoxSW[1]);
}

const plainRooms = new Map<string, MusicSignRoom>();

// The same for every tempo and every note a martyria can show, so that lines
// do not move when the music before an automatic martyria changes.
function getPlainRoom(fontFamily: string) {
  let room = plainRooms.get(fontFamily);
  if (room === undefined) {
    room = { above: 0, below: 0 };
    for (const tempo of Object.values(TempoSign)) {
      if (!tempo.endsWith('Above')) {
        include(room, fontFamily, tempo);
      }
    }
    for (const note of Object.values(Note)) {
      include(room, fontFamily, note);
      for (const rootSign of Object.values(RootSign)) {
        include(room, fontFamily, rootSign, note);
      }
    }
    plainRooms.set(fontFamily, room);
  }
  return room;
}

/** Tempo and martyria signs in text sit where a mode key puts its tempo. */
export function getMusicSignBaselineOffset(fontFamily: string) {
  return resolveInitialMartyriaAccessoryLayout({
    glyphFontSize: 1,
    neumeBaselineCorrection:
      fontService.getMetrics(fontFamily).initialMartyriaBaseline,
  }).baselineOffset;
}

/**
 * How far a sign with everything attached to it can reach from the baseline of
 * the text. `martyria` is null for a tempo, or for any plain sign.
 */
export function getMusicSignRoom(
  fontFamily: string,
  martyria: MartyriaElement | null,
): MusicSignRoom {
  const room = { ...getPlainRoom(fontFamily) };
  if (martyria !== null) {
    for (const mark of [martyria.fthora, martyria.tempo]) {
      if (mark !== null) {
        for (const note of Object.values(Note)) {
          include(room, fontFamily, mark, note);
        }
      }
    }
    if (martyria.quantitativeNeume !== null) {
      include(room, fontFamily, martyria.quantitativeNeume);
      if (martyria.quantitativeNeumeFthora !== null) {
        include(
          room,
          fontFamily,
          martyria.quantitativeNeumeFthora,
          martyria.quantitativeNeume,
        );
      }
    }
  }
  const offset = getMusicSignBaselineOffset(fontFamily);
  return { above: room.above - offset, below: room.below + offset };
}
