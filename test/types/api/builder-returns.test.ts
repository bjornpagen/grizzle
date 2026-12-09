/**
 * A generic builder's type as a caller reads it (test/types/api/builder-returns.ts): over every generic builder of the
 * schema barrel, ReturnType<typeof builder> is no `any`, so a caller's type of a built value is the builder's own. Each
 * builder is a cell of the box; a batch's cells are one program. Oracle: the builder's own value type, which `any` is
 * not.
 */
import { word } from "@bjornpagen/testing/dictionary"
import { finite } from "@bjornpagen/testing/gen"
import { boxAgreement } from "#test/support/types/batch/agreement.ts"
import { builderReturnsBox } from "#test/types/api/builder-returns.dictionary.ts"
import { builderReturnsProgram } from "#test/types/api/builder-returns.ts"

/** Every generic builder of the schema barrel returns its own type to a caller's ReturnType, never `any`. */
export const builderReturns = boxAgreement(finite(word(builderReturnsBox)), {
	box: "every generic builder of public/schema.ts whose type params its parameters bound alone, its members among them (closed.ordered, unit.sealed, context.*)",
	situations: [],
	notes: () => [],
	program: builderReturnsProgram,
	oracle: { kind: "specification", name: "each builder's own value type, no any" },
	kept: [],
	kills: [
		{
			file: "packages/engine/src/schema/api.ts",
			original:
				"export const mutable = <R extends AnyRelation>(target: R, ...extra: readonly []): Mutable<R> =>",
			replacement:
				"export const mutable = <R extends AnyRelation>(target: R, ...extra: ReadonlyArray<never>): Mutable<R> =>",
			why: "mutable's extra argument is a rest of never, which erases R, so ReturnType<typeof mutable> is any and its cell fails."
		}
	]
})
