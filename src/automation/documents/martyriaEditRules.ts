import type { MartyriaElement } from '@/models/Element';
import type { Fthora } from '@/models/Neumes';
import {
  fthoraInterpretationKeys,
  getFthoraChange,
} from '@/services/elementEditing';

/**
 * UI selection always chooses a default interpretation. A partial API update
 * preserves custom ones when the fthora is unchanged, and explicit nulls.
 * `current` is null for something being created.
 */
export function addDefaultFthoraInterpretations(
  update: Record<string, unknown>,
  current: object | null,
) {
  for (const key of Object.keys(
    fthoraInterpretationKeys,
  ) as (keyof typeof fthoraInterpretationKeys)[]) {
    if (
      Object.hasOwn(update, key) &&
      !Object.hasOwn(update, fthoraInterpretationKeys[key]) &&
      (current === null || update[key] !== (Reflect.get(current, key) ?? null))
    ) {
      Object.assign(update, getFthoraChange(key, update[key] as Fthora | null));
    }
  }
}

export function assertSingleMartyriaTempo({
  tempo,
  tempoLeft,
  tempoRight,
}: Partial<Pick<MartyriaElement, 'tempo' | 'tempoLeft' | 'tempoRight'>>) {
  if (
    [tempo, tempoLeft, tempoRight].filter((value) => value != null).length > 1
  ) {
    throw new Error(
      'INVALID_NEUME_COMBINATION: Martyria tempo, tempoLeft, and tempoRight are mutually exclusive. Explicitly clear the other fields with null or reset.',
    );
  }
}
