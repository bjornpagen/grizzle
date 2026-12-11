/**
 * A bulk loader's units packed into calls of one change member (`packedCalls`), unit order kept: each call is the
 * longest run of the next units its flight carries, each fitted exactly as its once would fit the units' facts
 * concatenated (run.ts fitWrite), so a call it gives is sent as it was fitted.
 *
 * Each unit is bound once (Packer `unit`): read, its facts admitted (run.ts admittedFacts), its write settled alone and
 * its statements measured, none written (run.ts MeasuredWrite), and sized (`RunSize`): its write statements, each
 * parameter's bytes, a binary array's by its measure (codec/binary.ts ArrayMeasure: its elements, their bytes and their
 * held bytes), the facts it states, and the rest of its flight, its frame and read-backs, which a call of the member's
 * parameters carries alike whatever its facts. A run's size is its units' sizes added: a statement of one name sums
 * its arrays' measures, the rest is counted once, so a call of units that share no fact is sized exactly as its fit
 * measures it, and one whose units share facts, rows or groups is sized above it, never below (an array of distinct
 * facts holds every element once; a merged family row is one row). A unit joins the run while the added size is within
 * every bound its fit checks (each array's three, the Bind of each statement, the facts one call states, the flight);
 * where it would pass one, the run is sealed and the unit starts the next. A sealed run of one unit is its measured
 * write, written; a run of several is its units' admissions settled as one call (run.ts measuredWrite) and written: no
 * fact of any unit is read or admitted twice, and every array element is written once, as the call sends it. A run its
 * added size admits that its exact fit refuses by a bound the sizes do not add (a single statement's form of the parts
 * its units give) is cut in two and each half fitted, which a fit that passes its sizes can only need rarely.
 *
 * A unit refused alone fails the stream with its refusal and its position (PackFailure `unit`). A run whose exact fit the
 * host's laws refuse, though each of its units passes alone, holds two units that state different facts at one key:
 * the stream fails naming the first two (PackFailure `conflict`), found by the fits of runs of the units in between.
 */
import { utf8Length } from "@bjornpagen/grizzle-text/utf8"
import { Array as Arr, Effect, Stream } from "effect"
import type { CallParams, FittedWrite, HostRejection, MeasuredWrite } from "#adapter/apply/run.ts"
import type { ApplyError } from "#adapter/errors/execution.ts"
import {
	type Frame,
	type StatementSize,
	sizedBind,
	sizedStatementsBytes,
	statementParse,
	type WireLimits
} from "#adapter/wire/batch.ts"
import type { AdmittedFacts, ArrayMeasure, BoundParam, MemberFacts } from "#compiler/plan/change.ts"
import type { StatementName } from "#compiler/plan/runtime.ts"
import {
	addedMeasures,
	arrayBytes,
	arrayExcess,
	defect,
	defined,
	FactTally
} from "#compiler/plan/runtime.ts"

/**
 * A packed call: the units it holds, `first` to `last` of the loader's, in their order, and its fit, the one it sends.
 */
export interface Packed {
	readonly first: number
	readonly last: number
	readonly write: FittedWrite<unknown>
}

/**
 * A unit of a bulk load bound alone (Packer `unit`), held until its call is sealed: the frame its call runs in (its
 * Db's, with the instant its parameters state), its facts as its caller gave them
 * (`members`, which a refusal's witness binds again), its call's parameters read, its facts admitted once, its write
 * settled alone and measured (`alone`), and the rest of its flight's bytes beside its write statements (`rest`), its
 * frame's and its read-backs'.
 */
export interface BoundUnit {
	readonly kind: "unit"
	readonly frame: Frame
	readonly members: MemberFacts
	readonly params: CallParams
	readonly admitted: AdmittedFacts
	readonly alone: MeasuredWrite
	readonly rest: number
}

/**
 * What packing binds by, a change member's: a unit read and bound alone, or its refusal, its once's (`unit`); the call
 * of a run of one unit, its measured write written (`alone`); and the call of a run of units, their admissions settled
 * as one call and written, or the laws' rejection of their facts together (`several`).
 */
export interface Packer {
	readonly unit: (unit: unknown) => Effect.Effect<BoundUnit | HostRejection, ApplyError>
	readonly alone: (unit: BoundUnit) => Effect.Effect<FittedWrite<unknown>, ApplyError>
	readonly several: (
		units: Arr.NonEmptyReadonlyArray<BoundUnit>
	) => Effect.Effect<FittedWrite<unknown> | HostRejection, ApplyError>
}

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

/** A parameter's size in a run: a binary array's measure, or a text's bytes. */
type ParamSize =
	| { readonly kind: "array"; readonly measure: ArrayMeasure }
	| { readonly kind: "text"; readonly bytes: number }

