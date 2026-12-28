import { onScopeDispose } from 'vue';

const commits = new Set<() => void>();

/** Registers how the calling editor puts its unsaved text into the score. */
export function useModeKeyTextCommit(commit: () => void) {
  commits.add(commit);
  onScopeDispose(() => commits.delete(commit));
}

/** Puts text that is still being edited into the score. */
export function commitModeKeyText() {
  for (const commit of commits) {
    commit();
  }
}
