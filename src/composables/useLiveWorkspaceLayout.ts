import { nextTick, onBeforeUnmount, toRaw } from 'vue';

import type { ScoreElement } from '@/models/Element';
import type { LayoutDiagnosticsOptions } from '@/models/LayoutDiagnostics';
import type { Page } from '@/models/Page';
import type { Score } from '@/models/Score';
import type { Workspace } from '@/models/Workspace';
import { detachLayout } from '@/services/rendering/detachLayout';
import {
  type LiveLayoutOutcome,
  settleWorkspace,
} from '@/services/rendering/settleWorkspace';
import type {
  MeasuredTextBox,
  TextBoxHeightMeasurement,
  TextBoxMeasurementVariants,
} from '@/services/rendering/textBoxMeasurement';
import { TextBoxMeasurementCache } from '@/services/rendering/textBoxMeasurementCache';
import { now, profile, recordAsyncSpan } from '@/utils/layoutProfiler';

export type LiveLayoutTrial = {
  isCurrent: () => boolean;
  measure: (
    options: LayoutDiagnosticsOptions,
    prepare: (copies: ReturnType<typeof detachLayout>['copies']) => void,
  ) => Promise<
    Pick<ReturnType<typeof detachLayout>, 'copies' | 'applyHeights'> &
      Awaited<ReturnType<typeof settleWorkspace>>
  >;
};

type LayoutRequest = {
  isCurrent: () => boolean;
  outcome?: LiveLayoutOutcome;
  promise: Promise<LiveLayoutOutcome>;
  cancel: () => void;
};

