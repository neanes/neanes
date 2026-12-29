import { inject } from 'vue';

import { editorPreferencesKey } from '@/injectionKeys';
import { TempoElement } from '@/models/Element';
import type { TempoSign } from '@/models/Neumes';

/** The BPM a newly chosen tempo sign gets, by the user's preferences. */
export function useDefaultBpm() {
  const editorPreferences = inject(editorPreferencesKey)!;

  return (tempo: TempoSign) =>
    editorPreferences.value.getDefaultTempo(tempo) ??
    TempoElement.getDefaultBpm(tempo);
}
