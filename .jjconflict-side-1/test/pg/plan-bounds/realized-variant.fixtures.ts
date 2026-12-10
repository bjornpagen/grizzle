/**
 * What realized-variant.test.ts reads: the desk notes (test/support/programs/desk-notes.ts) measured on a Db whose
 * token names a desk and on one whose token names none, each the variant its claims select.
 */
import type { MeasuredWorld } from "#test/pg/plan-bounds/planned-queries.fixtures.ts"
import { notesAt } from "#test/support/programs/desk-notes.ts"

/** What a case reaches: a Db whose claims hold the desk, or one whose claims hold none. */
export type VariantFeature = "a Db holding the desk" | "a Db holding no desk"

/**
 * The world measured on a Db whose token names desk 1 (`holding`), its file inserting a memo of desk 1's, its author
 * filled from Desk, and a plain fact; or on one whose token names none, its file inserting the plain fact alone: each
 * a call that succeeds.
 */
export const variantWorld = (holding: boolean): MeasuredWorld<VariantFeature> => ({
	built: notesAt,
	payload: holding ? { desk: { sub: 1 } } : {},
	calls: () => [
		{
			program: "file",
			kind: "write",
			input: {
				params: {},
				facts: {
					insert: { Filed: holding ? [{ id: 1, body: 1 }] : [], Plain: [{ id: 1 }] }
				}
			},
			reaches: [holding ? "a Db holding the desk" : "a Db holding no desk"]
		}
	]
})