export function useLiveWorkspaceLayout(options: {
  selectedWorkspace: () => Workspace;
  enabled: () => boolean;
  settle: (
    workspace: Workspace,
    trial: LiveLayoutTrial,
  ) => Promise<LiveLayoutOutcome>;
  measureTextBoxes: (
    workspace: Workspace,
    templatePages: Page[] | undefined,
    boxes: ReadonlySet<MeasuredTextBox>,
    variants: TextBoxMeasurementVariants,
  ) => Promise<TextBoxHeightMeasurement[]>;
  textBoxEditor: () => { fonts: string[]; language: string };
  cancelMeasurement: () => void;
}) {
  const measurements = new TextBoxMeasurementCache();
  let current: LayoutRequest | undefined;
  let disposed = false;
  let waitingForBlur = false;

  function invalidate() {
    const request = current;
    current = undefined;
    waitingForBlur = false;
    request?.cancel();
    options.cancelMeasurement();
  }

  onBeforeUnmount(() => {
    disposed = true;
    invalidate();
  });

  function isSelected(workspace: Workspace, score: Score) {
    return (
      !disposed &&
      workspace === toRaw(options.selectedWorkspace()) &&
      workspace.score === score &&
      options.enabled()
    );
  }

  function start(workspace: Workspace): Promise<LiveLayoutOutcome> {
    const source = toRaw(workspace);
    const { score, contentRevision } = source;
    if (!isSelected(source, score)) {
      return Promise.resolve('superseded');
    }
    if (current?.isCurrent()) {
      return current.promise;
    }
    if (current !== undefined) {
      invalidate();
    }

    const cancellation = Promise.withResolvers<LiveLayoutOutcome>();
    const deadline = Promise.withResolvers<never>();
    const timer = setTimeout(() => {
      deadline.reject(
        new Error(
          'LAYOUT_SETTLEMENT_FAILED: The layout did not settle within 20 seconds.',
        ),
      );
    }, 20_000);
    const isCurrent = () =>
      current?.promise === promise &&
      isSelected(source, score) &&
      source.contentRevision === contentRevision;

    async function run(): Promise<LiveLayoutOutcome> {
      const runStart = now();
      const outcome = await runUnprofiled();
      recordAsyncSpan('settlement.total', runStart, { outcome });
      return outcome;
    }

    async function runUnprofiled(): Promise<LiveLayoutOutcome> {
      // Let canceled measurement components unmount before starting another.
      await nextTick();
      await document.fonts.ready;
      if (!isCurrent()) {
        return 'superseded';
      }
      return options.settle(workspace, {
        isCurrent,
        async measure(layoutOptions, prepare) {
          const detached = profile('settlement.detachLayout', () =>
            detachLayout(source),
          );
          prepare(detached.copies);
          const result = await settleWorkspace(
            detached.workspace,
            async (templatePages) => {
              await nextTick();
              if (!isCurrent()) {
                throw new Error('LAYOUT_MEASUREMENT_STALE');
              }
              const measureStart = now();
              const heights = await measurements.measure(
                detached.workspace,
                templatePages,
                detached.originals,
                options.textBoxEditor(),
                (boxes, variants) =>
                  options.measureTextBoxes(
                    detached.workspace,
                    templatePages,
                    boxes,
                    variants,
                  ),
                isCurrent,
              );
              recordAsyncSpan('settlement.measureTextBoxes', measureStart, {
                boxes: heights.length,
              });
              return heights;
            },
            layoutOptions,
          );
          const breaksBefore = new Set<ScoreElement>();
          for (const copy of result.breaksBefore) {
            const original = detached.originals.get(copy);
            if (original !== undefined) {
              breaksBefore.add(original);
            }
          }
          return {
            copies: detached.copies,
            applyHeights: detached.applyHeights,
            pages: result.pages,
            breaksBefore,
          };
        },
      });
    }

    const promise: Promise<LiveLayoutOutcome> = Promise.race([
      run(),
      cancellation.promise,
      deadline.promise,
    ])
      .then((outcome): LiveLayoutOutcome => {
        if (!isCurrent()) {
          return 'superseded';
        }
        request.outcome = outcome;
        waitingForBlur = outcome === 'deferred';
        return outcome;
      })
      .catch((error: unknown): LiveLayoutOutcome => {
        const failedWhileCurrent = isCurrent();
        if (current?.promise === promise) {
          invalidate();
        }
        if (!failedWhileCurrent) {
          return 'superseded';
        }
        // The synchronous layout stays published.
        throw error;
      })
      .finally(() => clearTimeout(timer));

    const request: LayoutRequest = {
      isCurrent,
      promise,
      cancel: () => cancellation.resolve('superseded'),
    };
    current = request;
    return promise;
  }

  async function wait(workspace: Workspace): Promise<LiveLayoutOutcome> {
    const source = toRaw(workspace);
    const score = source.score;
    // MCP mutations can wait before and after editing. Bound retries without
    // letting an individual caller cancel a newer shared request.
    const deadline = Promise.withResolvers<never>();
    const timer = setTimeout(() => {
      deadline.reject(
        new Error(
          'LAYOUT_SETTLEMENT_FAILED: The current layout did not settle within 25 seconds.',
        ),
      );
    }, 25_000);
    let attempts = 0;
    try {
      while (isSelected(source, score)) {
        if (attempts++ === 12) {
          throw new Error(
            'LAYOUT_SETTLEMENT_FAILED: The layout was superseded too many times.',
          );
        }
        const pending = start(workspace);
        const outcome = await Promise.race([pending, deadline.promise]);
        await nextTick();
        if (
          outcome !== 'superseded' &&
          current?.promise === pending &&
          current.isCurrent()
        ) {
          return outcome;
        }
      }
      return 'superseded';
    } finally {
      clearTimeout(timer);
    }
  }

  // Restart settlement even when the content revision is unchanged, so that
  // uncommitted rich-text drafts are measured.
  function refresh(workspace: Workspace) {
    invalidate();
    void start(workspace).catch(console.error);
  }

  return {
    start,
    wait,
    invalidate,
    refresh,
    clearMeasurements: () => measurements.clear(),
    get isSettled() {
      return current?.outcome === 'settled' && current.isCurrent();
    },
    get waitingForBlur() {
      return waitingForBlur;
    },
  };
}
