import { computed, type MaybeRefOrGetter, toValue } from 'vue';

import {
  createSelectedMartyria,
  type MusicSignChange,
} from '@/ckeditor-plugins/musicsign/musicsigndata';
import {
  type SelectedMusicSign,
  UPDATE_MUSIC_SIGN_COMMAND,
} from '@/ckeditor-plugins/musicsign/updatemusicsigncommand';
import {
  execForOwner,
  useActiveEditorForOwner,
  useEditorCommandObservableState,
} from '@/composables/useRichTextEditorRegistry';

/** The martyria or tempo selected in the owner's active text, if any. */
export function useSelectedMusicSign(owner: MaybeRefOrGetter<object>) {
  const editor = useActiveEditorForOwner(owner);
  const state = useEditorCommandObservableState(
    editor,
    UPDATE_MUSIC_SIGN_COMMAND,
    ['selected'],
  );
  const selected = computed(() =>
    state.isEnabled
      ? ((state.properties.selected ?? null) as SelectedMusicSign | null)
      : null,
  );
  const martyria = computed(() =>
    selected.value?.sign.kind === 'martyria'
      ? createSelectedMartyria(selected.value.sign, selected.value.resolved)
      : null,
  );
  const tempo = computed(() =>
    selected.value?.sign.kind === 'tempo' ? selected.value.sign : null,
  );

  // The change holds score martyria fields too, which the sign leaves out.
  function update(change: object) {
    execForOwner(
      toValue(owner),
      UPDATE_MUSIC_SIGN_COMMAND,
      change as MusicSignChange,
    );
  }

  return { editor, selected, martyria, tempo, update };
}
