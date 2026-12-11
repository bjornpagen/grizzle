/**
 * A bulk loader's units packed into calls of one change member (`packedCalls`), unit order kept: each call is the
 * longest run of the next units its flight carries, each fitted exactly as its once would be (run.ts fitWrite), so a
 * call it gives is sent as it was fitted, with no second bind.
 *
 * Each unit is fitted alone once, and its statements sized (wire/batch.ts statementSize): its write statements, each
 * parameter's bytes, a binary array's as its header and its elements, and the rest of its flight, its frame and
 * read-backs, which a call of the member's parameters carries alike whatever its facts. A run's size is its units'
 * sizes added: a statement of one name sums its arrays' elements under one header, the rest is counted once, so a
 * call of units that share no fact is sized exactly as its fit measures it, and one whose units share facts, rows or
 * groups is sized above it, never below (an array of distinct facts holds every element once; a merged family row
 * is one row). A unit joins the run while the added size is within every bound its fit checks (the Bind of each
 * statement, the flight); where it would pass one, the run is fitted whole, the one bind of its facts the call sends,
 * and the unit starts the next. A run its added size admits that its exact fit refuses by a bound the sizes do not
 * add (an array's held bytes, the facts the call states, a single statement's form of the parts its units give) is cut
 * in two and each half fitted, which a fit that passes its sizes can only need rarely. A run of one unit is sent as
 * the unit was fitted.
 *
 * A unit refused alone fails the stream with its refusal and its position (PackFailure `unit`). A run whose exact fit the
 * host's laws refuse, though each of its units passes alone, holds two units that state different facts at one key:
 * the stream fails naming the first two (PackFailure `conflict`), found by the fits of runs of the units in between.
 */
import { Array as Arr, Effect, Stream } from "effect"
import type { FittedWrite, HostRejection } from "#adapter/apply/run.ts"
import type { ApplyError } from "#adapter/errors/execution.ts"
import {
	paramBytes,
	type PreparedStatement,
	sizedBind,
	sizedStatementsBytes,
	type StatementSize,
	statementSize,
	type WireLimits
} from "#adapter/wire/batch.ts"
import type { StatementName } from "#compiler/plan/runtime.ts"
import { arrayHeaderBytes, defect, defined } from "#compiler/plan/runtime.ts"

/**
 * A packed call: the units it holds, `first` to `last` of the loader's, in their order, and its fit, the one it sends.
 */
export interface Packed {
	readonly first: number
	readonly last: number
	readonly write: FittedWrite<unknown>
}

/**
 * The fit of a run of units, each a facts record of its member's input, which a call holds whole or not at all, their
 * facts concatenated array by array, as its once fits it (run.ts fitWrite).
 */
export type FitRun = (
	units: ReadonlyArray<unknown>
) => Effect.Effect<FittedWrite<unknown> | HostRejection, ApplyError>

/**
 * How packing fails: a run's fit refused by no bound a shorter run passes (`run`); unit `unit` refused alone, its
 * refusal its once would meet (`unit`); or units `first` and `second`, each admitted alone, refused together by the
 * host's laws (`conflict`), stating different facts at one key, the law and the key its rejection's witness names.
 */
export type PackFailure =
	| { readonly kind: "run"; readonly error: ApplyError }
	| { readonly kind: "unit"; readonly unit: number; readonly error: ApplyError | HostRejection }
	| {
			readonly kind: "conflict"
			readonly first: number
			readonly second: number
			readonly rejection: HostRejection
	  }

/** A parameter's size in a run: a binary array's elements and their bytes past its header, or a text's bytes. */
type ParamSize =
	| { readonly kind: "array"; readonly count: number; readonly elements: number }
	| { readonly kind: "text"; readonly bytes: number }

/** A statement's size in a run: its served name, its Parse's length and each parameter's size. */
interface RunStatement {
	readonly name: StatementName
	readonly parse: number
	readonly params: ReadonlyArray<ParamSize>
}

/** A run's size: its statements by name, and the rest of its flight (its frame and read-backs). */
interface RunSize {
	readonly statements: ReadonlyMap<StatementName, RunStatement>
	readonly rest: number
}

/** The byte of a binary array's header that holds its dimension count, an Int32 first (array_send). */
const dimensionsAt = 0

/** The byte of a one-dimensional binary array's header that holds its length, after three Int32 fields. */
const lengthAt = 12

/** A parameter's size: a binary array's from its header (codec/binary.ts arrayHeaderBytes), a text's bytes. */
const paramSize = (param: PreparedStatement["params"][number]): ParamSize => {
	if (typeof param === "string") {
		return { kind: "text", bytes: paramBytes(param) }
	}
	const view = new DataView(param.buffer, param.byteOffset, param.byteLength)
	const count = view.getInt32(dimensionsAt) === 0 ? 0 : view.getInt32(lengthAt)
	return { kind: "array", count, elements: param.byteLength - arrayHeaderBytes(count) }
}

