/**
 * Keeps a dialog open while Escape is held. The press that closes a list inside
 * the dialog would otherwise repeat and close the dialog too, losing its unsaved
 * changes. Use it as the `escape-key-down` handler of the dialog content.
 */
export function preventRepeatedEscape(event: KeyboardEvent) {
  if (event.repeat) {
    event.preventDefault();
  }
}
