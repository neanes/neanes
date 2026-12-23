// The part of bar-parity.mjs that runs inside each editor build. The function
// is sent to the renderer as source text, so it can use only its argument.
// `api` holds the build's own modules (see parity-build.mjs).
export function createBarParity(api) {
  const { LayoutService } = api.LayoutService;
  const { SaveService } = api.SaveService;
  const { isMeasureBarAbove, measureBarAboveToLeft } = api.NeumeReplacements;
  const isBranch = api.BarEditing !== undefined;

  const glyphs = {
    h: 'MeasureBarTop',
    f: 'MeasureBarRight',
    d: 'MeasureBarShortDouble',
    D: 'MeasureBarDouble',
    t: 'MeasureBarShortTheseos',
    T: 'MeasureBarTheseos',
  };
  const note = (neume) => () =>
    Object.assign(new api.Element.NoteElement(), { quantitativeNeume: neume });
  const martyria = (fields) => () =>
    Object.assign(new api.Element.MartyriaElement(), fields);
  const kinds = {
    I: note('Ison'),
    H: note('Hyporoe'),
    m: martyria({}),
    R: martyria({ alignRight: true }),
    T: martyria({ alignRight: true, tempo: 'VerySlowAbove' }),
    D: () => Object.assign(new api.Element.DropCapElement(), { content: 'A' }),
  };

  // A score with one element per letter of `sequence`; `breaks` has a bit for
  // each element followed by a line break.
  function createScore({ sequence, breaks, width }) {
    const score = new api.Score.Score();
    const { pageSetup } = score;
    pageSetup.rightMargin = pageSetup.pageWidth - pageSetup.leftMargin - width;
    score.staff.elements = [...sequence].map((kind, index) => {
      const element = kinds[kind]();
      element.index = index;
      element.id = index + 1;
      element.lineBreak = (breaks & (1 << index)) !== 0;
      return element;
    });
    return score;
  }

  function save(score) {
    return JSON.parse(JSON.stringify(SaveService.SaveScoreToJson(score)));
  }

  const load = (json) => SaveService.LoadScoreFromJson(structuredClone(json));

  // Every bar drawn: [line, place, element, glyph, x]. The place is relative
  // to the element: 'above' (above a martyria or inside a neume), 'before' or
  // 'after'. x of a bar above is that of its element.
  function draw(score) {
    const { elements } = score.staff;
    const { pageSetup } = score;
    const indices = new Map(elements.map((element, index) => [element, index]));
    const bars = [];
    const lines = [];
    for (const page of LayoutService.processPages({ score })) {
      for (const line of page.lines) {
        const onLine = line.elements.filter((element) => indices.has(element));
        if (onLine.length === 0) {
          continue;
        }
        for (const element of onLine) {
          const isNote = element.elementType === 'Note';
          if (!isNote && element.elementType !== 'Martyria') {
            continue;
          }
          const left = isBranch
            ? element.drawnMeasureBarLeft
            : (element.measureBarLeft ?? element.computedMeasureBarLeft);
          const right =
            isBranch && !isNote
              ? element.drawnMeasureBarRight
              : (element.measureBarRight ?? element.computedMeasureBarRight);
          const add = (place, glyph, x) =>
            bars.push([lines.length, place, indices.get(element), glyph, x]);
          if (left?.endsWith('Above')) {
            add('above', measureBarAboveToLeft.get(left), element.x);
          } else if (left) {
            const offset = element.computedMeasureBarLeftOffsetX;
            add('before', left, element.x + offset);
          }
          if (right) {
            // An own bar is the end of the element's width; one that layout
            // adds for the next line comes after it.
            const own = element.measureBarRight ? right : null;
            const barWidth =
              own && LayoutService.getNeumeWidthFromCache(own, pageSetup);
            add(
              'after',
              right,
              element.x +
                LayoutService.getMeasureBarOwnerWidth(element) -
                barWidth +
                element.computedMeasureBarRightTrailingSpacing +
                element.computedMeasureBarRightOffsetX,
            );
          }
        }
        lines.push(onLine.map((element) => indices.get(element)));
      }
    }
    return { bars, lines };
  }

  const lineBreakModes = ['Both', 'End', 'Start'];

  // What the build draws for a saved score. The branch opens older scores
  // with Both; the other settings are drawn too, to look for two bars in a gap.
  function drawSaved(json) {
    if (!isBranch) {
      return [draw(load(json))];
    }
    return lineBreakModes.map((mode) => {
      const score = load(json);
      score.pageSetup.barLineBreak = mode;
      return draw(score);
    });
  }

  function attempt(action) {
    try {
      return action();
    } catch (error) {
      return { error: String(error.stack) };
    }
  }

  // Bars are given as [element, 'Left' or 'Right', glyph letter].
  function saveCases(shape, cases) {
    const base = save(createScore(shape));
    const elements = cases.map((bars) => {
      const score = createScore(shape);
      for (const [index, side, glyph] of bars) {
        score.staff.elements[index][`measureBar${side}`] = glyphs[glyph];
      }
      return save(score).staff.elements;
    });
    return { base, elements };
  }

  function drawCases({ base, elements }) {
    return elements.map((saved) =>
      attempt(() =>
        drawSaved({ ...base, staff: { ...base.staff, elements: saved } }),
      ),
    );
  }

  // What master's bar type buttons do (setMeasureBarNote and
  // setMeasureBarMartyria in its TheEditor.vue): before, after, both, none.
  function pressOnMaster(score, index, glyph) {
    const element = score.staff.elements[index];
    const left = element.measureBarLeft?.endsWith('Above')
      ? measureBarAboveToLeft.get(element.measureBarLeft)
      : element.measureBarLeft;
    const right = element.measureBarRight;
    if (glyph === left) {
      element.measureBarLeft = null;
      element.measureBarRight = glyph === right ? null : glyph;
    } else {
      element.measureBarLeft = glyph;
      element.measureBarRight = glyph === right ? glyph : null;
    }
  }

  // The branch's buttons, with what the editor does to complete an edit.
  function pressOnBranch(score, index, glyph) {
    const { staff, pageSetup } = score;
    const { BarEditing, BarPass, BarSettlement } = api;
    BarPass.applyStaffBarSlots(staff, pageSetup);
    BarEditing.applyBarChanges(
      BarEditing.cycleBarType(staff, staff.elements[index], glyph),
    );
    BarPass.recordBarEdits(score, null);
    BarEditing.applyBarChanges(BarSettlement.getBarSettlements(score));
  }

  const storedBars = ({ staff }) =>
    JSON.stringify([
      staff.startBar,
      staff.elements.map((element) => [
        element.measureBarLeft,
        element.measureBarRight,
        element.barAfter,
        element.barInside,
      ]),
    ]);

  // Every drawing the buttons reach within `presses` presses, with the first
  // presses that gave it. Every element has a button for each of `letters`.
  function reachByPressing(base, presses, letters, mode) {
    const reached = [];
    const seen = new Set();
    let paths = [[]];
    for (let depth = 0; depth <= presses; depth++) {
      const longer = [];
      for (const path of paths) {
        const score = load(base);
        if (isBranch) {
          score.pageSetup.barLineBreak = mode;
        }
        for (const [index, letter] of path) {
          const press = isBranch ? pressOnBranch : pressOnMaster;
          press(score, index, glyphs[letter]);
        }
        if (isBranch) {
          api.BarPass.applyStaffBarSlots(score.staff, score.pageSetup);
        }
        const state = storedBars(score);
        if (seen.has(state)) {
          continue;
        }
        seen.add(state);
        reached.push({ path, drawn: draw(score) });
        score.staff.elements.forEach((element, index) => {
          if (element.elementType !== 'DropCap') {
            for (const letter of letters) {
              longer.push([...path, [index, letter]]);
            }
          }
        });
      }
      paths = longer;
    }
    return reached;
  }

  function reach(base, presses, letters) {
    return isBranch
      ? lineBreakModes.map((mode) =>
          reachByPressing(base, presses, letters, mode),
        )
      : [reachByPressing(base, presses, letters)];
  }

  return {
    saveCases,
    drawCases,
    reach,
    saveShape: (shape) => save(createScore(shape)),
    findSplitPointNeumes: (neumes) => neumes.filter(isMeasureBarAbove),
    drawFile: (json) => attempt(() => drawSaved(json)),
  };
}
