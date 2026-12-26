// Numbers as the stores print them: a comma before the cents, a dot between the thousands.

/**
 * The first number of a price text: «1.234,56 €» → 1234.56, «1,99€/τεμ.» → 1.99, «€6.08» →
 * 6.08; null when it has none. A dot counts as the thousands' only when cents follow after
 * a comma: «1.745» stays 1.745, as My Market's analytics write a price.
 * @param {unknown} text
 */
export function euros(text) {
  const n = String(text ?? '').replace(/\s/g, '').match(/\d{1,3}(?:\.\d{3})+,\d+|\d+(?:[.,]\d+)?/)?.[0];
  if (!n) return null;
  return parseFloat((n.includes('.') && n.includes(',') ? n.replace(/\./g, '') : n).replace(',', '.'));
}

/**
 * «5.276 προϊόντα» → 5276; null when there is no number.
 * @param {unknown} text
 */
export function wholeNumber(text) {
  const n = String(text ?? '').match(/\d[\d.]*/)?.[0];
  return n ? parseInt(n.replace(/\./g, ''), 10) : null;
}
