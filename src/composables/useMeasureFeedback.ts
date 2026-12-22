import { useTranslation } from 'i18next-vue';
import { computed, type Ref, toRaw } from 'vue';

import type {
  BarWarningView,
  MeasureFeedbackView,
} from '@/components/ScorePageContent.types';
import type { ScoreElement } from '@/models/Element';
import type { MeasureDisplay } from '@/models/MeasureDisplay';
import type { Page } from '@/models/Page';
import type { Workspace } from '@/models/Workspace';
import { getLastBarAnalysis } from '@/services/BarPass';
import {
  countBeats,
  countBeatsAround,
  getTotalBeats,
} from '@/services/BeatCounting';
import type { Measure } from '@/services/MeasureDerivation';
import {
  deriveMeasures,
  MAX_MEASURE_BEATS,
} from '@/services/MeasureDerivation';
import type { MeasureFocus } from '@/services/MeasureFeedback';
import {
  findFocusedMeasures,
  findNextWarning,
  formatBeats,
  getBeatsLabel,
  getMeasureSpans,
  getMeasureStatus,
  getWarningAnchors,
  getWarningMessages,
  indexMeasureSpans,
} from '@/services/MeasureFeedback';
import type {
  BarAnalysis,
  MeasureFixOption,
} from '@/services/NumberedMeasures';
import { getMeasureFixes } from '@/services/NumberedMeasures';

interface EditorBarAnalysis extends BarAnalysis {
  elements: ScoreElement[];
  /** What the last layout derived, if there was one. */
  analysis: BarAnalysis | null;
}

/**
 * What the editor says about measures: the status bar text, the warnings with
 * their fixes, and the highlighted spans. Never printed or exported.
 */
