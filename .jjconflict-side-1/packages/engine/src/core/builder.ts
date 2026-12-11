import { hostMintOf } from "#compiler/core/brand.ts"
import { malformedDescription } from "#compiler/core/errors.ts"
import { captureLoc } from "#compiler/core/loc.ts"
import type { MintOfConstructor } from "#compiler/types/fields/constructors.ts"

/** The least of a union of counts, counted up from 0. */
type Least<
	L extends number,
	Acc extends ReadonlyArray<unknown> = readonly []
> = Acc["length"] extends L ? Acc["length"] : Least<L, readonly [...Acc, unknown]>

/** The greatest of a union of finite counts, each passed as it is counted up to, until one is left. */
type Most<L extends number, Acc extends ReadonlyArray<unknown> = readonly []> = [L] extends [
	Acc["length"]
]
	? Acc["length"]
	: Most<Exclude<L, Acc["length"]>, readonly [...Acc, unknown]>

/**
 * The count of a parameter list's required parameters, those before its first optional or rest one, per tuple of a
 * union: a required parameter is a head every list of its type has.
 */
type Leads<P, Acc extends ReadonlyArray<unknown> = readonly []> = P extends readonly [
	unknown,
	...infer Rest
]
	? Leads<Rest, readonly [...Acc, unknown]>
	: Acc["length"]

/**
 * The argument counts a builder's parameter list `P` admits, as its types state them: the fewest, its required
 * parameters, and the most, every parameter, or no most where its last parameter is a rest list. A builder's arity is
 * this, so a count the types do not state is a type error where the builder is declared.
 */
export type Arity<P extends ReadonlyArray<unknown>> = [P] extends [never]
	? "TypeScript reads no parameter list of this signature: state its arity with builderOfStatedArity"
	: number extends P["length"]
		? readonly [fewest: Least<Leads<P>>]
		: readonly [fewest: Least<Leads<P>>, most: Most<Required<P>["length"]>]

/** Any function a JavaScript caller can call, as the boundary holds it. */
type Callable = (...args: never) => unknown

/** Each builder the boundary made, by its value, and its path and arity: what the public surface's test reads. */
const declared = new WeakMap<object, DeclaredBuilder>()

/** A builder's path on the public surface, `str.bytes`, and the argument counts it admits. */
export interface DeclaredBuilder {
	readonly path: string
	readonly arity: readonly [fewest: number] | readonly [fewest: number, most: number]
}

/** The path and arity `value` was made a builder under, none for a value no builder is. */
export const declaredBuilder = (value: unknown): DeclaredBuilder | undefined =>
	typeof value === "function" ? declared.get(value) : undefined

/** Whether `given` arguments are outside the counts `arity` admits. */
const outside = (arity: DeclaredBuilder["arity"], given: number): boolean =>
	given < arity[0] || given > (arity[1] ?? Number.POSITIVE_INFINITY)

/** The sentence that names the counts `arity` admits. */
const countsText = (arity: DeclaredBuilder["arity"]): string =>
	arity.length === 1
		? `at least ${arity[0]}`
		: arity[0] === arity[1]
			? `${arity[0]}`
			: `${arity[0]} to ${arity[1]}`

/** The public builder at `path` over `implementation`, admitting the counts `arity` states (builder). */
const made = <F extends Callable>(
	path: string,
	arity: DeclaredBuilder["arity"],
	implementation: F
): F => {
	const proxy = new Proxy(implementation, {
		apply: (target, receiver, args: ReadonlyArray<unknown>) => {
			if (outside(arity, args.length)) {
				throw malformedDescription(
					captureLoc(path, []),
					`${path} takes ${countsText(arity)} argument${arity[arity.length - 1] === 1 ? "" : "s"}, given ${args.length}`
				)
			}
			const built: unknown = Reflect.apply(target, receiver, args)
			return built
		}
	})
	declared.set(proxy, Object.freeze({ path, arity }))
	return proxy
}

/**
 * The public builder at `path` over `implementation`: the one boundary every function of grizzle's public surface is
 * made by, which refuses a JavaScript caller's argument list of a count its types forbid, an argument past its last
 * parameter or a missing required one, as CompileError MalformedDescription, before the implementation reads any; so
 * no builder ignores an argument it was given. `arity` is the counts its parameter list admits (Arity), checked
 * against its types. The builder is the implementation behind a proxy that checks the count of each call's arguments,
 * then calls the implementation with the receiver and the arguments it was given, so it keeps the implementation's
 * members.
 */
export const builder = <F extends Callable>(
	path: string,
	arity: NoInfer<Arity<Parameters<F>>> & DeclaredBuilder["arity"],
	implementation: F
): F => made(path, arity, implementation)

/**
 * builder over a signature whose parameter list TypeScript does not read whole, so its arity is stated beside it, and
 * `why` names the reason: Parameters of it is never, its rest parameter's type is deferred, or its count follows a type
 * parameter that Parameters erases to its constraint (a domain's keys, MintKey), so the erased list states one count of
 * several.
 */
export const builderOfStatedArity = <F extends Callable>(
	path: string,
	arity: DeclaredBuilder["arity"],
	_why: string,
	implementation: F
): F => made(path, arity, implementation)

/**
 * mintOf(key): the mint of the host types under a key of its caller's module (core/brand.ts hostMintOf), the one
 * unchecked conversion a consumer makes into a domain's host type. Defined here (in dsl-core, shared by both the
 * authoring DSL and the runtime entry) so runtime Workers can mint domain values without loading schema builders.
 */
export const mintOf: MintOfConstructor = builder("mintOf", [1, 1], hostMintOf)
