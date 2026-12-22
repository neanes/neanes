// The cases and comparison of bar-parity.mjs. A build is an object with
// `call(method, ...args)`, which runs a method of barParityPage.mjs in it.

const martyriaKinds = 'mRT';

function* sequences(kinds, length, isUsed = () => true, prefix = '') {
  if (prefix.length >= 2 && isUsed(prefix)) {
    yield prefix;
  }
  if (prefix.length === length) {
    return;
  }
  for (const kind of kinds) {
    const previous = prefix.at(-1) ?? '';
    if (
      // Consecutive martyriae make no sense, and a drop cap starts a passage.
      (martyriaKinds.includes(kind) && martyriaKinds.includes(previous)) ||
      (kind === 'D' && prefix !== '')
    ) {
      continue;
    }
    yield* sequences(kinds, length, isUsed, prefix + kind);
  }
}

const wide = 600;
// Wide enough for a neume and too narrow for the whole passage, so the lines
// break by themselves.
const narrowWidths = [60, 110];

function shapes(sequence, widths = narrowWidths) {
  return [
    { sequence, breaks: 0, width: wide },
    ...[...sequence.slice(0, -1)].map((_, index) => ({
      sequence,
      breaks: 1 << index,
      width: wide,
    })),
    ...widths.map((width) => ({ sequence, breaks: 0, width })),
  ];
}

const strengths = { t: 0, T: 0, h: 1, f: 1, d: 2, D: 2 };

// Two bars in one gap are a bug in master. The branch keeps the stronger, and
// the one on the first element on a tie. A half-height bar before a Hyporoe
// is drawn inside it, so it is in no gap.
function withOneBarPerGap(sequence, bars) {
  if (bars.length < 2) {
    return bars;
  }
  const [first, second] = bars;
  const sameGap =
    first[1] === 'Right' &&
    second[1] === 'Left' &&
    first[0] + 1 === second[0] &&
    !(sequence[second[0]] === 'H' && 'hdt'.includes(second[2]));
  if (!sameGap) {
    return bars;
  }
  return strengths[second[2]] > strengths[first[2]] ? [second] : [first];
}

function oneBarCases(slots) {
  return slots.flatMap(([index, side]) =>
    [...'hfdDtT'].map((glyph) => [[index, side, glyph]]),
  );
}

function twoBarCases(sequence, slots) {
  const cases = [];
  slots.forEach((first, i) => {
    for (const second of slots.slice(i + 1)) {
      // In a longer passage, bars farther apart do not affect each other.
      if (sequence.length > 3 && second[0] - first[0] > 1) {
        continue;
      }
      const isGap = first[1] === 'Right' && second[0] === first[0] + 1;
      const pairs = isGap
        ? ['hh', 'ff', 'hf', 'fh', 'hD', 'Dh', 'tf', 'ft', 'dT', 'Td']
        : ['hh', 'ff', 'hf', 'fh'];
      for (const [a, b] of pairs) {
        cases.push([
          [...first, a],
          [...second, b],
        ]);
      }
    }
  });
  return cases;
}

// Names where each bar is drawn, so that a bar after one element and a bar
// before the next one are the same place, unless a right-aligned martyria
// keeps them apart.
function describe({ bars, lines }, kindOf) {
  const lineOf = new Map();
  return bars.map(([line, place, index, glyph, x]) => {
    lineOf.set(index, line);
    const at = lines[line].indexOf(index);
    const previous = place === 'before' ? lines[line][at - 1] : index;
    const next = place === 'after' ? lines[line][at + 1] : index;
    const isRight = 'RT'.includes(kindOf(next) ?? '-');
    const where =
      place === 'above'
        ? `above ${index}`
        : previous === undefined
          ? `start of line, before ${next}`
          : next === undefined
            ? `end of line, after ${previous}`
            : `between ${previous} and ${next}${isRight ? `, ${place} ${index}` : ''}`;
    return { line, place, index, glyph, x, previous, next, where };
  });
}

