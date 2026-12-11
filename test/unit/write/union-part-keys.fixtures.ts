/**
 * What the property of union-part-keys.test.ts reads: its schema, its box, a case's ChangeSet and its faults.
 */

import { element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr } from "effect"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { Logic } from "#compiler/public/compute.ts"
import { int8, natural } from "#compiler/public/fields.ts"
import { param, query, v } from "#compiler/public/query.ts"
import {
	derived,
	login,
	mutable,
	relation,
	role,
	schema,
	unit,
	wholeEntriesOf
} from "#compiler/public/schema.ts"
import { workload } from "#compiler/public/workload.ts"
import { changeLogin, compiledMembers } from "#test/support/change-login.ts"

/** Where the call's sittings come from: its parameters, or the account at its user. */
type Sittings = "named by the call's parameters" | "learned through the call's account"

/** What the insertion of the stretches reads at each of the parts: Clock, RunOut, or both Clock and Budget. */
type Reader = "Clock" | "RunOut" | "Clock and Budget"

export type Feature = `sittings ${Sittings}, the parts read at ${Reader}`

export interface Drawn {
	readonly sittings: Sittings
	readonly reader: Reader
}

export const drawnGen: Gen<Drawn> = element<Drawn>(
	Arr.flatMap(
		["named by the call's parameters", "learned through the call's account"] as const,
		(sittings) =>
			Arr.map(["Clock", "RunOut", "Clock and Budget"] as const, (reader) => ({ sittings, reader }))
	)
)

const Account = relation("Account", { child: int8, user: int8 }, ["user"])
const Clock = relation(
	"Clock",
	{ child: int8, stage: natural, part: natural, banked: natural, window: natural },
	["child", "stage", "part"]
)
const Budget = relation("Budget", { child: int8, stage: natural, part: natural, micros: natural }, [
	"child",
	"stage",
	"part"
])
const Stretch = relation(
	"Stretch",
	{ child: int8, stage: natural, part: natural, window: natural },
	["child", "stage", "part", "window"]
)
const Base = schema(
	"union_part_keys",
	[Account, Clock, Budget, Stretch],
	[
		unit("Learner", { child: int8 }, "keyed"),
		unit("User", { user: int8 }, "keyed"),
		mutable(Account),
		mutable(Clock),
		mutable(Budget),
		mutable(Stretch)
	]
)
/** Each part whose budget its banked time reaches, a derived relation over two stored ones, as qti-pie's PartRunOut. */
const RunOut = derived(
	"RunOut",
	query(Base).rule((r) => {
		const { child, stage, part, banked } = v(Clock, "runOutClock")
		const { micros } = v(Budget, "runOutBudget")
		return r
			.match(Clock, { child, stage, part, banked })
			.match(Budget, { child, stage, part, micros })
			.where(Logic.le(micros, banked))
			.find({ child, stage, part })
	})
)
const School = schema.extend([Base], "union_part_keys_school", [RunOut], [])
const partHeading = { child: int8, stage: natural, part: natural } as const

/**
 * The parts of the call's sitting at its stage, a query of two rules, each part its Clock or its Budget holds there:
 * its child named by the call's parameter, or the child the account at the call's user holds, learned.
 */
const partsOf = (sittings: Sittings) =>
	sittings === "named by the call's parameters"
		? query(School)
				.rule((r) => {
					const child = param("child", int8)
					const stage = param("stage", natural)
					const { part } = v(Clock, "namedClock")
					return r.match(Clock, { child, stage, part }).find({ child, stage, part })
				})
				.rule((r) => {
					const child = param("child", int8)
					const stage = param("stage", natural)
					const { part } = v(Budget, "namedBudget")
					return r.match(Budget, { child, stage, part }).find({ child, stage, part })
				})
		: query(School)
				.rule((r) => {
					const { child } = v(Account, "clockAccount")
					const stage = param("stage", natural)
					const { part } = v(Clock, "learnedClock")
					return r
						.match(Account, { child, user: param("user", int8) })
						.match(Clock, { child, stage, part })
						.find({ child, stage, part })
				})
				.rule((r) => {
					const { child } = v(Account, "budgetAccount")
					const stage = param("stage", natural)
					const { part } = v(Budget, "learnedBudget")
					return r
						.match(Account, { child, user: param("user", int8) })
						.match(Budget, { child, stage, part })
						.find({ child, stage, part })
				})

/** The stretch of each of the parts, a relation parameter's rows, at the window its Clock holds. */
const clockStretches = () =>
	query(School).rule((r) => {
		const parts = r.relation("parts", partHeading)
		const { child, stage, part } = v(parts, "stretchPart")
		const { window } = v(Clock, "stretchClock")
		return r
			.match(parts, { child, stage, part })
			.match(Clock, { child, stage, part, window })
			.find({ child, stage, part, window })
	})

/** The stretch of each of the parts, a relation parameter's rows, at the part, where RunOut holds it. */
const runOutStretches = () =>
	query(School).rule((r) => {
		const parts = r.relation("parts", partHeading)
		const { child, stage, part } = v(parts, "stretchPart")
		return r
			.match(parts, { child, stage, part })
			.match(RunOut, { child, stage, part })
			.find({ child, stage, part, window: part })
	})

/** The stretch of each of the parts, a relation parameter's rows, at its Clock's window where its Budget is held. */
const boundStretches = () =>
	query(School).rule((r) => {
		const parts = r.relation("parts", partHeading)
		const { child, stage, part } = v(parts, "stretchPart")
		const { window } = v(Clock, "boundClock")
		const { micros } = v(Budget, "boundBudget")
		return r
			.match(parts, { child, stage, part })
			.match(Clock, { child, stage, part, window })
			.match(Budget, { child, stage, part, micros })
			.find({ child, stage, part, window })
	})

/**
 * Every site of the case's ChangeSet no borrow proves, by its statement, its relation and its fault's kind: the
 * insertion of the stretches, its parts bound to the call's sitting's, its login's role `runner` writing each stored
 * relation.
 */
export const faultsOf = (drawn: Drawn): ReadonlyArray<string> => {
	const runner = role(School, "runner", wholeEntriesOf(School), {
		writes: { Account: "write", Clock: "write", Budget: "write", Stretch: "write" },
		contexts: [],
		scope: {}
	})
	const parts = partsOf(drawn.sittings)
	const empty = ChangeSet.empty(School)
	const change =
		drawn.reader === "Clock"
			? empty.insert(Stretch, clockStretches()).bind({ parts })
			: drawn.reader === "RunOut"
				? empty.insert(Stretch, runOutStretches()).bind({ parts })
				: empty.insert(Stretch, boundStretches()).bind({ parts })
	return Arr.flatMap(
		compiledMembers(
			changeLogin(
				login(School, "app", [runner], {
					connections: 1000,
					sla: { millis: 600_000 },
					workload: [workload(runner, { sign: change })]
				})
			)
		),
		({ entry }) =>
			Arr.map(
				entry.compiled.locks.faults,
				(f) => `statement ${f.statement}, ${f.relation}|${f.kind}`
			)
	)
}