export function useMeasureFeedback(
  workspace: Ref<Workspace>,
  pages: Ref<Page[]>,
  display: Ref<MeasureDisplay>,
) {
  const { t } = useTranslation();

  // Measures come from the main staff once per published layout, which
  // replaces `pages`. Layout has just derived them for its bars, so reuse that.
  const measureAnalysis = computed((previous?: EditorBarAnalysis) => {
    void pages.value;
    const elements = toRaw(workspace.value.score.staff.elements);
    const analysis = getLastBarAnalysis(elements);
    if (analysis != null) {
      // A layout that changes no measure keeps its analysis, and then nothing
      // computed from this needs to be computed again.
      return previous?.elements === elements && previous.analysis === analysis
        ? previous
        : { elements, analysis, ...analysis };
    }
    // Before the first layout, indices are not yet assigned, and beat
    // counting identifies elements by index.
    elements.forEach((element, index) => (element.index = index));
    const counts = countBeats(elements);
    const derivation = deriveMeasures(
      { elements, startBar: toRaw(workspace.value.score.staff.startBar) },
      toRaw(workspace.value.score.pageSetup),
      counts,
    );
    return {
      elements,
      analysis: null,
      counts,
      derivation,
      measures: derivation.measures,
    };
  });

  const highlightCurrent = computed(() => display.value.highlightCurrent);
  const highlightAll = computed(() => display.value.highlightAll);
  const showWarnings = computed(() => display.value.showWarnings);

  // The selected neume or bar in the main staff, for the current measure.
  const measureFocus = computed((): MeasureFocus | null => {
    if (workspace.value.activeStaff !== workspace.value.score.staff) {
      return null;
    }
    const { elements } = measureAnalysis.value;
    if (workspace.value.selectedBarOwner != null) {
      return { kind: 'bar', index: workspace.value.indexOfSelectedBar() };
    }
    const element = workspace.value.selectedElement;
    if (element != null) {
      const index = elements.indexOf(toRaw(element));
      return index < 0 ? null : { kind: 'element', index };
    }
    return null;
  });

  const focusedMeasures = computed(() => {
    const focus = measureFocus.value;
    if (focus == null) {
      return null;
    }
    const { derivation, measures } = measureAnalysis.value;
    return findFocusedMeasures(derivation, measures, focus);
  });

  const currentMeasures = computed((): Measure[] =>
    focusedMeasures.value == null
      ? []
      : [focusedMeasures.value.before, focusedMeasures.value.after].filter(
          (measure) => measure != null,
        ),
  );

  const statusMeasureLabel = computed(() => {
    const focus = measureFocus.value;
    const measures = focusedMeasures.value;
    if (focus == null || measures == null) {
      return null;
    }
    const { derivation, counts } = measureAnalysis.value;
    const status = getMeasureStatus(derivation, counts, focus, measures);
    if (status == null) {
      return null;
    }

    switch (status.kind) {
      case 'bar':
        return status.before == null && status.after == null
          ? t(($) => $.toolbar.status.barUnnumbered, { ns: 'toolbar' })
          : t(($) => $.toolbar.status.bar, {
              ns: 'toolbar',
              before: status.before ?? '-',
              after: status.after ?? '-',
            });
      case 'long':
        return status.number == null
          ? t(($) => $.toolbar.status.measureLongUnnumbered, {
              ns: 'toolbar',
              max: MAX_MEASURE_BEATS,
            })
          : t(($) => $.toolbar.status.measureLong, {
              ns: 'toolbar',
              number: status.number,
              total: status.count ?? '?',
              max: MAX_MEASURE_BEATS,
            });
      case 'inProgress':
        return t(($) => $.toolbar.status.measureInProgress, {
          ns: 'toolbar',
          number: status.number ?? '',
          beats: formatBeats(status.beats),
          // Plural form; unknown beats use the general form.
          count: status.beats ?? Number.NaN,
        });
    }

    const beat = status.beat ?? '?';
    return status.number == null
      ? t(($) => $.toolbar.status.measureUnnumbered, {
          ns: 'toolbar',
          beat,
          of: status.of,
        })
      : t(($) => $.toolbar.status.measure, {
          ns: 'toolbar',
          number: status.number,
          total: status.count ?? '?',
          beat,
          of: status.of,
        });
  });

  // The beats of the selected range. They do not depend on measures, so they
  // are shown with any bar style, and in footnotes too.
  const statusSelectedBeatsLabel = computed(() => {
    const range = workspace.value.selectionRange;
    if (range == null) {
      return null;
    }
    const start = Math.min(range.start, range.end);
    const end = Math.max(range.start, range.end) + 1;
    const beats = getTotalBeats(getBeatCounts(start, end));
    return beats === undefined
      ? null
      : t(($) => $.toolbar.status.selectedBeats, {
          ns: 'toolbar',
          beats: formatBeats(beats),
          // Plural form; unknown beats use the general form.
          count: beats ?? Number.NaN,
        });
  });

  // The counts of the elements from `start` to just before `end` in the active
  // staff. Only the main staff is already counted.
  function getBeatCounts(start: number, end: number) {
    const { activeStaff, score } = workspace.value;
    if (activeStaff === score.staff) {
      return measureAnalysis.value.counts.slice(start, end);
    }
    // Count again after each layout.
    void pages.value;
    const elements = toRaw(activeStaff.elements);
    const countAt = countBeatsAround(elements, start, end);
    return elements
      .slice(start, end)
      .map((_, i) => countAt(start + i))
      .filter((count) => count !== undefined);
  }

  const measureWarningAnchors = computed(() => {
    if (!showWarnings.value) {
      return [];
    }
    const { elements, measures, derivation } = measureAnalysis.value;
    // One call, so that navigation finds them in score order.
    return getWarningAnchors(elements, [...measures, ...derivation.longMarks]);
  });

  function getMeasureWarningMessage(measure: Measure) {
    return getWarningMessages(measure)
      .map((warning) => {
        switch (warning) {
          case 'tooLong':
            return t(($) => $.toolbar.measureFeedback.tooLong, {
              ns: 'toolbar',
              max: MAX_MEASURE_BEATS,
            });
          case 'marksTooLong':
            return t(($) => $.toolbar.measureFeedback.marksTooLong, {
              ns: 'toolbar',
              max: MAX_MEASURE_BEATS,
            });
          case 'beatsMismatch':
            return t(($) => $.toolbar.measureFeedback.beatsMismatch, {
              ns: 'toolbar',
              beats: formatBeats(measure.beats),
              expected: measure.expectedBeats,
            });
          case 'beatsEndInsideNeume':
            return t(($) => $.toolbar.measureFeedback.beatsEndInsideNeume, {
              ns: 'toolbar',
              count: measure.expectedBeats!,
            });
          case 'beatsUnknown':
            return t(($) => $.toolbar.measureFeedback.beatsUnknown, {
              ns: 'toolbar',
            });
          case 'numberCutShort':
            return t(($) => $.toolbar.measureFeedback.numberCutShort, {
              ns: 'toolbar',
              count: measure.expectedBeats!,
            });
          case 'noNumber':
            return t(($) => $.toolbar.measureFeedback.noNumber, {
              ns: 'toolbar',
              beats: getBeatsLabel(measure),
            });
          case 'oddBeats':
            return t(($) => $.toolbar.measureFeedback.oddBeats, {
              ns: 'toolbar',
              beats: getBeatsLabel(measure),
            });
          case 'notWhole':
            return t(($) => $.toolbar.measureFeedback.notWhole, {
              ns: 'toolbar',
              beats: getBeatsLabel(measure),
            });
          case 'heldOverBar':
            return t(($) => $.toolbar.measureFeedback.heldOverBar, {
              ns: 'toolbar',
              beats: getBeatsLabel(measure),
            });
        }
      })
      .join(' ');
  }

  // The label of a fix offered on a measure warning.
  function getMeasureFixLabel({ kind, beats: count }: MeasureFixOption) {
    switch (kind) {
      case 'fitBar':
        return t(($) => $.toolbar.measureFeedback.fitBar, {
          ns: 'toolbar',
          count,
        });
      case 'fitNumber':
        return t(($) => $.toolbar.measureFeedback.fitNumber, {
          ns: 'toolbar',
          number: formatBeats(count),
        });
      case 'number':
        return t(($) => $.toolbar.measureFeedback.numberMeasure, {
          ns: 'toolbar',
          count,
        });
      case 'pickUp':
        return t(($) => $.toolbar.measureFeedback.markPickUp, {
          ns: 'toolbar',
        });
      case 'oneBeat':
        return t(($) => $.toolbar.measureFeedback.markOneBeat, {
          ns: 'toolbar',
        });
      case 'held':
        return t(($) => $.toolbar.measureFeedback.numberHeld, {
          ns: 'toolbar',
          count,
        });
    }
  }

  // Warnings depend only on the layout, not the selection, so they keep their
  // identity while the selection moves.
  const measureWarnings = computed(() => {
    const { elements } = measureAnalysis.value;
    const warnings = new Map<ScoreElement, BarWarningView>();
    for (const anchor of measureWarningAnchors.value) {
      const { measure } = anchor;
      warnings.set(elements[anchor.index], {
        inside: anchor.position === 'inside',
        message: getMeasureWarningMessage(measure),
        actions: getMeasureFixes(measureAnalysis.value, measure).map((fix) => ({
          label: getMeasureFixLabel(fix),
          change: fix.change,
        })),
        measure,
      });
    }

    return warnings;
  });

  // The spans of every measure can be many, so they too stay the same while the
  // selection moves.
  const allMeasureSpans = computed(() => {
    const { elements, measures } = measureAnalysis.value;
    return indexMeasureSpans(
      getMeasureSpans(elements, measures, [], highlightAll.value),
    );
  });

  const measureFeedback = computed((): MeasureFeedbackView => {
    const { elements, measures } = measureAnalysis.value;
    return {
      spans: allMeasureSpans.value,
      currentSpans: indexMeasureSpans(
        getMeasureSpans(
          elements,
          measures,
          highlightCurrent.value ? currentMeasures.value : [],
          false,
        ),
      ),
      warnings: measureWarnings.value,
    };
  });

  // The next measure warning after the selection, wrapping around. It is on the
  // bar after the element, or on the element itself.
  function findNextMeasureWarning() {
    const { elements } = measureAnalysis.value;
    let position: number;
    const focus = measureFocus.value;
    if (focus != null) {
      position = focus.kind === 'bar' ? focus.index + 0.5 : focus.index;
    } else {
      position = workspace.value.insertAtStart ? -1 : elements.length;
    }

    const anchor = findNextWarning(measureWarningAnchors.value, position);
    return anchor == null
      ? null
      : {
          element: elements[anchor.index],
          isOnBar: anchor.onBar && anchor.position === 'after',
        };
  }

  return {
    measureAnalysis,
    statusMeasureLabel,
    statusSelectedBeatsLabel,
    measureWarningAnchors,
    measureFeedback,
    findNextMeasureWarning,
  };
}
