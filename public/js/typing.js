// Turn a change in a text field into TV keyboard operations: how many characters to delete, then what to insert.
// Works for single keys, backspace, paste and keyboard autocorrect (which replaces a word in one go).
export function diffEdit(prev, next) {
  const a = [...prev], b = [...next]; // code points, so emoji count as one
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  return { del: a.length - i, add: b.slice(i).join('') };
}
