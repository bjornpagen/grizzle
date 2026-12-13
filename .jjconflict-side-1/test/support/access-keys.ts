/** Access requests as tests state them: keys in index order with how many lead bound by equality. */

import type { AccessKeys } from "#compiler/sql/requests.ts"

/** `keys` in index order, the first `fixed` bound by equality and the rest ordered (sql/requests.ts AccessKeys). */
export const accessKeys = <K>(keys: ReadonlyArray<K>, fixed: number): AccessKeys<K> => ({
	equality: keys.slice(0, fixed),
	ordered: keys.slice(fixed)
})