// The gaps that hold more than one bar. The bar above a martyria is the one
// before it.
export function findCrowdedGaps(drawing, kindOf) {
  const counts = new Map();
  for (const { line, place, index } of describe(drawing, kindOf)) {
    if (place === 'above' && !martyriaKinds.includes(kindOf(index))) {
      continue;
    }
    const at = drawing.lines[line].indexOf(index) + (place === 'after' ? 1 : 0);
    const gap = `line ${line}, gap ${at}`;
    counts.set(gap, (counts.get(gap) ?? 0) + 1);
  }
  return [...counts].filter(([, count]) => count > 1).map(([gap]) => gap);
}

// Layout rounds differently where it adds widths in another order.
const xTolerance = 0.1;

const isShort = (glyph) => /Top|Short/.test(glyph);
const isRightAligned = (kind) => kind === 'R' || kind === 'T';
const isMartyria = (kind) => kind === 'm' || isRightAligned(kind);

/**
 * The same bars, stored before the next element wherever master draws both
 * alike in the middle of a line. The branch stores one bar between two
 * elements, so it draws a bar after a neume as master draws one before the
 * next: with its spacing, and at both ends of a line break. Null if nothing
 * changes.
 */
function storedBeforeNext(stored, kindOf) {
  let changes = false;
  const bars = stored.map(([index, side, glyph]) => {
    const next = kindOf(index + 1) ?? '-';
    // Master draws a short bar before these above them.
    const goesAbove = 'hdt'.includes(glyph) && 'Hm'.includes(next);
    const isTaken = stored.some(
      ([other, otherSide]) => other === index + 1 && otherSide === 'Left',
    );
    if (side === 'Left' || !'IHm'.includes(next) || goesAbove || isTaken) {
      return [index, side, glyph];
    }
    changes = true;
    return [index + 1, 'Left', glyph];
  });
  return changes ? bars : null;
}

/**
 * The approved differences when a saved score is drawn. `matches` gets one
 * difference: a bar that is lost (only master draws it), extra (only the
 * branch does) or moved (at another x, by `by`), or lines that break elsewhere,
 * and the context: `kindOf`, the kind of an element as in barParityPage.mjs,
 * `stored`, the bars of the file, `width` and what the branch draws (`actual`
 * and `actualLines`).
 */
