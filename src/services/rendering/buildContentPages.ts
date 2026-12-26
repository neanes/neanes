export interface PaginationLine {
  height: number;
  // How far the line is drawn below its height, because of a negative gap.
  overhang: number;
  pageBreak: boolean;
  footnoteIds: string[];
  chapterMarker: string | null;
  // The first line of a multiline drop cap reserves its continuation span.
  additionalHeight: number;
  continuationLines: number;
}

export interface PageReservation {
  extraHeaderHeightPx: number;
  extraFooterHeightPx: number;
}

export interface ContentPage {
  lines: { index: number; top: number }[];
  // Bottom of the placed content, including any drop-cap span or overhang.
  contentBottom: number;
  footnoteIds: string[];
  footnoteOverflow: boolean;
  reservation: PageReservation;
}

// Select pages using prepared dimensions only. Element coordinates and previous
// element.page assignments are neither inputs nor outputs of this calculation.
export function buildContentPages(
  lines: readonly PaginationLine[],
  footnoteHeights: ReadonlyMap<string, number>,
  constraints: {
    innerPageHeight: number;
    footnoteSpacing: number;
    breaksBefore?: ReadonlySet<number>;
    onOverflowBreak?: (
      index: number,
      first: number,
      excess: number,
      groupEnd: number,
    ) => void;
    getReservation: (
      physicalPageNumber: number,
      isChapterOpening: boolean,
    ) => PageReservation;
  },
): ContentPage[] {
  const pages: ContentPage[] = [];
  const createPage = (): ContentPage => ({
    lines: [],
    contentBottom: 0,
    footnoteIds: [],
    footnoteOverflow: false,
    reservation: constraints.getReservation(pages.length + 1, false),
  });
  let page = createPage();
  pages.push(page);
  let height = 0;
  let ids = new Set<string>();
  let explicitBreak = false;
  let previousChapter = '';
  let firstChapter: string | null = null;
  const reserveForChapter = (chapter: string | null) =>
    firstChapter != null || chapter == null || chapter === previousChapter
      ? page.reservation
      : constraints.getReservation(pages.length, true);
  const availableHeight = (reservation: PageReservation) =>
    constraints.innerPageHeight -
    reservation.extraHeaderHeightPx -
    reservation.extraFooterHeightPx;
  const sectionHeight = (ids: Set<string>) =>
    ids.size === 0
      ? 0
      : [...ids].reduce((sum, id) => sum + footnoteHeights.get(id)!, 0) +
        constraints.footnoteSpacing;
  const overflow = (
    candidate: PaginationLine,
    groupIds: string[],
    chapter: string | null,
  ) => {
    const requiredIds = new Set([...ids, ...groupIds]);
    const candidateBottom =
      height +
      candidate.height +
      candidate.additionalHeight +
      candidate.overhang;
    const fitBottom =
      requiredIds.size > 0
        ? Math.max(page.contentBottom, candidateBottom)
        : candidateBottom;
    return (
      fitBottom +
      sectionHeight(requiredIds) -
      availableHeight(reserveForChapter(chapter))
    );
  };
  for (let index = 0; index < lines.length;) {
    const candidate = lines[index];
    const group = lines.slice(index, index + candidate.continuationLines + 1);
    const breakIndex = group.findIndex((line) => line.pageBreak);
    if (breakIndex !== -1) {
      group.length = breakIndex + 1;
    }
    const groupIds = group.flatMap((line) => line.footnoteIds);
    const groupChapter =
      group.find((line) => line.chapterMarker != null)?.chapterMarker ?? null;
    const excess = overflow(candidate, groupIds, groupChapter);
    const first = page.lines[0];
    const remembered = constraints.breaksBefore?.has(index);
    let groupFits = excess <= 0;
    if (explicitBreak || (first && (remembered || !groupFits))) {
      if (first && !explicitBreak && !remembered) {
        constraints.onOverflowBreak?.(
          index,
          first.index,
          excess,
          index + group.length,
        );
      }
      previousChapter = firstChapter ?? previousChapter;
      firstChapter = null;
      page = createPage();
      pages.push(page);
      height = 0;
      ids = new Set();
      groupFits = overflow(candidate, groupIds, groupChapter) <= 0;
    }

    // Place fitting continuation lines with the reservation they were tested
    // against. If the group is too tall on an empty page, place one line and
    // let the remaining lines paginate normally.
    const chapter = groupFits ? groupChapter : candidate.chapterMarker;
    if (firstChapter == null && chapter != null) {
      page.reservation = reserveForChapter(chapter);
      firstChapter = chapter;
    }
    for (const line of groupFits ? group : [candidate]) {
      page.lines.push({ index, top: height });
      index++;
      line.footnoteIds.forEach((id) => ids.add(id));
      height += line.height;
      page.contentBottom = Math.max(
        page.contentBottom,
        height + line.additionalHeight + line.overhang,
      );
      explicitBreak = line.pageBreak;
    }
    page.footnoteIds = [...ids];
    page.footnoteOverflow =
      ids.size > 0 &&
      page.contentBottom + sectionHeight(ids) >
        availableHeight(page.reservation);
  }
  if (explicitBreak) {
    pages.push(createPage());
  }
  return pages;
}
