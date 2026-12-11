/**
 * What the properties of sequential-share-keys.test.ts read: their schema, their boxes, a case's ChangeSet, its faults
 * and its reads of Win.
 */

import { element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr } from "effect"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { Logic } from "#compiler/public/compute.ts"
import { int8, natural } from "#compiler/public/fields.ts"
import { param, query, v } from "#compiler/public/query.ts"
import {
	derived,
	key,
	login,
	mutable,
	on,
	relation,
	role,
	schema,
	unit,
	wholeEntriesOf
} from "#compiler/public/schema.ts"
import { workload } from "#compiler/public/workload.ts"
import { changeLogin, compiledMembers } from "#test/support/change-login.ts"
import { storedReads } from "#test/support/sent.ts"

/** Where the call's sittings come from: its parameters, or the account at its user. */
export type Sittings = "named by the call's parameters" | "learned through the call's account"

const sittingsAxis = [
	"named by the call's parameters",
	"learned through the call's account"
] as const

/**
 * What the change of the clocks holds, each write reading the parts of the call's sittings RunOut holds none of: the
 * put of the clocks or the insertion of the stretches alone; or the two in either order, one stratum its statements
 * realize one after another, the put in several statements, the stratum's canonical order
 * (write/frontend/schedule.ts) running the put first whichever the ChangeSet names first.
 */
type Change =
	| "the put of the clocks alone"
	| "the insertion of the stretches alone"
	| "the put of the clocks, then the insertion of the stretches"
	| "the insertion of the stretches, then the put of the clocks"

export type Feature = `sittings ${Sittings}, ${Change}`

export interface Drawn {
	readonly sittings: Sittings
	readonly change: Change
}

export const drawnGen: Gen<Drawn> = element<Drawn>(
	Arr.flatMap(sittingsAxis, (sittings) =>
		Arr.map(
			[
				"the put of the clocks alone",
				"the insertion of the stretches alone",
				"the put of the clocks, then the insertion of the stretches",
				"the insertion of the stretches, then the put of the clocks"
			] as const,
			(change) => ({ sittings, change })
		)
	)
)

/**
 * Where the stratum of the laps writes them, beside the put of the clocks and the insertion of the stretches, whose
 * reads of the parts RunOut holds none of bind their keys through Clock, as the laps' own bind theirs through Budget:
 * before the put, the laps' relation Bank first in the stratum's canonical order, which sorts its actions by relation;
 * or after it, the laps' relation Lap, its statement reading the parts at their keys after the put changed Clock, a
 * relation the parts' key set reads.
 */
type Laps = "written before the put of the clocks" | "written after the put of the clocks"

export type LapsFeature = `sittings ${Sittings}, the laps ${Laps}`

export interface LapsDrawn {
	readonly sittings: Sittings
	readonly laps: Laps
}

export const lapsGen: Gen<LapsDrawn> = element<LapsDrawn>(
	Arr.flatMap(sittingsAxis, (sittings) =>
		Arr.map(
			["written before the put of the clocks", "written after the put of the clocks"] as const,
			(laps) => ({ sittings, laps })
		)
	)
)

/**
 * The late parts' case: the call's sittings, beside which the put of the clocks each budgeted part with none opens and
 * the insertion of the stretches and the laps, both reading the late parts of the sittings RunOut holds none of.
 */
export type LateFeature = `sittings ${Sittings}`