export const loadingRules = [
  {
    id: 'drawn-as-before-next',
    reason:
      'A bar is stored between two elements, and older files open with Bar at a line break at Both. So a bar after an element is drawn as one before the next, also at the start of the next line.',
    // Applied by comparing with the drawing of storedBeforeNext.
    matches: () => false,
  },
  {
    id: 'one-bar-per-gap',
    reason: 'Two bars in one gap are a bug in master. The stronger stays.',
    // Applied by withOneBarPerGap.
    matches: () => false,
  },
  {
    id: 'repeated-short-bar',
    reason:
      'The same for a half-height bar before a neume with a split point or an inline martyria, which master would draw above the next element if it were stored there.',
    matches: ({ type, place, index, next, glyph }, { stored, actual }) => {
      const owner = place === 'before' ? index - 1 : index;
      return (
        isShort(glyph) &&
        stored.some(([i, side]) => i === owner && side === 'Right') &&
        ((type === 'extra' && place === 'before') ||
          (type === 'moved' &&
            next === undefined &&
            actual.some((bar) => bar.index === owner + 1)))
      );
    },
  },
  {
    id: 'tempo-above-right-martyria',
    reason:
      'A bar above a right-aligned martyria would collide with its tempo, so it is drawn after the martyria.',
    matches: ({ type, place, index, glyph }, { kindOf, stored }) =>
      kindOf(index) === 'T' &&
      stored.some(
        ([i, side, letter]) =>
          i === index && side === 'Left' && 'hdt'.includes(letter),
      ) &&
      (type === 'lost'
        ? // It merges with a bar after the martyria.
          place === 'above' || place === 'after'
        : type === 'extra' && place === 'after' && isShort(glyph)),
  },
  {
    id: 'break-before-right-martyria',
    reason:
      'A bar before a right-aligned martyria that starts a line is drawn at the martyria, not at the end of the previous line too.',
    matches: ({ type, place, index }, { kindOf, stored, actual }) =>
      type === 'lost' &&
      place === 'after' &&
      isRightAligned(kindOf(index + 1)) &&
      stored.some(([i, side]) => i === index + 1 && side === 'Left') &&
      actual.some((bar) => bar.index === index + 1),
  },
  {
    id: 'bar-after-martyria-at-break',
    reason:
      'A bar after a martyria at a line break follows Bar at a line break, so it is drawn after the martyria too.',
    matches: ({ type, place, index, next, glyph }, { kindOf, actual }) =>
      type === 'extra' &&
      place === 'after' &&
      next === undefined &&
      isMartyria(kindOf(index)) &&
      actual.some((bar) => bar.index === index + 1 && bar.glyph === glyph),
  },
  {
    id: 'bar-beside-right-martyria',
    reason:
      'A full-height bar before a right-aligned martyria is directly before it, not in the middle of the gap.',
    matches: ({ type, place, index }, { kindOf }) =>
      type === 'moved' && place === 'before' && isRightAligned(kindOf(index)),
  },
  {
    id: 'line-end-spacing',
    reason:
      'A bar after a martyria that ends a line is clear of its marks and ends at the margin.',
    matches: ({ type, place, index, by }, { kindOf }) =>
      type === 'moved' &&
      place === 'after' &&
      isMartyria(kindOf(index)) &&
      Math.abs(by) < 9,
  },
  {
    id: 'line-end-room',
    reason:
      'That bar takes the room it needs, so a line that barely fit breaks earlier or later.',
    matches: ({ type }, { kindOf, stored, width }) =>
      type === 'lines' &&
      width < wide &&
      stored.some(
        ([index, side]) =>
          isMartyria(kindOf(index)) ||
          isMartyria(kindOf(side === 'Left' ? index - 1 : index + 1)),
      ),
  },
  {
    id: 'line-no-longer-starts',
    reason:
      'Where a line breaks elsewhere (see line-end-room), a bar is not repeated before an element that no longer starts a line.',
    matches: (
      { type, place, index, previous, glyph },
      { actual, actualLines, width },
    ) =>
      type === 'lost' &&
      place === 'before' &&
      previous === undefined &&
      width < wide &&
      actualLines.every(([first]) => first !== index) &&
      actual.some((bar) => bar.index === index - 1 && bar.glyph === glyph),
  },
  {
    id: 'short-bar-before-martyria',
    reason:
      'A half-height bar between a neume and an inline martyria is centered in the gap, like a full-height one.',
    matches: ({ type, glyph, next, previous, by }, { kindOf }) =>
      type === 'moved' &&
      isShort(glyph) &&
      kindOf(next) === 'm' &&
      previous !== undefined &&
      Math.abs(by) < 3.5,
  },
];

/**
 * The approved differences in what the bar type buttons can reach. `apply`
 * gets the bars that master draws and returns what the branch should draw.
 */
export const editingRules = [
  {
    id: 'edit-tempo-above-right-martyria',
    reason: 'See tempo-above-right-martyria.',
    apply: (bars, { kindOf }) =>
      bars.map((bar) =>
        bar.place === 'above' && kindOf(bar.index) === 'T'
          ? { ...bar, where: `end of line, after ${bar.index}` }
          : bar,
      ),
  },
  {
    id: 'edit-half-bar-before-split-point',
    reason:
      'A half-height bar never sits directly before a neume with a split point; it goes above it.',
    apply: (bars, { kindOf, lineOf }) =>
      bars.map((bar) => {
        const next = bar.index + 1;
        return bar.place === 'after' &&
          isShort(bar.glyph) &&
          'IH'.includes(kindOf(bar.index)) &&
          kindOf(next) === 'H'
          ? { ...bar, line: lineOf(next), index: next, where: `above ${next}` }
          : bar;
      }),
  },
  {
    id: 'edit-break-before-right-martyria',
    reason: 'See break-before-right-martyria.',
    apply: (bars, { kindOf }) =>
      bars.filter(
        (bar) =>
          !(
            bar.place === 'after' &&
            bar.next === undefined &&
            isRightAligned(kindOf(bar.index + 1)) &&
            bars.some(
              ({ index, place }) =>
                index === bar.index + 1 && place !== 'after',
            )
          ),
      ),
  },
];