/** A run statement's size as the flight's sizes read it (StatementSize). */
const sizeOf = (statement: RunStatement): StatementSize => ({
	name: statement.name,
	parse: statement.parse,
	params: Arr.map(statement.params, paramBytesOf)
})

/** A fitted run's size (RunSize): its write statements sized, and the rest of its flight. */
const runSizeOf = (fitted: FittedWrite<unknown>): RunSize => {
	const statements = new Map<StatementName, RunStatement>()
	for (const statement of fitted.inputs.written.statements) {
		const size = statementSize(statement)
		statements.set(size.name, {
			name: size.name,
			parse: size.parse,
			params: Arr.map(statement.params, paramSize)
		})
	}
	return {
		statements,
		rest: fitted.fit.flightBytes - sizedStatementsBytes(Arr.map([...statements.values()], sizeOf))
	}
}

/** Two sizes of one statement's parameter added: arrays' elements under one header; a parameter of the call's alike. */
const addedParam = (a: ParamSize, b: ParamSize): ParamSize =>
	a.kind === "array" && b.kind === "array"
		? { kind: "array", count: a.count + b.count, elements: a.elements + b.elements }
		: a.kind === "text" && b.kind === "text"
			? { kind: "text", bytes: Math.max(a.bytes, b.bytes) }
			: { kind: "text", bytes: paramBytesOf(a) + paramBytesOf(b) }

/** A parameter size's bytes in its Bind. */
const paramBytesOf = (p: ParamSize): number =>
	p.kind === "text" ? p.bytes : arrayHeaderBytes(p.count) + p.elements

/** Two runs' sizes added: each statement of one name's parameters added in place, the rest the larger. */
const addedRuns = (a: RunSize, b: RunSize): RunSize => {
	const statements = new Map(a.statements)
	for (const [name, statement] of b.statements) {
		const held = statements.get(name)
		statements.set(
			name,
			held === undefined || held.params.length !== statement.params.length
				? statement
				: {
						name,
						parse: held.parse,
						params: Arr.map(held.params, (p, at) =>
							addedParam(p, defined(statement.params[at], "a statement's parameter"))
						)
					}
		)
	}
	return { statements, rest: Math.max(a.rest, b.rest) }
}

/** Whether a run's size is within every bound `limits` its fit checks: each statement's Bind, and its flight. */
const withinBounds = (size: RunSize, limits: WireLimits): boolean => {
	const sizes = Arr.map([...size.statements.values()], sizeOf)
	return (
		Arr.every(sizes, (s) => sizedBind(s) <= limits.messageMaxBytes) &&
		size.rest + sizedStatementsBytes(sizes) <= limits.flightMaxBytes
	)
}

/**
 * The run being packed: one unit, at `from`, fitted alone (`alone`, which its call sends as fitted), or several units
 * from `from`, in order, which its call is fitted of whole (`several`); each with its added size.
 */
type Run =
	| {
			readonly kind: "alone"
			readonly from: number
			readonly unit: unknown
			readonly size: RunSize
			readonly write: FittedWrite<unknown>
	  }
	| {
			readonly kind: "several"
			readonly from: number
			readonly units: Array<unknown>
			readonly size: RunSize
	  }

/** What the packer reads: the next unit, or the end of the units. */
type Next = { readonly kind: "unit"; readonly unit: unknown } | { readonly kind: "end" }

/** The end of the units, which seals the last run. */
const ended: Next = { kind: "end" }

/** The packer's state: before the first unit (`empty`), or packing a run, the next unit's position `at`. */
type Packing =
	| { readonly kind: "empty" }
	| { readonly kind: "packing"; readonly at: number; readonly run: Run }

/**
 * The calls of `units`, in order (see the header): each its run's fit, the one each call sends. A run is held only until
 * it is sealed, so the packer holds one run's units at a time, whatever the units number.
 */
export const packedCalls = (
	units: Iterable<unknown>,
	fit: FitRun,
	limits: WireLimits
): Stream.Stream<Packed, PackFailure> =>
	Stream.fromIterable(units).pipe(
		Stream.map((unit): Next => ({ kind: "unit", unit })),
		Stream.concat(Stream.make(ended)),
		Stream.mapAccumEffect(
			(): Packing => ({ kind: "empty" }),
			(state, next) => packed(state, next, fit, limits)
		)
	)

/** The position of the next unit `state` reads. */
const positionOf = (state: Packing): number => (state.kind === "empty" ? 0 : state.at)

