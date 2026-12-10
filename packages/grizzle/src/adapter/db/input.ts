import { Array as Arr, Predicate, Result } from "effect"
import { readHost } from "#adapter/engine.ts"
import { CallInputRefused } from "#adapter/errors/failures.ts"
import type { InputShape } from "#compiler/plan/runtime.ts"

/**
 * The own data properties of `value`, a record no list, each read once through its own descriptor, by name; or none,
 * for any other value, and for one that holds a symbol key, a getter or a setter. A caller of it reads under readHost,
 * since a proxy's ownKeys or descriptor trap may throw.
 */
export const ownData = (value: unknown): ReadonlyMap<string, unknown> | undefined => {
	if (!Predicate.isObject(value) || Arr.isArray(value)) {
		return undefined
	}
	const read = new Map<string, unknown>()
	for (const key of Reflect.ownKeys(value)) {
		const descriptor =
			typeof key === "string" ? Reflect.getOwnPropertyDescriptor(value, key) : undefined
		if (
			typeof key !== "string" ||
			descriptor === undefined ||
			!Predicate.hasProperty(descriptor, "value")
		) {
			return undefined
		}
		read.set(key, descriptor.value)
	}
	return read
}

/**
 * A call's input as any caller passes it, read once at the boundary that admits it (db/handles.ts), before any SQL: one
 * shape at the wire and in process (live/program.ts Input), `{ params, facts }`, both always present, `{}` where the
 * program takes none, and a paged member's `{ params, facts, window }`. Each member is read once, through its own
 * property's descriptor (exactRecord), never by a property read a getter or a proxy answers, and every later read is of
 * what this read left; each value stays opaque here, to be read at its own boundary: the parameters by the program's
 * declared names (reader/params.ts), the facts by the ChangeSet's array members (runtime/write/members.ts
 * memberFactsOf), the window by its anchor and size (page/window.ts). A value that is no record of exactly those
 * members, holds an accessor among them, or whose reading throws, is CallInputRefused at `envelope`.
 *
 * The own data properties of `value` (ownData), a record no list whose own keys are exactly `keys`, by name; or none,
 * for any other value. A caller of it reads under readHost.
 */
export const exactRecord = (
	value: unknown,
	keys: ReadonlyArray<string>
): ReadonlyMap<string, unknown> | undefined => {
	const read = ownData(value)
	return read !== undefined && read.size === keys.length && Arr.every(keys, (key) => read.has(key))
		? read
		: undefined
}

/** A call's input: its parameters and its facts, each as the caller passed it. */
export interface CallInput {
	readonly params: unknown
	readonly facts: unknown
}

/** A paged member's call's input: its parameters, its facts and its window, each as the caller passed it. */
export interface WindowedInput extends CallInput {
	readonly window: unknown
}

/** The members of `input` under `keys` (exactRecord), read under readHost, or CallInputRefused at `fault`. */
const readExact = (
	input: unknown,
	keys: ReadonlyArray<string>,
	fault: InputShape
): Result.Result<ReadonlyMap<string, unknown>, CallInputRefused> =>
	Result.mapError(
		readHost(fault, () => Result.fromNullishOr(exactRecord(input, keys), () => fault)),
		(kind) => new CallInputRefused({ fault: { kind } })
	)

/** A call's input read off the caller's `input` (see the header). */
export const callInput = (input: unknown): Result.Result<CallInput, CallInputRefused> =>
	Result.map(readExact(input, ["params", "facts"], "envelope"), (read) => ({
		params: read.get("params"),
		facts: read.get("facts")
	}))

/** A paged member's call's input read off the caller's `input` (see the header). */
export const windowedInput = (input: unknown): Result.Result<WindowedInput, CallInputRefused> =>
	Result.map(readExact(input, ["params", "facts", "window"], "envelope"), (read) => ({
		params: read.get("params"),
		facts: read.get("facts"),
		window: read.get("window")
	}))

/** The facts of a call of a member that takes none: `{}`, a record with no own key, or CallInputRefused at `facts`. */
export const noFacts = (facts: unknown): Result.Result<void, CallInputRefused> =>
	Result.map(readExact(facts, [], "facts"), (): void => undefined)
