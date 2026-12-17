/**
 * The Delete (10 Dec) and Reset (17 Dec) tournament confirm words. Pure, so the dialog and the
 * server agree.
 */

/** What the admin types to delete it: "delete TH Office Games · Dec 2026". */
export function deletePhrase(name: string): string {
  return `delete ${name}`;
}

/**
 * Whether the typed text confirms the delete. Case, spaces and punctuation don't matter, so
 * the "·" in a name needn't be typed on a phone: "delete th office games dec 2026" counts.
 */
export function confirmsDelete(typed: string, name: string): boolean {
  return same(typed, deletePhrase(name));
}

/** What the admin types to reset it: "reset TH Office Games · Dec 2026". */
export function resetPhrase(name: string): string {
  return `reset ${name}`;
}

/** Whether the typed text confirms the reset, by the same rules as the delete. */
export function confirmsReset(typed: string, name: string): boolean {
  return same(typed, resetPhrase(name));
}

function same(typed: string, phrase: string): boolean {
  const norm = (s: string) =>
    s
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, " ")
      .trim();
  return norm(typed) !== "" && norm(typed) === norm(phrase);
}