function compareDrawings(master, branch, context) {
  const { kindOf, compareX } = context;
  const expected = describe(master, kindOf);
  const actual = describe(branch, kindOf);
  const sameLines =
    JSON.stringify(master.lines) === JSON.stringify(branch.lines);
  // Lines that break elsewhere have the same bars between the same elements.
  const key = ({ line, where, place, index, glyph }) =>
    sameLines
      ? `${line} ${where} ${glyph}`
      : place === 'above'
        ? `${where} ${glyph}`
        : `before ${place === 'after' ? index + 1 : index} ${glyph}`;
  const actualByKey = new Map(actual.map((bar) => [key(bar), bar]));
  const expectedKeys = new Set(expected.map(key));
  const differences = sameLines ? [] : [{ type: 'lines' }];
  for (const bar of expected) {
    const same = actualByKey.get(key(bar));
    if (same === undefined) {
      differences.push({ type: 'lost', ...bar });
    } else if (sameLines && compareX && Math.abs(same.x - bar.x) > xTolerance) {
      differences.push({ type: 'moved', ...bar, by: same.x - bar.x });
    }
  }
  for (const bar of actual) {
    if (!expectedKeys.has(key(bar))) {
      differences.push({ type: 'extra', ...bar });
    }
  }
  return differences.map((difference) => ({
    ...difference,
    rule: loadingRules.find((rule) =>
      rule.matches(difference, {
        ...context,
        actual,
        actualLines: branch.lines,
      }),
    )?.id,
  }));
}

const show = (drawing) =>
  drawing.error ??
  `${drawing.bars.map(([line, place, index, glyph, x]) => `${line}:${place} ${index} ${glyph.replace('MeasureBar', '')}@${x.toFixed(2)}`).join(', ') || 'no bars'} (${drawing.lines.map((line) => line.join(' ')).join(' / ')})`;

const nameKinds = (where, kindOf) =>
  where.replace(/\d+/g, (index) => kindOf(+index));

/**
 * Draws every case in both builds. Returns how often each approved rule
 * applied, the other differences, and the failures: errors, and two bars in
 * one gap, which the branch must never draw.
 */