/** A statement's size in a run: its served name, its Parse's length and each parameter's size. */
interface RunStatement {
	readonly name: StatementName
	readonly parse: number
	readonly params: ReadonlyArray<ParamSize>
}

/** A run's size: its statements by name, the facts it states, and the rest of its flight (its frame and read-backs). */
interface RunSize {
	readonly statements: ReadonlyMap<StatementName, RunStatement>
	readonly facts: number
	readonly rest: number
}

/** A bound parameter's size: a measured array's measure (core/wire.ts MeasuredArray), a text's bytes. */
const paramSize = (param: BoundParam): ParamSize =>
	typeof param === "string"
		? { kind: "text", bytes: utf8Length(param) }
		: { kind: "array", measure: param.measure }

/** A parameter size's bytes in its Bind. */
const paramBytesOf = (p: ParamSize): number => (p.kind === "text" ? p.bytes : arrayBytes(p.measure))

/** A run statement's size as the flight's sizes read it (StatementSize). */
const sizeOf = (statement: RunStatement): StatementSize => ({
	name: statement.name,
	parse: statement.parse,
	params: Arr.map(statement.params, paramBytesOf)
})

/** A unit's size (RunSize): its measured write statements, the facts it states, and the rest of its flight. */
const unitSizeOf = (unit: BoundUnit): RunSize => {
	const statements = new Map<StatementName, RunStatement>()
	for (const { execution } of unit.alone.statements) {
		statements.set(execution.text.name, {
			name: execution.text.name,
			parse: statementParse(execution.text),
			params: Arr.map(execution.params, paramSize)
		})
	}
	return { statements, facts: unit.admitted.stated, rest: unit.rest }
}

/** Two sizes of one statement's parameter added: arrays' measures summed; a parameter of the call's alike. */
const addedParam = (a: ParamSize, b: ParamSize): ParamSize =>
	a.kind === "array" && b.kind === "array"
		? { kind: "array", measure: addedMeasures(a.measure, b.measure) }
		: a.kind === "text" && b.kind === "text"
			? { kind: "text", bytes: Math.max(a.bytes, b.bytes) }
			: { kind: "text", bytes: paramBytesOf(a) + paramBytesOf(b) }

/** Two runs' sizes added: each statement of one name's parameters added in place, the facts summed, the rest the larger. */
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
	return { statements, facts: a.facts + b.facts, rest: Math.max(a.rest, b.rest) }
}

/**
 * Whether a run's size is within every bound `limits` its fit checks: each array's (codec/binary.ts arrayExcess), each
 * statement's Bind, the facts one call states (FactTally), and its flight.
 */
const withinBounds = (size: RunSize, limits: WireLimits): boolean => {
	const statements = [...size.statements.values()]
	const sizes = Arr.map(statements, sizeOf)
	return (
		Arr.every(statements, (s) =>
			Arr.every(s.params, (p) => p.kind === "text" || arrayExcess(p.measure) === undefined)
		) &&
		Arr.every(sizes, (s) => sizedBind(s) <= limits.messageMaxBytes) &&
		new FactTally().add(size.facts) &&
		size.rest + sizedStatementsBytes(sizes) <= limits.flightMaxBytes
	)
}

/**
 * The run being packed: one unit, at `from`, bound alone (`alone`, which its call sends written), or several units
 * from `from`, in order, which its call settles as one (`several`); each with its added size.
 */
type Run =
	| {
			readonly kind: "alone"
			readonly from: number
			readonly unit: BoundUnit
			readonly size: RunSize
	  }
	| {
			readonly kind: "several"
			readonly from: number
			readonly units: Arr.NonEmptyArray<BoundUnit>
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
	packer: Packer,
	limits: WireLimits
): Stream.Stream<Packed, PackFailure> =>
	Stream.fromIterable(units).pipe(
		Stream.map((unit): Next => ({ kind: "unit", unit })),
		Stream.concat(Stream.make(ended)),
		Stream.mapAccumEffect(
			(): Packing => ({ kind: "empty" }),
			(state, next) => packed(state, next, packer, limits)
		)
	)

/** The position of the next unit `state` reads. */
const positionOf = (state: Packing): number => (state.kind === "empty" ? 0 : state.at)

