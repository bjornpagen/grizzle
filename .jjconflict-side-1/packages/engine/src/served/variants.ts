import { mapNonEmpty, type NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import * as Result from "@bjornpagen/grizzle-text/base/result"

/**
 * A ChangeSet compiled for every set of its fill contexts that may hold a fact, since a write into a query entry
 * compiles for the contexts a Db's claims hold (write/frontend/entry.ts): a decision over those contexts, each split by
 * whether a Db's claims hold a fact of it, whose leaves are the changes `C` compiled for the contexts the path holds.
 * The one split tree of every stage: prepared and compiled (program/workload/change.ts PreparedVariants,
 * CompiledVariants), served (ServedVariants) and loaded (packages/grizzle adapter/served/load.ts LoadedVariants), each
 * mapped, walked, decided and traversed here alone (variantsMap, variantPaths, variantOn, variantsTraverse).
 */
export type Variants<C> =
	| { readonly kind: "change"; readonly change: C }
	| {
			readonly kind: "split"
			readonly context: string
			readonly holding: Variants<C>
			readonly lacking: Variants<C>
	  }

/** `variants` with each change `f`'s of it, in the same splits: the one map of the split tree. */
export const variantsMap = <A, B>(variants: Variants<A>, f: (change: A) => B): Variants<B> =>
	variants.kind === "change"
		? Object.freeze({ kind: "change", change: f(variants.change) })
		: Object.freeze({
				kind: "split",
				context: variants.context,
				holding: variantsMap(variants.holding, f),
				lacking: variantsMap(variants.lacking, f)
			})

/**
 * A fill context a variant's path decides (Variants `split`): the context, and whether the path's Db holds a fact of
 * it.
 */
export interface HeldContext {
	readonly context: string
	readonly holding: boolean
}

/** A change of a split tree with the contexts its path decides, in the order the decision tests them. */
export interface VariantPath<C> {
	readonly change: C
	readonly contexts: ReadonlyArray<HeldContext>
}

/** Each change of `variants` with its path, after the contexts `contexts` decided above it, holding side first. */
const pathsUnder = <C>(
	variants: Variants<C>,
	contexts: ReadonlyArray<HeldContext>
): NonEmptyReadonlyArray<VariantPath<C>> => {
	if (variants.kind === "change") {
		return [{ change: variants.change, contexts }]
	}
	const [first, ...rest] = pathsUnder(variants.holding, [
		...contexts,
		{ context: variants.context, holding: true }
	])
	return [
		first,
		...rest,
		...pathsUnder(variants.lacking, [...contexts, { context: variants.context, holding: false }])
	]
}

/** Each change of `variants` with its path, holding side first: the one walk of the split tree. */
export const variantPaths = <C>(variants: Variants<C>): NonEmptyReadonlyArray<VariantPath<C>> =>
	pathsUnder(variants, [])

/** Each change of `variants`, holding side first. */
export const variantChanges = <C>(variants: Variants<C>): NonEmptyReadonlyArray<C> =>
	mapNonEmpty(variantPaths(variants), (path) => path.change)

/** The change of `variants` a Db runs whose claims hold a fact of each context `holds` says: the one decision. */
export const variantOn = <C>(variants: Variants<C>, holds: (context: string) => boolean): C =>
	variants.kind === "change"
		? variants.change
		: variantOn(holds(variants.context) ? variants.holding : variants.lacking, holds)

/**
 * `variants` with each change `f`'s of it, each split's lacking side first, so the changes are made in the order of the
 * subsets of the fill contexts counted with the first context as the lowest digit; or the first refusal in that order.
 */
export const variantsTraverse = <A, B, Err>(
	variants: Variants<A>,
	f: (change: A) => Result.Result<B, Err>
): Result.Result<Variants<B>, Err> => {
	switch (variants.kind) {
		case "change":
			return Result.map(f(variants.change), (change): Variants<B> => ({ kind: "change", change }))
		case "split":
			return Result.flatMap(variantsTraverse(variants.lacking, f), (lacking) =>
				Result.map(variantsTraverse(variants.holding, f), (holding): Variants<B> => ({
					kind: "split",
					context: variants.context,
					holding,
					lacking
				}))
			)
	}
}
