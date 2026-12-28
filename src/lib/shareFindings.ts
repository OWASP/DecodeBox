import type { RecipeStep } from '../engine';
import { looksLikeCredential } from '../engine/analysis/findings';

export interface UnmarkedSecret {
  stepId: RecipeStep['uid'];
  argumentId: RecipeStep['args'][number]['name'];
}

/**
 * Best-effort check for credential-shaped values in any string argument. Disabled
 * steps are included because they are serialised into the link. Returns identifiers
 * only, never the matched text. A match means "review this"; an empty result does not
 * mean a recipe is safe to share.
 */
export function findUnmarkedSecrets(steps: RecipeStep[]): UnmarkedSecret[] {
  const found: UnmarkedSecret[] = [];
  for (const step of steps) {
    for (const arg of step.args) {
      if (typeof arg.value !== 'string' || arg.value === '') continue;
      if (looksLikeCredential(arg.value)) found.push({ stepId: step.uid, argumentId: arg.name });
    }
  }
  return found;
}