/** The packer's step: the next unit joined to the run, or the run sealed and the unit starting the next; at the end, the last run sealed. */
const packed = (
	state: Packing,
	next: Next,
	packer: Packer,
	limits: WireLimits
): Effect.Effect<readonly [Packing, ReadonlyArray<Packed>], PackFailure> =>
	Effect.gen(function* () {
		if (next.kind === "end") {
			return [state, state.kind === "empty" ? [] : yield* sealed(state.run, packer)] as const
		}
		const at = positionOf(state)
		const alone = yield* Effect.mapError(packer.unit(next.unit), (error): PackFailure => ({
			kind: "unit",
			unit: at,
			error
		}))
		if (alone.kind === "rejected") {
			return yield* Effect.fail<PackFailure>({ kind: "unit", unit: at, error: alone })
		}
		const size = unitSizeOf(alone)
		const started: Packing = {
			kind: "packing",
			at: at + 1,
			run: { kind: "alone", from: at, unit: alone, size }
		}
		if (state.kind === "empty") {
			return [started, []] as const
		}
		const run = state.run
		const added = addedRuns(run.size, size)
		if (withinBounds(added, limits)) {
			const units: Arr.NonEmptyArray<BoundUnit> = run.kind === "alone" ? [run.unit] : run.units
			units.push(alone)
			const joined: Packing = {
				kind: "packing",
				at: at + 1,
				run: { kind: "several", from: run.from, units, size: added }
			}
			return [joined, []] as const
		}
		const calls = yield* sealed(run, packer)
		return [started, calls] as const
	})

/**
 * A run's calls: its one unit's measured write, written; or its units settled as one call; a run its exact fit refuses
 * by a bound cut in two, each half fitted; one the host's laws refuse, the two units that conflict (PackFailure
 * `conflict`).
 */
const sealed = (run: Run, packer: Packer): Effect.Effect<ReadonlyArray<Packed>, PackFailure> => {
	switch (run.kind) {
		case "alone":
			return Effect.mapBoth(packer.alone(run.unit), {
				onFailure: (error): PackFailure => ({ kind: "run", error }),
				onSuccess: (write) => [{ first: run.from, last: run.from, write }]
			})
		case "several":
			return fittedRun(run.from, run.units, packer)
	}
}

/** The calls of the units `units`, from position `from`, fitted whole, or in halves where the whole passes a bound. */
const fittedRun = (
	from: number,
	units: Arr.NonEmptyReadonlyArray<BoundUnit>,
	packer: Packer
): Effect.Effect<ReadonlyArray<Packed>, PackFailure> =>
	Effect.gen(function* () {
		const whole = yield* Effect.result(packer.several(units))
		if (whole._tag === "Success") {
			const fitted = whole.success
			return fitted.kind === "rejected"
				? yield* conflictIn(from, units, packer)
				: [{ first: from, last: from + units.length - 1, write: fitted }]
		}
		const failure = whole.failure
		const half = Math.ceil(units.length / 2)
		const [first, second] = [units.slice(0, half), units.slice(half)]
		if (
			!Arr.isReadonlyArrayNonEmpty(first) ||
			!Arr.isReadonlyArrayNonEmpty(second) ||
			!pastBound(failure)
		) {
			return yield* Effect.fail<PackFailure>({ kind: "run", error: failure })
		}
		const before = yield* fittedRun(from, first, packer)
		const after = yield* fittedRun(from + half, second, packer)
		return [...before, ...after]
	})

/** Whether a fit's refusal is a bound its call passes, which a shorter run may not. */
const pastBound = (failure: ApplyError): boolean =>
	failure._tag === "ExecutionFailure" &&
	(failure.reason._tag === "InputTooLarge" || failure.reason._tag === "StatementTooLarge")

/**
 * The first two units of `units`, from position `from`, the host's laws refuse together, and the rejection of the two
 * settled alone together, whose witness is their key: the shortest prefix refused ends at the second, and the shortest
 * run ending there that is refused starts at the first, each found by halving, since a run refused stays refused with
 * more units; no unit between them takes part, so the two alone are refused.
 */
const conflictIn = (
	from: number,
	units: Arr.NonEmptyReadonlyArray<BoundUnit>,
	packer: Packer
): Effect.Effect<never, PackFailure> =>
	Effect.gen(function* () {
		const refused = (run: Arr.NonEmptyReadonlyArray<BoundUnit>) =>
			Effect.mapBoth(packer.several(run), {
				onSuccess: (fitted) => fitted.kind === "rejected",
				onFailure: (error): PackFailure => ({ kind: "run", error })
			})
		const at = (i: number): BoundUnit => defined(units[i], "a unit of the run")
		let low = 1
		let high = units.length - 1
		while (low < high) {
			const mid = Math.floor((low + high) / 2)
			if (yield* refused([units[0], ...units.slice(1, mid + 1)])) {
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
			if (yield* refused([at(mid), ...units.slice(mid + 1, second + 1)])) {
				start = mid
			} else {
				end = mid - 1
			}
		}
		/** The two units settled alone together: the rejection that names their key, not another pair's of the run. */
		const pair = yield* Effect.mapError(
			packer.several([at(start), at(second)]),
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
