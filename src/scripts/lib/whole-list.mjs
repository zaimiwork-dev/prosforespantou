// Did a reader see the store's whole list? One answer for every adapter.
//
// A partial read ends no offer (AGENTS.md, rule 6), and the pipeline's own guard only
// notices a run that brought less than half of what is live: whatever is missing above
// that, the reader has to tell. So what is not known to be whole is partial. A store
// that stops printing its total looks exactly like a list that has ended: with one card
// too few on page 60 of 88 the rest were taken for gone (made-up pages, 2026-12-25).

/**
 * Why a reading may not be everything, in words for the run's warnings; [] = it is whole.
 *   read      how many entries were seen
 *   stated    how many the store says there are, null when it says nothing
 *   of        what is counted
 *   limit     a run told to stop early never saw the whole list
 *   mayMiss   how many may be missing: a few sell out while we read
 *   problems  what else went wrong, already in words (a page that did not come)
 * @param {{ read: number, stated?: number | null, of?: string, limit?: number, mayMiss?: number, problems?: string[] }} list
 * @returns {string[]}
 */
export function whyPartial({ read, stated = null, of = 'products', limit = Infinity, mayMiss = 0, problems = [] }) {
  if (Number.isFinite(limit)) return [...problems, `Stopped at LIMIT=${limit}.`];
  if (stated == null) return [...problems, `The store did not say how many ${of} it lists; ${read} were read.`];
  return read < stated - mayMiss ? [...problems, `Read ${read} of the ${stated} ${of} the store lists.`] : [...problems];
}
