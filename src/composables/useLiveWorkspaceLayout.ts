import { nextTick, onBeforeUnmount, toRaw } from 'vue';

import type { ScoreElement } from '@/models/Element';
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
import type { SettlementLayoutOptions } from '@/services/rendering/workspaceLayoutSettlement';
import { now, profile, recordAsyncSpan } from '@/utils/layoutProfiler';
import { yieldToEventLoop } from '@/utils/yieldToEventLoop';

export type LiveLayoutTrial = {
  isCurrent: () => boolean;
  measure: (
    options: SettlementLayoutOptions,
    prepare: (copies: ReturnType<typeof detachLayout>['copies']) => void,
    // The trial lays out uncommitted draft content.
    draft: boolean,
  ) => Promise<
    Pick<ReturnType<typeof detachLayout>, 'copies' | 'applyHeights'> &
      Awaited<ReturnType<typeof settleWorkspace>>
  >;
  // Resolves once user input has paused, or at once for a waited request.
  // Call it before publishing so that a refinement cannot interrupt input.
  // A full replay prepares every paragraph of the originals, unlike one that
  // reuses all of their last layout's paragraphs.
  waitForIdleInput: (fullReplay: boolean) => Promise<void>;
};

type LayoutRequest = {
  isCurrent: () => boolean;
  outcome?: LiveLayoutOutcome;
  promise: Promise<LiveLayoutOutcome>;
  cancel: () => void;
  // Started on idle, so it publishes only after input pauses. Waiters clear
  // this and wake a publication that is waiting for input to pause.
  background: boolean;
  wake?: () => void;
};