/** The packer's step: the next unit joined to the run, or the run sealed and the unit starting the next; at the end, the last run sealed. */
const packed = (
	state: Packing,
	next: Next,
	fit: FitRun,
	limits: WireLimits
): Effect.Effect<readonly [Packing, ReadonlyArray<Packed>], PackFailure> =>
	Effect.gen(function* () {
		if (next.kind === "end") {
			return [state, state.kind === "empty" ? [] : yield* sealed(state.run, fit)] as const
		}
		const at = positionOf(state)
		const alone = yield* Effect.mapError(fit([next.unit]), (error): PackFailure => ({
			kind: "unit",
			unit: at,
			error
		}))
		if (alone.kind === "rejected") {
			return yield* Effect.fail<PackFailure>({ kind: "unit", unit: at, error: alone })
		}
		const size = runSizeOf(alone)
		const started: Packing = {
			kind: "packing",
			at: at + 1,
			run: { kind: "alone", from: at, unit: next.unit, size, write: alone }
		}
		if (state.kind === "empty") {
			return [started, []] as const
		}
		const run = state.run
		const added = addedRuns(run.size, size)
		if (withinBounds(added, limits)) {
			const units = run.kind === "alone" ? [run.unit] : run.units
			units.push(next.unit)
			const joined: Packing = {
				kind: "packing",
				at: at + 1,
				run: { kind: "several", from: run.from, units, size: added }
			}
			return [joined, []] as const
		}
		const calls = yield* sealed(run, fit)
		return [started, calls] as const
	})

/**
 * A run's calls: its one unit's own fit, or the run fitted whole; a run its exact fit refuses by a bound cut in two,
 * each half fitted; one the host's laws refuse, the two units that conflict (PackFailure `conflict`).
 */
const sealed = (run: Run, fit: FitRun): Effect.Effect<ReadonlyArray<Packed>, PackFailure> => {
	switch (run.kind) {
		case "alone":
			return Effect.succeed([{ first: run.from, last: run.from, write: run.write }])
		case "several":
			return fittedRun(run.from, run.units, fit)
	}
}

/** The calls of the units `units`, from position `from`, fitted whole, or in halves where the whole passes a bound. */
const fittedRun = (
	from: number,
	units: ReadonlyArray<unknown>,
	fit: FitRun
): Effect.Effect<ReadonlyArray<Packed>, PackFailure> =>
	Effect.gen(function* () {
		const whole = yield* Effect.result(fit(units))
		if (whole._tag === "Success") {
			const fitted = whole.success
			return fitted.kind === "rejected"
				? yield* conflictIn(from, units, fit)
				: [{ first: from, last: from + units.length - 1, write: fitted }]
		}
		const failure = whole.failure
		if (units.length < 2 || !pastBound(failure)) {
			return yield* Effect.fail<PackFailure>({ kind: "run", error: failure })
		}
		const half = Math.ceil(units.length / 2)
		const first = yield* fittedRun(from, units.slice(0, half), fit)
		const second = yield* fittedRun(from + half, units.slice(half), fit)
		return [...first, ...second]
	})

/** Whether a fit's refusal is a bound its call passes, which a shorter run may not. */
const pastBound = (failure: ApplyError): boolean =>
	failure._tag === "ExecutionFailure" &&
	(failure.reason._tag === "InputTooLarge" || failure.reason._tag === "StatementTooLarge")

/**
 * The first two units of `units`, from position `from`, the host's laws refuse together, and the rejection of the two
 * fitted alone, whose witness is their key: the shortest prefix refused ends at the second, and the shortest run
 * ending there that is refused starts at the first, each found by halving, since a run refused stays refused with
 * more units; no unit between them takes part, so the two alone are refused.
 */
const conflictIn = (
	from: number,
	units: ReadonlyArray<unknown>,
	fit: FitRun
): Effect.Effect<never, PackFailure> =>
	Effect.gen(function* () {
		const refused = (run: ReadonlyArray<unknown>) =>
			Effect.mapBoth(fit(run), {
				onSuccess: (fitted) => fitted.kind === "rejected",
				onFailure: (error): PackFailure => ({ kind: "run", error })
			})
		let low = 1
		let high = units.length - 1
		while (low < high) {
			const mid = Math.floor((low + high) / 2)
			if (yield* refused(units.slice(0, mid + 1))) {
				high = mid
			} else {
				low = mid + 1
			}
		}
		const second = low
		let start = 0
		let end = second - 1
		while (start < end) {
			const mid = Math.ceil((start + end) / 2)
			if (yield* refused(units.slice(mid, second + 1))) {
				start = mid
			} else {
				end = mid - 1
			}
		}
		/** The two units fitted alone together: the rejection that names their key, not another pair's of the run. */
		const pair = yield* Effect.mapError(
			fit([units[start], units[second]]),
			(error): PackFailure => ({ kind: "run", error })
		)
		if (pair.kind !== "rejected") {
			return defect("two units whose shortest refused run is theirs alone are refused together")
		}
		return yield* Effect.fail<PackFailure>({
			kind: "conflict",
			first: from + start,
			second: from + second,
			rejection: pair
		})
	})