export const lateGen: Gen<Sittings> = element<Sittings>(sittingsAxis)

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
const Win = relation("Win", { child: int8, stage: natural, n: natural }, ["child", "stage"])
const Stretch = relation(
	"Stretch",
	{ child: int8, stage: natural, part: natural, window: natural },
	["child", "stage", "part", "window"]
)
const lapHeading = { child: int8, stage: natural, part: natural, banked: natural } as const
const Bank = relation("Bank", lapHeading, ["child", "stage", "part"])
const Lap = relation("Lap", lapHeading, ["child", "stage", "part"])
const Base = schema(
	"sequential_share_keys",
	[Account, Clock, Budget, Win, Stretch, Bank, Lap],
	[
		unit("Learner", { child: int8 }, "keyed"),
		unit("User", { user: int8 }, "keyed"),
		mutable(Account),
		mutable(Clock),
		mutable(Budget),
		mutable(Win),
		mutable(Stretch),
		mutable(Bank),
		mutable(Lap),
		key(on(Clock, "child", "stage", "window"))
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
/** Each part whose clock runs at a window other than its sitting's (Win), a derived relation over two stored ones. */
const Late = derived(
	"Late",
	query(Base).rule((r) => {
		const { child, stage, part, window } = v(Clock, "lateClock")
		const { n } = v(Win, "lateWin")
		return r
			.match(Clock, { child, stage, part, window })
			.match(Win, { child, stage, n })
			.where(Logic.ne(window, n))
			.find({ child, stage, part, n })
	})
)
const School = schema.extend([Base], "sequential_share_keys_school", [RunOut, Late], [])
const sittingHeading = { child: int8, stage: natural } as const

/**
 * Each clock of a part of the call's sittings at a window other than its sitting's (Win), RunOut holding no row at the
 * part, rolled to its sitting's window, as qti-pie's presenceClocks rolls a part's clock; and the clock each budgeted
 * part with none opens at it. A clock's window is its candidate key with its sitting, (child, stage, window), which a
 * rolled clock's row moves, so the put is split, several statements (write/put/choose.ts uniqueSplit), and its stratum
 * is realized one statement after another.
 */
const clocks = query(School)
	.rule((r) => {
		const sittings = r.relation("sittings", sittingHeading)
		const { child, stage } = v(sittings, "rolledSitting")
		const { n } = v(Win, "rolledWin")
		const { part, banked, window } = v(Clock, "rolledClock")
		return r
			.match(sittings, { child, stage })
			.match(Win, { child, stage, n })
			.match(Clock, { child, stage, part, banked, window })
			.where(Logic.ne(window, n), r.not(RunOut, { child, stage, part }))
			.find({ child, stage, part, banked, window: n })
	})
	.rule((r) => {
		const sittings = r.relation("sittings", sittingHeading)
		const { child, stage } = v(sittings, "openedSitting")
		const { n } = v(Win, "openedWin")
		const { part, micros } = v(Budget, "openedBudget")
		return r
			.match(sittings, { child, stage })
			.match(Win, { child, stage, n })
			.match(Budget, { child, stage, part, micros })
			.where(r.not(Clock, { child, stage, part }))
			.find({ child, stage, part, banked: micros, window: n })
	})

/**
 * The stretch each rolled clock banks, at its window, as qti-pie's presenceStretches: its region reads no banked time,
 * so it shares with the clocks' only what both read alike, the negation of RunOut, its keys bound through Win.
 */
const stretches = query(School).rule((r) => {
	const sittings = r.relation("sittings", sittingHeading)
	const { child, stage } = v(sittings, "stretchSitting")
	const { n } = v(Win, "stretchWin")
	const { part, window } = v(Clock, "stretchClock")
	return r
		.match(sittings, { child, stage })
		.match(Win, { child, stage, n })
		.match(Clock, { child, stage, part, window })
		.where(Logic.ne(window, n), r.not(RunOut, { child, stage, part }))
		.find({ child, stage, part, window })
})

/**
 * The lap of each budgeted part of the call's sittings RunOut holds no row at, its keys bound through Budget, which no
 * write of the stratum changes: its statement reads its member inline wherever it runs.
 */
const laps = query(School).rule((r) => {
	const sittings = r.relation("sittings", sittingHeading)
	const { child, stage } = v(sittings, "lapSitting")
	const { part, micros } = v(Budget, "lapBudget")
	return r
		.match(sittings, { child, stage })
		.match(Budget, { child, stage, part, micros })
		.where(r.not(RunOut, { child, stage, part }))
		.find({ child, stage, part, banked: micros })
})

/**
 * The clock each budgeted part of the call's sittings with none opens at its sitting's window, the clocks' second rule
 * alone: several statements, the put split at Clock's candidate key, which read no late part and nothing RunOut holds.
 */
const opened = query(School).rule((r) => {
	const sittings = r.relation("sittings", sittingHeading)
	const { child, stage } = v(sittings, "openingSitting")
	const { n } = v(Win, "openingWin")
	const { part, micros } = v(Budget, "openingBudget")
	return r
		.match(sittings, { child, stage })
		.match(Win, { child, stage, n })
		.match(Budget, { child, stage, part, micros })
		.where(r.not(Clock, { child, stage, part }))
		.find({ child, stage, part, banked: micros, window: n })
})

/**
 * The stretch of each late part of the call's sittings RunOut holds no row at, at its sitting's window, which the laps
 * read alike (`lateLaps`): two shares, the late parts at the sittings' keys, and the parts RunOut holds none of at the
 * keys the late parts bind, whose key set reads the late parts' copy.
 */
const lateStretches = query(School).rule((r) => {
	const sittings = r.relation("sittings", sittingHeading)
	const { child, stage } = v(sittings, "lateStretchSitting")
	const { part, n } = v(Late, "lateStretchPart")
	return r
		.match(sittings, { child, stage })
		.match(Late, { child, stage, part, n })
		.where(r.not(RunOut, { child, stage, part }))
		.find({ child, stage, part, window: n })
})

/** The lap of each late part of the call's sittings RunOut holds no row at, banking its sitting's window. */
const lateLaps = query(School).rule((r) => {
	const sittings = r.relation("sittings", sittingHeading)
	const { child, stage } = v(sittings, "lateLapSitting")
	const { part, n } = v(Late, "lateLapPart")
	return r
		.match(sittings, { child, stage })
		.match(Late, { child, stage, part, n })
		.where(r.not(RunOut, { child, stage, part }))
		.find({ child, stage, part, banked: n })
})

/** The call's sittings, named by its parameters or learned, the child the account at the call's user holds. */
const sittingsOf = (sittings: Sittings) =>
	sittings === "named by the call's parameters"
		? query(School).rule((r) =>
				r.find({ child: param("child", int8), stage: param("stage", natural) })
			)
		: query(School).rule((r) => {
				const { child } = v(Account, "account")
				return r
					.match(Account, { child, user: param("user", int8) })
					.find({ child, stage: param("stage", natural) })
			})

/** The case's ChangeSet of the clocks, as `change` says, its sittings as `sittings` says. */
const changeOf = (drawn: Drawn) => {
	const empty = ChangeSet.empty(School)
	const sittings = sittingsOf(drawn.sittings)
	switch (drawn.change) {
		case "the put of the clocks alone":
			return empty.put(Clock, clocks).bind({ sittings })
		case "the insertion of the stretches alone":
			return empty.insert(Stretch, stretches).bind({ sittings })
		case "the put of the clocks, then the insertion of the stretches":
			return empty.put(Clock, clocks).insert(Stretch, stretches).bind({ sittings })
		case "the insertion of the stretches, then the put of the clocks":
			return empty.insert(Stretch, stretches).put(Clock, clocks).bind({ sittings })
	}
}

/** The case's ChangeSet of the laps: the put of the clocks, the stretches and the laps, written where `laps` says. */
const lapsChangeOf = (drawn: LapsDrawn) =>
	ChangeSet.empty(School)
		.put(Clock, clocks)
		.insert(Stretch, stretches)
		.insert(drawn.laps === "written before the put of the clocks" ? Bank : Lap, laps)
		.bind({ sittings: sittingsOf(drawn.sittings) })

/** The case's ChangeSet of the late parts: the put of the clocks it opens, the late stretches and the late laps. */
const lateChangeOf = (sittings: Sittings) =>
	ChangeSet.empty(School)
		.put(Clock, opened)
		.insert(Stretch, lateStretches)
		.insert(Bank, lateLaps)
		.bind({ sittings: sittingsOf(sittings) })

/** The ChangeSet of a case of the properties: the clocks', the laps' or the late parts'. */
type CaseChange =
	| ReturnType<typeof changeOf>
	| ReturnType<typeof lapsChangeOf>
	| ReturnType<typeof lateChangeOf>

/** The writes `change` compiles to, its login's role `runner` writing each stored relation. */
const compiledOf = (change: CaseChange) => {
	const runner = role(School, "runner", wholeEntriesOf(School), {
		writes: {
			Account: "write",
			Clock: "write",
			Budget: "write",
			Win: "write",
			Stretch: "write",
			Bank: "write",
			Lap: "write"
		},
		contexts: [],
		scope: {}
	})
	return Arr.map(
		compiledMembers(
			changeLogin(
				login(School, "app", [runner], {
					connections: 1000,
					sla: { millis: 600_000 },
					workload: [workload(runner, { sign: change })]
				})
			)
		),
		({ entry }) => entry.compiled
	)
}

/** Every site of `change` no borrow proves, by its statement, its relation and its fault's kind (`compiledOf`). */
const faultsOfChange = (change: CaseChange): ReadonlyArray<string> =>
	Arr.flatMap(compiledOf(change), (compiled) =>
		Arr.map(compiled.locks.faults, (f) => `statement ${f.statement}, ${f.relation}|${f.kind}`)
	)

/** Every site of the case's ChangeSet of the clocks no borrow proves (`faultsOfChange`). */
export const faultsOf = (drawn: Drawn): ReadonlyArray<string> => faultsOfChange(changeOf(drawn))

/** Every site of the case's ChangeSet of the laps no borrow proves (`faultsOfChange`). */
export const lapsFaultsOf = (drawn: LapsDrawn): ReadonlyArray<string> =>
	faultsOfChange(lapsChangeOf(drawn))

/**
 * How many times the statements of the case's ChangeSet of the late parts read the stored table of Win (sent.ts
 * storedReads), as each is bound (write/program/artifact.ts ArtifactStatement `bound`).
 */
export const lateWinReadsOf = (sittings: Sittings): number =>
	Arr.reduce(
		Arr.flatMap(compiledOf(lateChangeOf(sittings)), (compiled) => compiled.artifact.statements),
		0,
		(n, statement) => n + storedReads(statement.bound, "win")
	)