export async function compareBars(master, branch, { files, parts, log }) {
  const ruleCounts = new Map();
  const unexpected = new Map();
  const failures = [];
  const count = (map, key, example) => {
    const entry = map.get(key) ?? { count: 0, example };
    entry.count++;
    map.set(key, entry);
  };
  const checkGaps = (name, drawing, kindOf) => {
    const crowded = findCrowdedGaps(drawing, kindOf);
    if (crowded.length > 0) {
      failures.push(`${name}: two bars in ${crowded}: ${show(drawing)}`);
    }
  };

  // `equivalent` is master's drawing of storedBeforeNext, if there is one.
  function check(part, name, [fromMaster, equivalent, fromBranch], context) {
    const [masterDrawing] = [fromMaster].flat();
    const equivalentDrawing = [equivalent].flat().find(({ error }) => !error);
    const branchDrawings = [fromBranch].flat();
    const [branchDrawing] = branchDrawings;
    if (masterDrawing.error) {
      // Master cannot lay out some lines that are too narrow.
      return 'skipped';
    }
    const failed = branchDrawings.find(({ error }) => error);
    if (failed) {
      failures.push(`${part}: ${name}: ${failed.error}`);
      return 'different';
    }
    for (const drawing of branchDrawings) {
      checkGaps(`${part}: ${name}`, drawing, context.kindOf);
    }
    let differences = compareDrawings(masterDrawing, branchDrawing, context);
    if (differences.length === 0) {
      return 'same';
    }
    let reference = masterDrawing;
    if (equivalentDrawing !== undefined) {
      reference = equivalentDrawing;
      differences = compareDrawings(reference, branchDrawing, context);
      count(ruleCounts, 'drawn-as-before-next', name);
    }
    for (const { type, place, where, glyph, rule } of differences) {
      const example = `${name}\n      master ${show(reference)}\n      branch ${show(branchDrawing)}`;
      if (rule !== undefined) {
        count(ruleCounts, rule, example);
      } else {
        const bar =
          type === 'lines'
            ? ''
            : ` ${nameKinds(where, context.kindOf)} (${place}, ${isShort(glyph) ? 'half' : 'full'})`;
        count(unexpected, `${part}: ${type}${bar}`, example);
      }
    }
    return differences.every(({ rule }) => rule !== undefined)
      ? 'approved'
      : 'different';
  }

  async function compareLoading(bars) {
    const results = {};
    const hasNote = (sequence) => /[IH]/.test(sequence);
    for (const sequence of sequences('DIHmRT', 4, hasNote)) {
      const kindOf = (index) => sequence[index];
      const slots = [...sequence].flatMap((kind, index) =>
        kind === 'D'
          ? []
          : [
              [index, 'Left'],
              [index, 'Right'],
            ],
      );
      const cases =
        bars === 1 ? oneBarCases(slots) : twoBarCases(sequence, slots);
      const wanted = cases.map((stored) => withOneBarPerGap(sequence, stored));
      const equivalent = wanted.map((stored) =>
        storedBeforeNext(stored, kindOf),
      );
      const others = equivalent.filter((stored) => stored !== null);
      await Promise.all(
        shapes(sequence).map(async (shape) => {
          const drawOnMaster = async (stored) =>
            master.call(
              'drawCases',
              await master.call('saveCases', shape, stored),
            );
          const [fromMaster, fromOthers, fromBranch] = await Promise.all([
            drawOnMaster(wanted),
            drawOnMaster(others),
            master
              .call('saveCases', shape, cases)
              .then((saved) => branch.call('drawCases', saved)),
          ]);
          let other = 0;
          cases.forEach((stored, i) => {
            if (wanted[i] !== stored) {
              count(ruleCounts, 'one-bar-per-gap', '');
            }
            const result = check(
              `loading ${bars}`,
              `${sequence} ${JSON.stringify(shape)} ${JSON.stringify(stored)}`,
              [
                fromMaster[i],
                equivalent[i] === null ? [] : fromOthers[other++],
                fromBranch[i],
              ],
              {
                kindOf,
                stored: wanted[i],
                width: shape.width,
                compareX: bars === 1,
              },
            );
            results[result] = (results[result] ?? 0) + 1;
          });
        }),
      );
    }
    log(`Loading, ${bars} bar(s): ${JSON.stringify(results)}`);
  }

  async function compareEditing() {
    let total = 0;
    let reachable = 0;
    for (const sequence of sequences('IHmRT', 3)) {
      const kindOf = (index) => sequence[index];
      for (const shape of shapes(sequence, [])) {
        const name = `editing: ${sequence} ${JSON.stringify(shape)}`;
        const base = await master.call('saveShape', shape);
        const [[wanted], reached] = await Promise.all([
          master.call('reach', base, 2, 'hf'),
          branch.call('reach', base, 3, 'hf'),
        ]);
        const keyOf = (bars) =>
          [
            ...new Set(
              bars.map(({ line, where, glyph }) => `${line} ${where} ${glyph}`),
            ),
          ]
            .sort()
            .join();
        const reachedKeys = new Set();
        for (const { path, drawn } of reached.flat()) {
          reachedKeys.add(keyOf(describe(drawn, kindOf)));
          checkGaps(`${name} ${JSON.stringify(path)}`, drawn, kindOf);
        }
        for (const { path, drawn } of wanted) {
          // The result with either of two bars in a gap is wanted by itself.
          if (findCrowdedGaps(drawn, kindOf).length > 0) {
            count(ruleCounts, 'one-bar-per-gap', '');
            continue;
          }
          total++;
          const lineOf = (index) =>
            drawn.lines.findIndex((line) => line.includes(index));
          let bars = describe(drawn, kindOf);
          if (!reachedKeys.has(keyOf(bars))) {
            for (const { id, apply } of editingRules) {
              const changed = apply(bars, { kindOf, lineOf });
              if (keyOf(changed) !== keyOf(bars)) {
                count(ruleCounts, id, '');
                bars = changed;
              }
            }
          }
          if (reachedKeys.has(keyOf(bars))) {
            reachable++;
          } else {
            const places = bars
              .map(
                ({ where, glyph }) =>
                  `${nameKinds(where, kindOf)} (${isShort(glyph) ? 'half' : 'full'})`,
              )
              .join(' + ');
            count(
              unexpected,
              `editing: cannot reach ${places}`,
              `${name} ${JSON.stringify(path)}: ${show(drawn)}`,
            );
          }
        }
      }
    }
    log(`Editing: ${reachable} of ${total} master results are reachable`);
  }

  // Master's drawing of a file with its bars stored as in storedBeforeNext.
  async function drawBeforeNext(json, stored, kindOf) {
    const bars = storedBeforeNext(stored, kindOf);
    if (bars === null) {
      return [];
    }
    const elements = structuredClone(json.staff.elements);
    bars.forEach(([index], i) => {
      const [from] = stored[i];
      if (index !== from) {
        elements[index].measureBarLeft = elements[from].measureBarRight;
        delete elements[from].measureBarRight;
      }
    });
    return master.call('drawFile', {
      ...json,
      staff: { ...json.staff, elements },
    });
  }

  async function compareCorpus() {
    const results = {};
    let bars = 0;
    const neumes = files.flatMap(({ json }) =>
      json.staff.elements.flatMap((element) => element.quantitativeNeume ?? []),
    );
    const splitPointNeumes = new Set(
      await master.call('findSplitPointNeumes', [...new Set(neumes)]),
    );
    for (const { name, json } of files) {
      const { elements } = json.staff;
      const kindOf = (index) => {
        const element = elements[index];
        switch (element?.elementType) {
          case undefined:
            return undefined;
          case 'Note':
            return splitPointNeumes.has(element.quantitativeNeume) ? 'H' : 'I';
          case 'Martyria':
            return !element.alignRight ? 'm' : element.tempo ? 'T' : 'R';
          default:
            return '-';
        }
      };
      // Only the height of a glyph matters here.
      const letter = (glyph) => (isShort(glyph) ? 'h' : 'f');
      const stored = elements.flatMap(
        ({ measureBarLeft: left, measureBarRight: right }, index) => [
          ...(left ? [[index, 'Left', letter(left)]] : []),
          ...(right ? [[index, 'Right', letter(right)]] : []),
        ],
      );
      bars += stored.length;
      const [fromMaster, equivalent, fromBranch] = await Promise.all([
        master.call('drawFile', json),
        drawBeforeNext(json, stored, kindOf),
        branch.call('drawFile', json),
      ]);
      const result = check(
        'corpus',
        name,
        [fromMaster, equivalent, fromBranch],
        {
          kindOf,
          stored,
          width: wide,
          compareX: true,
        },
      );
      results[result] = (results[result] ?? 0) + 1;
    }
    log(
      `Corpus: ${files.length} files, ${bars} bars: ${JSON.stringify(results)}`,
    );
  }

  if (parts.includes('loading')) {
    await compareLoading(1);
  }
  if (parts.includes('pairs')) {
    await compareLoading(2);
  }
  if (parts.includes('editing')) {
    await compareEditing();
  }
  if (parts.includes('corpus')) {
    await compareCorpus();
  }
  return { ruleCounts, unexpected, failures };
}