// Settlement starts after a pause in user input. Input that edits the score
// supersedes it; other input only postpones its start and its publication.
const IDLE_DELAY_MS = 750;
// Settlement work, excluding pauses for input, fails after this long.
const SETTLEMENT_LIMIT_MS = 20_000;
// A main-thread step shorter than this delays input unnoticeably. When every
// step of a workspace's last settlement was, its next one starts after this
// shorter pause, which still collapses a burst of typing into one settlement.
// Publishing replays a layout and re-renders, so it waits for a pause only
// when the last detached pass reached this.
const UNNOTICEABLE_STEP_MS = 100;
const QUICK_START_DELAY_MS = 150;
// Pressing a modifier alone cannot change the layout.
const MODIFIER_KEYS = new Set(['Shift', 'Control', 'Alt', 'AltGraph', 'Meta']);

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
  let idleTimer: ReturnType<typeof setTimeout> | undefined;
  // Page breaks the last published settlement added for page-restarted
  // footnotes.
  const settledBreaks = new WeakMap<Workspace, ReadonlySet<ScoreElement>>();
  // The longest main-thread step of each workspace's last measured
  // settlement: copying the score or a detached pass.
  const longestSteps = new WeakMap<Workspace, number>();

  function cancelIdle() {
    clearTimeout(idleTimer);
    idleTimer = undefined;
    startOnRelease = false;
  }

  function invalidate() {
    cancelIdle();
    const request = current;
    current = undefined;
    waitingForBlur = false;
    request?.cancel();
    options.cancelMeasurement();
  }

  let lastInputAt = -Infinity;
  // A drag sends no further presses, so settlement neither starts nor
  // publishes before release. Each pointer is released on its own.
  const pressedPointers = new Set<number>();
  // The idle delay ended during a press, so release restarts it.
  let startOnRelease = false;
  // When settlement last started on idle, for tests of the start delay.
  let idleStartedAt: number | undefined;

  function onUserInput(event: Event) {
    if (event instanceof KeyboardEvent && MODIFIER_KEYS.has(event.key)) {
      return;
    }
    lastInputAt = performance.now();
    if (event instanceof PointerEvent) {
      pressedPointers.add(event.pointerId);
    }
    // A held key that does not edit the score, such as an arrow key, sends
    // only repeats, so they postpone the start too.
    if (idleTimer !== undefined) {
      schedule();
    }
  }

  function onPointerRelease(event: Event) {
    if (event instanceof PointerEvent) {
      pressedPointers.delete(event.pointerId);
    } else {
      // The window lost focus, so no release may arrive.
      pressedPointers.clear();
    }
    lastInputAt = performance.now();
    if (startOnRelease && pressedPointers.size === 0) {
      schedule();
    }
    current?.wake?.();
  }

  const listeners = [
    ['keydown', onUserInput],
    ['pointerdown', onUserInput],
    // Scrolling sends no press, but layout work during it stutters.
    ['wheel', onUserInput],
    ['pointerup', onPointerRelease],
    ['pointercancel', onPointerRelease],
  ] as const;
  for (const [type, listener] of listeners) {
    window.addEventListener(type, listener, { capture: true, passive: true });
  }
  // A release outside the window may not arrive. Element blur does not
  // bubble, so without capture this hears only the window losing focus.
  window.addEventListener('blur', onPointerRelease);

  onBeforeUnmount(() => {
    disposed = true;
    for (const [type, listener] of listeners) {
      window.removeEventListener(type, listener, { capture: true });
    }
    window.removeEventListener('blur', onPointerRelease);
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

  function start(
    workspace: Workspace,
    background = false,
  ): Promise<LiveLayoutOutcome> {
    cancelIdle();
    const source = toRaw(workspace);
    const { score, contentRevision } = source;
    if (!isSelected(source, score)) {
      return Promise.resolve('superseded');
    }
    if (current?.isCurrent()) {
      if (!background && current.background) {
        current.background = false;
        current.wake?.();
      }
      return current.promise;
    }
    if (current !== undefined) {
      invalidate();
    }

    const cancellation = Promise.withResolvers<LiveLayoutOutcome>();
    // The deadline bounds the work of settlement, not time paused for input.
    const deadline = Promise.withResolvers<never>();
    let remainingMs = SETTLEMENT_LIMIT_MS;
    let deadlineStart = performance.now();
    const failSettlement = () =>
      deadline.reject(
        new Error(
          'LAYOUT_SETTLEMENT_FAILED: The layout did not settle within 20 seconds.',
        ),
      );
    let timer = setTimeout(failSettlement, remainingMs);
    function pauseDeadline() {
      clearTimeout(timer);
      remainingMs -= performance.now() - deadlineStart;
    }
    function resumeDeadline() {
      deadlineStart = performance.now();
      timer = setTimeout(failSettlement, remainingMs);
    }
    // The last detached pass, and the first, which prepares every paragraph.
    let publishEstimate = Infinity;
    let fullPassEstimate: number | undefined;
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
      let measuredBreaks: ReadonlySet<ScoreElement> | undefined;
      const outcome = await options.settle(workspace, {
        isCurrent,
        waitForIdleInput,
        async measure(layoutOptions, prepare, draft) {
          const detachStart = performance.now();
          const detached = profile('settlement.detachLayout', () =>
            detachLayout(source),
          );
          prepare(detached.copies);
          let longestStep = performance.now() - detachStart;
          // Each phase of a large score can take hundreds of milliseconds.
          // Let input run between them; an edit then supersedes this pass.
          await yieldToEventLoop();
          // The first pass prepares every paragraph, like the longest step
          // of the last settlement.
          await pauseForInput(longestSteps.get(source) ?? Infinity);
          let passStart = performance.now();
          const result = await settleWorkspace(
            detached.workspace,
            async (templatePages) => {
              // The replay costs about as much as a detached pass.
              publishEstimate = performance.now() - passStart;
              fullPassEstimate ??= publishEstimate;
              longestStep = Math.max(longestStep, publishEstimate);
              await nextTick();
              await yieldToEventLoop();
              // Measurement mostly waits for rendering.
              await pauseForInput(0);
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
              // Measurement awaits rendering, so input may have begun. The next
              // pass costs about as much as the last one.
              await pauseForInput(publishEstimate);
              passStart = performance.now();
              return heights;
            },
            layoutOptions,
          );
          longestSteps.set(source, longestStep);
          const breaksBefore = new Set<ScoreElement>();
          for (const copy of result.breaksBefore) {
            const original = detached.originals.get(copy);
            if (original !== undefined) {
              breaksBefore.add(original);
            }
          }
          // Breaks measured with a draft must not outlive an undo of it, so
          // later synchronous layouts keep the last committed settlement's.
          measuredBreaks = draft ? undefined : breaksBefore;
          return {
            copies: detached.copies,
            applyHeights: detached.applyHeights,
            pages: result.pages,
            breaksBefore,
          };
        },
      });
      if (outcome === 'settled' && measuredBreaks !== undefined) {
        settledBreaks.set(source, measuredBreaks);
      }
      return outcome;
    }

    // Sleep until the delay ends, the pointer is released, or a waiter
    // clears background.
    async function sleep(delay: number) {
      const wake = Promise.withResolvers<void>();
      request.wake = wake.resolve;
      const wakeTimer = setTimeout(wake.resolve, delay);
      await wake.promise;
      clearTimeout(wakeTimer);
      request.wake = undefined;
    }

    // How long background work that takes stepMs must still wait for input
    // to pause. A drag sends no further presses, so it waits until release.
    // A step that delays input unnoticeably need not wait for other input.
    function inputDelay(stepMs: number) {
      if (pressedPointers.size > 0) {
        return IDLE_DELAY_MS;
      }
      const pause = stepMs < UNNOTICEABLE_STEP_MS ? 0 : IDLE_DELAY_MS;
      return lastInputAt + pause - performance.now();
    }

    // Wait while a background request is current and input continues. A
    // waited request proceeds.
    async function waitWhileInputContinues(stepMs: number) {
      while (request.background && isCurrent()) {
        const delay = inputDelay(stepMs);
        if (delay <= 0) {
          break;
        }
        await sleep(delay);
      }
    }

    // Background work would stall a drag, or input such as scrolling, so a
    // step of stepMs pauses until that input pauses.
    async function pauseForInput(stepMs: number) {
      let pauseStart: number | undefined;
      if (request.background && isCurrent() && inputDelay(stepMs) > 0) {
        pauseStart = now();
        pauseDeadline();
        await waitWhileInputContinues(stepMs);
        recordAsyncSpan('settlement.waitForInput', pauseStart);
      }
      // A superseded request has cleared its deadline for good.
      if (!isCurrent()) {
        throw new Error('LAYOUT_MEASUREMENT_STALE');
      }
      if (pauseStart !== undefined) {
        resumeDeadline();
      }
    }

    async function waitForIdleInput(fullReplay: boolean) {
      // Publication stays pending while input continues, until it pauses or
      // an edit supersedes this request.
      pauseDeadline();
      // A cheap publication need not wait for a pause, but still never
      // re-renders during a drag.
      const estimate = fullReplay
        ? (fullPassEstimate ?? Infinity)
        : publishEstimate;
      const waitStart = now();
      await waitWhileInputContinues(estimate);
      if (now() > waitStart) {
        recordAsyncSpan('settlement.waitForPublish', waitStart);
      }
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
        // A failure does not establish this content's breaks, so later
        // synchronous layouts must not keep forcing an earlier settlement's.
        settledBreaks.delete(source);
        // The synchronous layout stays published.
        throw error;
      })
      .finally(() => clearTimeout(timer));

    const request: LayoutRequest = {
      isCurrent,
      promise,
      cancel: () => {
        cancellation.resolve('superseded');
        // End a sleep at once rather than at its next timeout.
        request.wake?.();
      },
      background,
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

  // Restart settlement once the user is idle, even when the content revision
  // is unchanged, so that uncommitted rich-text drafts are measured.
  function schedule() {
    invalidate();
    if (!options.enabled()) {
      return;
    }
    // Unknown until a settlement of this workspace has been measured.
    const longestStep =
      longestSteps.get(toRaw(options.selectedWorkspace())) ?? Infinity;
    idleTimer = setTimeout(
      () => {
        // Copying and laying out a large score would stall a drag.
        if (pressedPointers.size > 0) {
          idleTimer = undefined;
          startOnRelease = true;
          return;
        }
        idleStartedAt = performance.now();
        void start(options.selectedWorkspace(), true).catch(console.error);
      },
      longestStep < UNNOTICEABLE_STEP_MS ? QUICK_START_DELAY_MS : IDLE_DELAY_MS,
    );
  }

  // The page breaks to keep until the next settlement replaces them.
  function carriedBreaks(workspace: Workspace) {
    const source = toRaw(workspace);
    if (!options.enabled()) {
      // Stale breaks must not return if settlement is enabled again.
      settledBreaks.delete(source);
      return undefined;
    }
    return settledBreaks.get(source);
  }

  return {
    wait,
    carriedBreaks,
    invalidate,
    schedule,
    clearMeasurements: () => measurements.clear(),
    get isSettled() {
      return current?.outcome === 'settled' && current.isCurrent();
    },
    get waitingForBlur() {
      return waitingForBlur;
    },
    get idleStartedAt() {
      return idleStartedAt;
    },
  };
}
