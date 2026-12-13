/**
 * What equalities binding some columns of a source reach of its rows, by its declared facts alone, never a measured
 * statistic: one row where they hold a unique key whole (`key`); a share no fact bounds where one of them is a column of
 * many values (`many`: a range of an index the read is sought by); else a share of the source as large as one of a
 * roster's codes or a boolean's values selects (`few`, ir/scalar.ts fewValued: a closed id's code or a boolean alone),
 * which bounds no scan, so no read is sought or probed at it. The one judgement of a read's equalities: the Binder's
 * (sql/bind.ts), of each stored table at the columns an earlier item or a fixed value binds, and the pattern pass's
 * (lower/optimize/pattern drivenBy), of each source at the columns a list's rows reach.
 */
export type Reach = "key" | "many" | "few"

/**
 * The reach of equalities binding columns that hold a key of their source whole (`keyed`) or not, each of them an index
 * holds by equality holding many values or few (`holds`, one for each such column).
 */
export const readReach = (keyed: boolean, holds: ReadonlyArray<"many" | "few">): Reach =>
	keyed ? "key" : holds.includes("many") ? "many" : "few"

/** The lesser of two reaches (Reach): `few` below `many` below `key`. */
export const leastReach = (a: Reach, b: Reach): Reach =>
	a === "few" || b === "few" ? "few" : a === "many" || b === "many" ? "many" : "key"

/** Whether the reach `a` binds closer than `b` (Reach): `key` above `many` above `few`. */
export const reachAbove = (a: Reach, b: Reach): boolean => a !== b && leastReach(a, b) === b

/** Whether `reach` reaches at least `at` (Reach): `key` reaches `many`, never the reverse. */
export const reachesAt = (reach: Reach, at: Exclude<Reach, "few">): boolean =>
	reach === "key" || (reach === "many" && at === "many")
