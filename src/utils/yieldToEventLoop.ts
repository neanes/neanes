/**
 * Let pending input and rendering run before continuing long work. Awaiting a
 * resolved promise or `nextTick` does not do this, since microtasks run
 * before the event loop takes the next task.
 */
export function yieldToEventLoop(): Promise<void> {
  // Safari does not implement the Prioritized Task Scheduling API.
  if (typeof scheduler !== 'undefined' && 'yield' in scheduler) {
    return scheduler.yield();
  }
  return new Promise((resolve) => setTimeout(resolve, 0));
}
